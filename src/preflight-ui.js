// UI range values are absolute, zero-based frame boundaries on A's clock.
export function overlapFrames(sources, offset = 0) {
  if (!sources?.length || sources.length !== 2) return null;
  if (sources[0].kind === 'image' && sources[1].kind === 'image') {
    return { start: 0, end: 1, fps: null };
  }
  const fps = sources[0].fps;
  if (!Number.isFinite(fps) || fps <= 0 || !sources.every(source => Number.isInteger(source.frames))) return null;
  const lag = Math.round(offset * fps);
  if (Math.abs(offset - lag / fps) > Math.min(0.000501, 0.05 / fps)) return null;
  const start = Math.max(0, -lag);
  const end = Math.min(sources[0].frames, sources[1].frames - lag);
  return end > start ? { start, end, fps } : null;
}

export function frameBoundary(value, unit, fps) {
  if (String(value).trim() === '') return NaN;
  const number = Number(value);
  if (!Number.isFinite(number) || (unit === 'seconds' && (!Number.isFinite(fps) || fps <= 0))) return NaN;
  return Math.round(number * (unit === 'seconds' ? fps : 1));
}

export function validWindow(start, end, overlap) {
  return !!overlap && Number.isInteger(start) && Number.isInteger(end) &&
    start >= overlap.start && end <= overlap.end && start < end;
}
