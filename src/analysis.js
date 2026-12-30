/**
 * Sample two video streams at the same clock times and estimate their difference.
 *
 * sample(t) supplies two 80×45 ImageData-like objects. The caller owns video
 * seeking and any previously applied manual offset. "shift" is seconds to ADD
 * to the B playhead after this analysis, or null when evidence is too weak.
 * A null shift is intentional for stills, short clips, and repeated motion.
 */

const WIDTH = 80;
const HEIGHT = 45;
const CELLS_X = 20;
const CELLS_Y = 15;
const CELL_W = WIDTH / CELLS_X;
const CELL_H = HEIGHT / CELLS_Y;

function assertFrame(frame) {
  if (!frame || frame.width !== WIDTH || frame.height !== HEIGHT ||
      !frame.data || frame.data.length < WIDTH * HEIGHT * 4) {
    throw new TypeError('sample(t) must return two 80×45 ImageData frames');
  }
}

function descriptor(frame) {
  const data = frame.data;
  const result = new Float32Array(CELLS_X * CELLS_Y);
  let cell = 0;
  for (let cy = 0; cy < CELLS_Y; cy++) {
    for (let cx = 0; cx < CELLS_X; cx++) {
      let sum = 0;
      for (let y = cy * CELL_H; y < (cy + 1) * CELL_H; y++) {
        for (let x = cx * CELL_W; x < (cx + 1) * CELL_W; x++) {
          const i = (y * WIDTH + x) * 4;
          sum += (0.2126 * data[i] + 0.7152 * data[i + 1] +
                  0.0722 * data[i + 2]) / 255;
        }
      }
      result[cell++] = sum / (CELL_W * CELL_H);
    }
  }
  return result;
}

function distance(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

function pixelDifference(a, b) {
  let total = 0;
  const aa = a.data;
  const bb = b.data;
  for (let i = 0; i < WIDTH * HEIGHT * 4; i += 4) {
    total += Math.abs(aa[i] - bb[i]) +
             Math.abs(aa[i + 1] - bb[i + 1]) +
             Math.abs(aa[i + 2] - bb[i + 2]);
  }
  return total / (WIDTH * HEIGHT * 3 * 255);
}

export function estimateShift(left, right, duration, frameAccurate = false) {
  const count = left.length;
  const step = duration / count;
  const maxLag = Math.min(Math.floor(count * 0.16), Math.floor(3 / step));
  if (maxLag < 2) return { shift: null, confidence: 0 };

  // Only compare the common middle span. This keeps every lag's score based
  // on the same A frames rather than rewarding a shift that drops hard frames.
  const first = maxLag;
  const last = count - maxLag;
  let motionA = 0, motionB = 0;
  for (let i = first + 1; i < last; i++) {
    motionA += distance(left[i], left[i - 1]);
    motionB += distance(right[i], right[i - 1]);
  }
  // A one-sided flash can disappear beyond the search window at a large
  // lag. Without motion in both inputs there is no evidence for alignment.
  const motion = Math.min(motionA, motionB) / Math.max(1, last - first - 1);
  if (motion < (frameAccurate ? 0.001 : 0.008)) return { shift: null, confidence: 0 };

  const candidates = [];
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let error = 0;
    for (let i = first; i < last; i++) error += distance(left[i], right[i + lag]);
    candidates.push({ lag, error: error / (last - first) });
  }
  candidates.sort((a, b) => a.error - b.error);
  const best = candidates[0];
  const baseline = candidates.find(item => item.lag === 0).error;
  const improvement = (baseline - best.error) / Math.max(baseline, 0.00001);
  const alternative = candidates.find(item => Math.abs(item.lag - best.lag) > (frameAccurate ? 0 : 2));
  const separation = alternative
    ? (alternative.error - best.error) / Math.max(alternative.error, 0.00001)
    : 0;

  // A repeated pattern can have several equally good alignments. In that
  // case there is no reliable offset to suggest.
  if (best.lag === 0 || improvement < 0.12 || separation < 0.04) {
    return { shift: null, confidence: 0 };
  }
  const confidence = Math.min(1, Math.max(0,
    improvement * 0.55 + separation * 0.35 + Math.min(motion / 0.08, 1) * 0.10));
  if (confidence < 0.2) return { shift: null, confidence: 0 };
  return { shift: best.lag * step, confidence };
}

export async function analyze({ sample, duration, signal, progress } = {}) {
  if (typeof sample !== 'function') throw new TypeError('sample must be a function');
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('duration must be a positive finite number');
  }
  const count = Math.min(100, Math.max(60, Math.ceil(duration * 9)));
  const scores = [];
  const left = [];
  const right = [];
  for (let i = 0; i < count; i++) {
    if (signal?.aborted) throw signal.reason || new DOMException('Analysis cancelled', 'AbortError');
    const t = i * duration / count;
    const pair = await sample(t);
    if (signal?.aborted) throw signal.reason || new DOMException('Analysis cancelled', 'AbortError');
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new TypeError('sample(t) must return [frameA, frameB]');
    }
    assertFrame(pair[0]);
    assertFrame(pair[1]);
    scores.push(pixelDifference(pair[0], pair[1]));
    left.push(descriptor(pair[0]));
    right.push(descriptor(pair[1]));
    progress?.((i + 1) / count);
  }
  let maxIndex = 0;
  for (let i = 1; i < count; i++) if (scores[i] > scores[maxIndex]) maxIndex = i;
  return {
    scores,
    peak: maxIndex * duration / count,
    ...estimateShift(left, right, duration),
  };
}
