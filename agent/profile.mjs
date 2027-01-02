/** A frame-anchored regression profile. Frames are zero-based on each original video. */
function integer(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new TypeError(`${label} must be a safe integer >= ${minimum}`);
  }
  return value;
}

export function validateProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('Profile must be a JSON object');
  }
  const name = raw.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 100) {
    throw new TypeError('Profile name must be a nonempty string up to 100 characters');
  }
  const fps = raw.fps;
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps <= 0 || fps > 240) {
    throw new TypeError('Profile fps must be a number from 0 to 240');
  }
  const referenceFrame = integer(raw.referenceFrame, 'referenceFrame');
  const candidateFrame = integer(raw.candidateFrame, 'candidateFrame');
  const frames = integer(raw.frames, 'frames', 1);
  if (!Number.isSafeInteger(referenceFrame + frames) || !Number.isSafeInteger(candidateFrame + frames)) {
    throw new TypeError('Profile frame window exceeds safe integers');
  }
  if (!raw.control || typeof raw.control !== 'object' || Array.isArray(raw.control) ||
      typeof raw.control.path !== 'string' || !raw.control.path.trim()) {
    throw new TypeError('Profile control.path must name a normal local recording');
  }
  const controlFrame = integer(raw.control.frame, 'control.frame');
  if (!Number.isSafeInteger(controlFrame + frames)) {
    throw new TypeError('Profile control frame window exceeds safe integers');
  }
  const thresholdMultiplier = raw.thresholdMultiplier ?? 2;
  if (typeof thresholdMultiplier !== 'number' || !Number.isFinite(thresholdMultiplier) ||
      thresholdMultiplier < 1 || thresholdMultiplier > 100) {
    throw new TypeError('Profile thresholdMultiplier must be a number from 1 to 100');
  }
  return { name: name.trim(), fps, referenceFrame, candidateFrame, frames,
    control: { path: raw.control.path, frame: controlFrame }, thresholdMultiplier };
}

export function profileWindow(profile, frame) {
  return { startFrame: profile.referenceFrame, endFrame: profile.referenceFrame + profile.frames,
    offset: (frame - profile.referenceFrame) / profile.fps };
}

export function calibratedThreshold(peak, multiplier) {
  if (typeof peak !== 'number' || !Number.isFinite(peak) || peak < 0 || peak > 1) {
    throw new TypeError('Normal control must return a valid peak score');
  }
  const threshold = peak * multiplier;
  if (threshold >= 1) {
    throw new TypeError('Calibrated threshold reaches 1; choose a more stable normal control or lower multiplier');
  }
  return threshold;
}

export function profileEvidence(profile, baselinePeak, threshold) {
  return { name: profile.name, fps: profile.fps, referenceFrame: profile.referenceFrame,
    candidateFrame: profile.candidateFrame, controlFrame: profile.control.frame,
    frames: profile.frames, baselinePeak, thresholdMultiplier: profile.thresholdMultiplier,
    threshold, candidateRange: { startFrame: profile.candidateFrame,
      endFrame: profile.candidateFrame + profile.frames } };
}
