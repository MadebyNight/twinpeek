import { BlobSource, Input, MP4, QTFF, WEBM, VideoSampleSink } from 'mediabunny';
import { estimateShift } from './analysis.js';
import { measureFrame, summarizeQuality } from './precision-metrics.js';
import { render } from './render.js';
import { findingCollector, unmatchedRanges } from './evidence.js';

function context(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error('Cannot allocate a native-resolution canvas');
  return ctx;
}

// Match frame indices only after verifying the cadence across both whole tracks.
// This avoids accumulating drift and allows quantized WebM timestamps.
async function inspect(input, source) {
  const tracks = await input.getVideoTracks();
  if (tracks.length !== 1) throw new Error('Exact mode requires one video track per file');
  const [track] = tracks;
  if (!await track.canDecode()) throw new Error('WebCodecs cannot decode this video. Try a supported browser or codec.');
  if (await track.hasHighDynamicRange()) throw new Error('Exact comparison requires SDR video');
  const aspect = await track.getPixelAspectRatio();
  if (aspect.num !== aspect.den) throw new Error('Exact comparison requires square pixels');
  const rate = await track.computeFrameRateMetrics({ targetPacketCount: Infinity });
  const fps = rate.underlyingFrameRate;
  if (!rate.frameRateIsConstant || !fps || !Number.isFinite(fps)) {
    throw new Error('Exact mode requires a constant frame rate without gaps and at least two frames');
  }
  const tick = 1 / await track.getTimeResolution();
  const tolerance = Math.min(0.2 / fps, tick + 0.000002);
  if (Math.abs(await track.getFirstTimestamp()) > tolerance) {
    throw new Error('Exact mode requires video timestamps starting at zero');
  }
  const count = rate.probedPacketCount;
  const end = await track.computeDuration();
  if (Math.abs(end - count / fps) > tolerance + 0.000001) {
    throw new Error('Video duration does not match the constant frame rate');
  }
  return { source, track, count, fps, tolerance };
}

/** Use the same container, codec, cadence and timestamp checks as exact compare. */
export async function inspectExactSources(sources) {
  if (sources[0].kind !== sources[1].kind ||
      sources[0].width !== sources[1].width || sources[0].height !== sources[1].height) {
    throw new RangeError('Exact mode requires two images or two videos with the same dimensions');
  }
  if (sources[0].kind !== 'video') return { fps: null, frames: [1, 1] };
  const inputs = sources.map(source => new Input({ formats: [MP4, QTFF, WEBM],
    source: new BlobSource(source.file) }));
  try {
    const info = await Promise.all(inputs.map((input, i) => inspect(input, sources[i])));
    planOverlap(info[0], info[1], 0);
    return { fps: info[0].fps, frames: info.map(item => item.count) };
  } finally {
    for (const input of inputs) input.dispose();
  }
}

export function planOverlap(a, b, offset) {
  const { fps } = a;
  if (Math.abs(fps - b.fps) > 1e-6) throw new RangeError('Exact mode requires matching frame rates');
  const lag = Math.round(offset * fps);
  if (Math.abs(offset - lag / fps) > Math.min(0.000501, 0.05 / fps)) {
    throw new RangeError('Exact mode requires a whole-frame offset at ' + fps + ' fps');
  }
  const startFrameA = Math.max(0, -lag);
  const startFrameB = Math.max(0, lag);
  const framesCompared = Math.min(a.count - startFrameA, b.count - startFrameB);
  if (framesCompared < 1) throw new RangeError('Offset leaves no overlapping frames');
  return { fps, startFrameA, startFrameB, framesCompared, totalFramesA: a.count, totalFramesB: b.count,
    fullInputs: framesCompared === a.count && framesCompared === b.count };
}

async function* decode(info, start, frames, ctx, signal, stopEarly = false) {
  const { track, count, fps, tolerance, source: { width, height } } = info;
  const sink = new VideoSampleSink(track);
  let index = 0;
  for await (const sample of sink.samples()) {
    let include;
    try {
      signal?.throwIfAborted();
      if (sample.displayWidth !== width || sample.displayHeight !== height) {
        throw new Error('Unexpected frame size at frame ' + index);
      }
      if (!Number.isFinite(sample.timestamp) || Math.abs(sample.timestamp - index / fps) > tolerance) {
        throw new Error('Unexpected timestamp or missing frame at frame ' + index);
      }
      include = index >= start && index < start + frames;
      if (include) {
        ctx.clearRect(0, 0, width, height);
        sample.draw(ctx, 0, 0, width, height);
      }
      index++;
    } finally {
      sample.close();
    }
    if (include) yield ctx.getImageData(0, 0, width, height);
    if (stopEarly && index >= start + frames) return;
  }
  if (index !== count) throw new Error('Decoded ' + index + ' of ' + count + ' expected frames');
}

async function* still(source, ctx) {
  ctx.drawImage(source.element, 0, 0);
  yield ctx.getImageData(0, 0, source.width, source.height);
}

// Keep only lightweight signatures of consecutive frames for the optional
// timing suggestion. Scores and quality metrics always use the full raster.
function signature(frame, small) {
  small.drawImage(frame.canvas, 0, 0, 20, 15);
  const pixels = small.getImageData(0, 0, 20, 15).data;
  const values = new Float32Array(300);
  for (let i = 0; i < values.length; i++) {
    const j = i * 4;
    values[i] = (pixels[j] * .2126 + pixels[j + 1] * .7152 + pixels[j + 2] * .0722) / 255;
  }
  return values;
}

export async function compareExact(sources, { offset, threshold, at, mode, split, blend, png, report, capture = false,
  signal, onProgress, startFrame, endFrame, timeline }) {
  signal?.throwIfAborted();
  const { width, height, kind } = sources[0];
  if (sources[1].kind !== kind || width !== sources[1].width || height !== sources[1].height) {
    throw new RangeError('Exact mode requires two images or two videos with the same dimensions');
  }
  const video = kind === 'video';
  const inputs = [];
  const streams = [];
  const cancel = () => inputs.forEach(input => input.dispose());
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    let plan;
    let inspected;
    const frames = sources.map(() => context(width, height));
    let naturalPlan;
    if (video) {
      for (const source of sources) {
        inputs.push(new Input({ formats: [MP4, QTFF, WEBM], source: new BlobSource(source.file) }));
      }
      inspected = await Promise.all(inputs.map((input, i) => inspect(input, sources[i])));
      naturalPlan = planOverlap(inspected[0], inspected[1], offset);
    } else {
      plan = { fps: null, startFrameA: 0, startFrameB: 0, totalFramesA: 1, totalFramesB: 1,
        framesCompared: 1, fullInputs: true };
      naturalPlan = plan;
    }
    const naturalStart = naturalPlan.startFrameA;
    const naturalEnd = naturalStart + naturalPlan.framesCompared;
    const windowStart = startFrame === undefined ? naturalStart : startFrame;
    const windowEnd = endFrame === undefined ? naturalEnd : endFrame;
    if (!Number.isSafeInteger(windowStart) || !Number.isSafeInteger(windowEnd) ||
        windowStart < naturalStart || windowEnd > naturalEnd || windowEnd <= windowStart) {
      throw new RangeError(`Frame window must be within A frames [${naturalStart}, ${naturalEnd}) with startFrame < endFrame`);
    }
    const partialWindow = windowStart !== naturalStart || windowEnd !== naturalEnd;
    const requestedWindow = startFrame !== undefined || endFrame !== undefined;
    plan = { ...naturalPlan, startFrameA: windowStart,
      startFrameB: naturalPlan.startFrameB + windowStart - naturalStart,
      framesCompared: windowEnd - windowStart,
      fullInputs: !partialWindow && naturalPlan.fullInputs };
    if (video) {
      streams.push(decode(inspected[0], plan.startFrameA, plan.framesCompared, frames[0], signal, partialWindow),
        decode(inspected[1], plan.startFrameB, plan.framesCompared, frames[1], signal, partialWindow));
    } else streams.push(...sources.map((s, i) => still(s, frames[i])));
    const { fps, startFrameA, startFrameB, framesCompared } = plan;
    const start = video ? startFrameA / fps : 0;
    const end = video ? (startFrameA + framesCompared) / fps : 0;
    if (at !== undefined && (at < start || (video ? at >= end : at !== 0))) {
      throw new RangeError('at must be inside the exact overlap on A');
    }
    const selectedFrame = at !== undefined && video
      ? Math.min(startFrameA + framesCompared - 1, Math.floor(at * fps + 1e-8)) : 0;
    const image = png ? context(mode === 'side' ? 2 * width : width, height).canvas : null;
    let snapshots;
    const small = video ? context(20, 15) : null;
    const left = [], right = [];
    const events = findingCollector(threshold);
    const scores = timeline ? [] : null;
    let error = 0, ssim = 0, changedFrames = 0, firstChangedFrame = null;
    let peak = null, peakFrame = 0;
    let lastPaint = performance.now();
    for (let i = 0; i < framesCompared; i++) {
      signal?.throwIfAborted();
      const [a, b] = await Promise.all(streams.map(stream => stream.next()));
      if (a.done || b.done) throw new Error('Incomplete video decode');
      const index = startFrameA + i;
      const m = measureFrame(a.value, b.value);
      events.add(index, m.score, m.bounds);
      if (scores) scores.push(m.score);
      error += m.squaredError;
      ssim += m.ssim;
      if (m.score > threshold) {
        changedFrames++;
        firstChangedFrame ??= index;
      }
      const isPeak = !peak || m.score > peak.score;
      if (isPeak) {
        peak = m;
        peakFrame = index;
      }
      // Capture directly from the measured frames. HTMLMediaElement seeking
      // can select a neighbouring frame at a presentation-time boundary.
      if ((at === undefined && isPeak) || (at !== undefined && index === selectedFrame)) {
        // Each decoder yield owns its pixel buffer. Retain just the selected
        // pair and encode it once, even if the peak moves during the scan.
        if ((report || capture) && video) snapshots = [a.value, b.value];
        if (image) render(image, frames.map(ctx => ({ width, height, kind: 'image', element: ctx.canvas })),
          { mode, split, blend });
      }
      if (video && i < 480) {
        left.push(signature(frames[0], small));
        right.push(signature(frames[1], small));
      }
      if (performance.now() - lastPaint > 50) {
        onProgress?.((i + 1) / framesCompared);
        await new Promise(resolve => setTimeout(resolve, 0));
        lastPaint = performance.now();
      }
    }
    // Full natural-overlap scans still reconcile every decoded frame.
    for (const stream of streams) {
      if (!(await stream.next()).done) throw new Error('Unexpected extra frame');
    }
    signal?.throwIfAborted();
    const timing = video ? estimateShift(left, right, left.length / fps, true) : { shift: null, confidence: 0 };
    const applied = video ? (startFrameB - startFrameA) / fps : 0;
    const peakTime = video ? peakFrame / fps : 0;
    const frameIndex = at === undefined ? peakFrame : selectedFrame;
    const complete = true;
    const scope = requestedWindow ? 'window' : plan.fullInputs ? 'full' : 'overlap';
    const findings = events.finish();
    onProgress?.(1);
    signal?.throwIfAborted();
    return { image, snapshots, result: {
      start, end, offset: applied, samples: framesCompared, peakTime, peakScore: peak.score,
      frameIndex, frameTime: video ? frameIndex / fps : 0, peakFrame,
      peakBounds: peak.bounds, peakChangedPixels: peak.changedPixels,
      changedFrames, firstChangedFrame, firstChangedTime: firstChangedFrame === null ? null :
        video ? firstChangedFrame / fps : 0,
      suggestedOffset: timing.shift === null ? null : applied + timing.shift, confidence: timing.confidence,
      quality: summarizeQuality(error, ssim, width * height, framesCompared),
      alignment: { offsetFrames: startFrameB - startFrameA, offsetSeconds: applied, fps },
      findings,
      ...(scores ? { scores } : {}),
      coverage: { strategy: 'exact', width, height, complete, ...plan, scope,
        ...(requestedWindow ? { requestedRange: { startFrame: windowStart, endFrame: windowEnd } } : {}),
        unmatchedA: unmatchedRanges(plan.totalFramesA, startFrameA, framesCompared),
        unmatchedB: unmatchedRanges(plan.totalFramesB, startFrameB, framesCompared) },
    } };
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    await Promise.allSettled(streams.map(stream => stream.return()));
    for (const input of inputs) input.dispose();
  }
}
