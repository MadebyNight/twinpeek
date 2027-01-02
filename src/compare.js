import { analyze } from './analysis.js';
import { compareExact, inspectExactSources } from './exact.js';
import { makeReport } from './export.js';
import { openSource, rangeFor, seekSource } from './media.js';
import { dimensions, drawSource, render } from './render.js';

const MODES = new Set(['wipe', 'side', 'diff', 'blend']);
const SAMPLE_WIDTH = 80;
const SAMPLE_HEIGHT = 45;

function unitInterval(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be a finite number from 0 to 1`);
  }
  return value;
}

function optionalTime(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number of seconds`);
  }
  return value;
}

function canvas(width, height) {
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  if (!result.getContext('2d')) throw new Error('Canvas 2D is unavailable');
  return result;
}

function meanDifference(a, b) {
  const aa = a.data;
  const bb = b.data;
  if (a.width !== b.width || a.height !== b.height || aa.length !== bb.length) {
    throw new RangeError('Compared frames must have matching dimensions');
  }
  let total = 0;
  for (let i = 0; i < aa.length; i += 4) {
    total += Math.abs(aa[i] - bb[i]) +
      Math.abs(aa[i + 1] - bb[i + 1]) +
      Math.abs(aa[i + 2] - bb[i + 2]);
  }
  return total / (a.width * a.height * 3 * 255);
}

function frame(source, target, time) {
  drawSource(target, source, time);
  return target.getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, target.width, target.height);
}

function sourceDetails(source) {
  return {
    name: source.name,
    kind: source.kind,
    width: source.width,
    height: source.height,
    duration: Number.isFinite(source.duration) ? source.duration : null,
  };
}

function toPng(target) {
  return new Promise((resolve, reject) => {
    target.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed')), 'image/png');
  });
}

function checkFiles(files) {
  if (!Array.isArray(files) || files.length !== 2 || files.some(file => !(file instanceof File))) {
    throw new TypeError('compare requires exactly two browser File objects');
  }
}

/** Check exact-mode compatibility locally, without uploading or rendering a report. */
export async function preflight(files) {
  const sources = [];
  try {
    checkFiles(files);
    for (const file of files) sources.push(await openSource(file));
    const { fps, frames } = await inspectExactSources(sources);
    return { compatible: true, reason: null, sources: sources.map((source, i) => ({
      ...sourceDetails(source), fps, frames: frames[i],
    })) };
  } catch (error) {
    return { compatible: false, reason: error?.message || String(error),
      sources: sources.map(source => ({ ...sourceDetails(source), fps: null, frames: null })) };
  } finally {
    for (const source of sources) source.dispose();
  }
}

/**
 * Compare two browser Files without uploading either one.
 * Times and offsets are seconds on A's clock; B is displayed at A + offset.
 * The returned peak always describes the scan, even when `at` selects a
 * different exported frame. Callers own the returned Blob objects.
 */
export async function compare(files, options = {}) {
  checkFiles(files);
  if (!options || typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  const mode = options.mode ?? 'diff';
  if (!MODES.has(mode)) throw new RangeError('mode must be wipe, side, diff, or blend');
  const split = unitInterval(options.split ?? 0.5, 'split');
  const blend = unitInterval(options.blend ?? 0.5, 'blend');
  const threshold = unitInterval(options.threshold ?? 0, 'threshold');
  const offset = optionalTime(options.offset ?? 0, 'offset');
  const requestedTime = options.at === undefined ? undefined : optionalTime(options.at, 'at');
  if (options.vmaf) throw new Error('VMAF requires the local Node, CLI or MCP interface');
  if (options.exact !== undefined && typeof options.exact !== 'boolean') throw new TypeError('exact must be a boolean');
  if (options.timeline !== undefined && typeof options.timeline !== 'boolean') {
    throw new TypeError('timeline must be a boolean');
  }
  if ((options.startFrame !== undefined || options.endFrame !== undefined) &&
      !(options.exact || options.fullResolution)) {
    throw new RangeError('Frame windows require exact comparison');
  }
  options.signal?.throwIfAborted();
  const sources = [];

  try {
    for (const file of files) sources.push(await openSource(file));
    const hasStill = sources.some(source => source.kind === 'image');
    if (hasStill && offset !== 0) {
      throw new RangeError('B offset must be 0 when comparing images');
    }
    if (options.fullResolution && (!sources.every(s => s.kind === 'image') ||
        sources[0].width !== sources[1].width || sources[0].height !== sources[1].height)) {
      throw new RangeError('Full resolution requires two still images of the same dimensions');
    }
    if (options.exact || options.fullResolution) {
      const { result, image, snapshots } = await compareExact(sources, {
        offset, threshold, at: requestedTime, mode, split, blend, png: options.png, report: options.report,
        capture: options.capture,
        signal: options.signal, onProgress: options.onProgress,
        startFrame: options.startFrame, endFrame: options.endFrame, timeline: options.timeline,
      });
      const output = { result: { schemaVersion: 1, sources: sources.map(sourceDetails),
        ...result, mode, threshold, changed: result.peakScore > threshold,
        verdict: result.coverage.scope === 'overlap' ? 'incomplete' : result.quality.perfect ? 'same' :
          result.peakScore > threshold ? 'changed' : 'within-tolerance' } };
      if (options.profile) {
        const p = options.profile;
        const c = result.coverage;
        if (!c.fps || !Number.isFinite(p.fps) || Math.abs(p.fps - c.fps) > 0.001 || c.startFrameA !== p.referenceFrame ||
            c.startFrameB !== p.candidateFrame || c.framesCompared !== p.frames || p.threshold !== threshold) {
          throw new RangeError('Event profile does not match the measured frame rate, anchors, range or threshold');
        }
        output.result.profile = p;
      }
      if (image) output.png = await toPng(image);
      if (snapshots) output.snapshots = snapshots;
      if (options.report) {
        const reportTime = result.frameTime + (result.coverage.fps ? 0.5 / result.coverage.fps : 0);
        output.report = await makeReport({
          files, offset: result.offset, time: reportTime,
          mode, split, blend,
          labels: sources.map(source => source.name), durations: sources.map(source => source.duration),
          snapshots, snapshotTime: result.frameTime, evidence: output.result,
        });
      }
      return output;
    }
    const range = rangeFor(sources, offset);
    const start = range.start;
    const end = range.end;
    if (!hasStill && !(end > start)) {
      throw new RangeError('B offset leaves no overlapping video frames');
    }
    if (requestedTime !== undefined &&
        (requestedTime < start || (end > start ? requestedTime >= end : requestedTime !== 0))) {
      throw new RangeError(`at must be within the overlap [${start}, ${end}) on A's clock`);
    }
    const scanCanvases = [canvas(SAMPLE_WIDTH, SAMPLE_HEIGHT), canvas(SAMPLE_WIDTH, SAMPLE_HEIGHT)];
    let samples;
    let peakTime;
    let peakScore;
    let suggestedOffset = null;
    let confidence = 0;

    if (sources.every(source => source.kind === 'image')) {
      const images = sources.map((source, index) => frame(source, scanCanvases[index], 0));
      peakScore = meanDifference(images[0], images[1]);
      samples = 1;
      peakTime = 0;
    } else {
      const analysis = await analyze({
        duration: end - start,
        signal: options.signal,
        progress: options.onProgress,
        sample: async elapsed => {
          const t = start + elapsed;
          await Promise.all(sources.map((source, index) =>
            seekSource(source, t + (index ? offset : 0))));
          return sources.map((source, index) =>
            frame(source, scanCanvases[index], t + (index ? offset : 0)));
        },
      });
      samples = analysis.scores.length;
      peakTime = start + analysis.peak;
      peakScore = Math.max(...analysis.scores);
      suggestedOffset = hasStill || analysis.shift === null ? null : offset + analysis.shift;
      confidence = hasStill ? 0 : analysis.confidence;
    }

    const frameTime = requestedTime ?? peakTime;
    await Promise.all(sources.map((source, index) =>
      seekSource(source, frameTime + (index ? offset : 0))));
    const result = {
      schemaVersion: 1,
      sources: sources.map(sourceDetails),
      offset,
      start,
      end,
      samples,
      peakTime,
      peakScore,
      suggestedOffset,
      confidence,
      frameTime,
      mode,
      threshold,
      changed: peakScore > threshold,
      verdict: 'preview',
      coverage: { strategy: 'preview', width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT,
        complete: false, fullInputs: false, sampleCount: samples },
    };
    const output = { result };
    if (options.png) {
      const size = dimensions(sources, mode);
      const target = canvas(size.width, size.height);
      render(target, sources, { mode, time: frameTime, offset, split, blend });
      output.png = await toPng(target);
    }
    if (options.report) {
      output.report = await makeReport({
        files,
        offset,
        time: frameTime,
        mode,
        split,
        blend,
        labels: sources.map(source => source.name),
        durations: sources.map(source => source.duration),
        snapshots: sources.map(source => source.preview || source.element),
        evidence: output.result,
      });
    }
    return output;
  } finally {
    for (const source of sources) source.dispose();
  }
}
