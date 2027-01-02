import path from 'node:path';
import { appendFile, lstat, readFile, stat, writeFile } from 'node:fs/promises';
import { comparePaths } from './engine.mjs';
import { calibratedThreshold, profileEvidence, profileWindow, validateProfile } from './profile.mjs';

function outputError(message) {
  const error = new Error(message);
  error.code = 'OUTPUT_ERROR';
  return error;
}

function inputError(message) {
  const error = new Error(message);
  error.code = 'USAGE_ERROR';
  return error;
}

function classifyCompareError(error) {
  if (/^(Frame window must be within|at must be inside the exact overlap)/.test(error?.message ?? '')) {
    error.code = 'USAGE_ERROR';
  } else if (/^(Incomplete video decode|Unexpected timestamp or missing frame|Unexpected extra frame|Decoded \d+ of \d+ expected frames)/.test(error?.message ?? '')) {
    error.code = 'INCOMPLETE_ERROR';
  }
  return error;
}

async function checkNewFile(file) {
  let parent;
  try { parent = await stat(path.dirname(file)); }
  catch { throw outputError('Output parent does not exist: ' + file); }
  if (!parent.isDirectory()) throw outputError('Output parent is not a directory: ' + file);
  try {
    await lstat(file);
    throw outputError('Output already exists: ' + file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function cell(value) {
  return String(value ?? '—').replace(/[|\r\n]/g, ' ');
}

function summary(result, exitCode) {
  const finding = result.findings?.[0];
  const coverage = result.coverage ?? {};
  const profile = result.profile;
  return `### TwinPeek CI: ${cell(result.verdict ?? (exitCode === 3 ? 'incomplete' : exitCode === 1 ? 'changed' : 'pass'))}\n\n` +
    `| Check | Result |\n| --- | --- |\n` +
    `| Exit code | ${exitCode} |\n` +
    `| A frames | ${cell(coverage.startFrameA)}–${cell(coverage.startFrameA == null ? null : coverage.startFrameA + coverage.framesCompared)} (end exclusive) |\n` +
    `| Compared frames | ${cell(coverage.framesCompared)} |\n` +
    `| Scope / full inputs | ${cell(coverage.scope)} / ${cell(coverage.fullInputs)} |\n` +
    `| Peak score / threshold | ${cell(result.peakScore)} / ${cell(result.threshold)} |\n` +
    `| First finding | ${finding ? `${cell(finding.startFrame)}–${cell(finding.endFrame)} (end exclusive)` : '—'} |\n` +
    (profile ? `| Event | ${cell(profile.name)} |\n` +
      `| B original frames | ${cell(profile.candidateRange.startFrame)}–${cell(profile.candidateRange.endFrame)} (end exclusive) |\n` +
      `| Normal peak × multiplier | ${cell(profile.baselinePeak)} × ${cell(profile.thresholdMultiplier)} |\n` : '') +
    `| Diff PNG | ${cell(result.artifacts?.png)} |\n` +
    `| JSON | ${cell(result.artifacts?.json)} |\n\n`;
}

/** Resolve a saved event profile and calibrate from a separate normal recording. */
export async function prepareProfileComparison(options, { compare = comparePaths } = {}) {
  if (!options.profile) return options;
  if (options.startFrame !== undefined || options.endFrame !== undefined ||
      options.threshold !== undefined || (options.offset !== undefined && options.offset !== 0) ||
      options.vmaf === true || options.exact === false || options.fullResolution === true) {
    throw inputError('profile sets exact mode, window, offset and threshold; do not combine conflicting options or VMAF');
  }
  let profile;
  try {
    profile = validateProfile(JSON.parse(await readFile(options.profile, 'utf8')));
  } catch (error) { throw inputError(`Invalid profile: ${error.message}`); }
  const control = path.resolve(path.dirname(path.resolve(options.profile)), profile.control.path);
  try {
    const info = await stat(control);
    if (!info.isFile()) throw new Error('not a regular file');
  } catch (error) { throw inputError(`Cannot read normal control: ${error.message}`); }
  if (control === path.resolve(options.a) || control === path.resolve(options.b)) {
    throw inputError('Normal control must be a separate recording');
  }
  const { startFrame, endFrame, offset } = profileWindow(profile, profile.control.frame);
  let normal;
  try {
    normal = await compare({ a: options.a, b: control, exact: true, startFrame, endFrame,
      offset, threshold: 0, timeline: false });
  } catch (error) { throw classifyCompareError(error); }
  if (normal.coverage?.strategy !== 'exact' || normal.coverage.complete !== true ||
      normal.coverage.framesCompared !== profile.frames) {
    const error = new Error('Normal control did not complete the selected frame window');
    error.code = 'INCOMPLETE_ERROR';
    throw error;
  }
  if (!Number.isFinite(normal.coverage.fps) || Math.abs(normal.coverage.fps - profile.fps) > 1e-3) {
    throw inputError(`Profile fps ${profile.fps} disagrees with measured ${normal.coverage.fps} fps`);
  }
  if (normal.coverage.startFrameA !== profile.referenceFrame ||
      normal.coverage.startFrameB !== profile.control.frame) {
    throw inputError('Normal control anchor does not map to the configured frame');
  }
  let threshold;
  try { threshold = calibratedThreshold(normal.peakScore, profile.thresholdMultiplier); }
  catch (error) { throw inputError(error.message); }
  return { ...options, ...profileWindow(profile, profile.candidateFrame), exact: true, threshold,
    profile: profileEvidence(profile, normal.peakScore, threshold) };
}

/** Run an exact CI comparison and persist artifacts without overwriting files. */
export async function runCi({ json, ...options }, { compare = comparePaths, summaryPath = process.env.GITHUB_STEP_SUMMARY } = {}) {
  if (!json || !options.png) throw outputError('CI requires new --png and --json output paths');
  for (const file of [options.a, options.b]) {
    if (!file) throw inputError('CI requires two input files');
    let info;
    try { info = await stat(file); }
    catch { throw inputError('Cannot read input file: ' + file); }
    if (!info.isFile()) throw inputError('Expected an input file: ' + file);
  }
  const outputs = [options.png, json, options.report].filter(Boolean).map(file => path.resolve(file));
  if (new Set(outputs).size !== outputs.length) throw outputError('Use separate output paths for PNG, JSON and HTML');
  await Promise.all(outputs.map(checkNewFile));
  const settings = await prepareProfileComparison(options, { compare });
  let result;
  try { result = await compare({ ...settings, exact: true }); }
  catch (error) { throw classifyCompareError(error); }
  if (result?.coverage?.strategy !== 'exact' || typeof result.changed !== 'boolean') {
    throw new Error('CI requires an exact result with coverage and changed fields');
  }
  const exitCode = result.coverage.complete !== true || result.coverage.scope === 'overlap'
    ? 3 : result.changed ? 1 : 0;
  result.artifacts ??= {};
  result.artifacts.json = path.resolve(json);
  try {
    await writeFile(result.artifacts.json, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' });
    if (summaryPath) await appendFile(summaryPath, summary(result, exitCode));
  } catch (error) {
    throw outputError(`Could not write CI output: ${error.message}`);
  }
  return { result, exitCode };
}
