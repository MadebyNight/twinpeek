/** Zero-based, half-open ranges outside the measured A/B frame pairs. */
export function unmatchedRanges(total, start, count) {
  const ranges = [];
  if (start > 0) ranges.push({ startFrame: 0, endFrame: start });
  if (start + count < total) ranges.push({ startFrame: start + count, endFrame: total });
  return ranges;
}

function union(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/** Collect maximal contiguous runs of frames whose score exceeds threshold. */
export function findingCollector(threshold) {
  const findings = [];
  let active = null;
  return {
    add(frame, score, bounds) {
      if (score <= threshold) {
        if (active) findings.push(active);
        active = null;
        return;
      }
      if (!active) active = { startFrame: frame, endFrame: frame + 1,
        peakFrame: frame, peakScore: score, bounds };
      else {
        active.endFrame = frame + 1;
        active.bounds = union(active.bounds, bounds);
        if (score > active.peakScore) {
          active.peakScore = score;
          active.peakFrame = frame;
        }
      }
    },
    finish() {
      if (active) findings.push(active);
      active = null;
      return findings;
    },
  };
}
