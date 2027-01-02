#!/usr/bin/env node
import { appendFile, readFile } from 'node:fs/promises';

const HELP = `TwinPeek — compare two images or videos locally

Usage
  twinpeek A B [options]
  twinpeek compare A B [options]
  twinpeek ci A B --png DIFF.png --json RESULT.json [options]
  twinpeek ci A B --profile event.json --png DIFF.png --json RESULT.json
  twinpeek mcp

Options
  --offset SECONDS       Shift B relative to A (default 0)
  --at SECONDS           Export this time on A (default peak)
  --mode MODE            wipe, side, blend, or diff (default diff)
  --split FRACTION       Wipe position from 0 to 1 (default 0.5)
  --blend FRACTION       Blend opacity from 0 to 1 (default 0.5)
  --threshold FRACTION   Change threshold from 0 to 1
  --start-frame INDEX    First A frame to check (exact, inclusive)
  --end-frame INDEX      Stop before this A frame (exact, exclusive)
  --window START:END     CI shorthand for the exact A frame range
  --profile PATH         CI: event anchors and normal-control calibration JSON
  --png PATH             Write a comparison PNG
  --json PATH            CI: write the result JSON
  --report PATH          Write an HTML report
  --fail-on-change       Exit 1 on change. Exact checks require full inputs
  --full-resolution      Measure same-size stills at native resolution
  --exact                Compare every overlapping frame at native resolution
  --vmaf                 Add FFmpeg libvmaf to --exact video (A is reference)
  --help                 Show this help
  --version              Print the package version

Examples
  twinpeek before.png after.png --mode diff --png changes.png
  twinpeek reference.mp4 encode.mp4 --exact --vmaf
  twinpeek compare before.mp4 after.mp4 --at 3.5 --offset -0.2 --fail-on-change
  twinpeek ci before.webm after.webm --window 60:120 --threshold .01 --png diff.png --json result.json
  twinpeek ci reference.webm candidate.webm --profile event.json --png diff.png --json result.json --report report.html

CI exit codes: 0 pass, 1 changed, 2 incompatible, 3 incomplete, 4 invocation/output error.
`;

function usageError(message) {
  const error = new Error(message);
  error.code = 'USAGE_ERROR';
  return error;
}

function numberOption(flag, raw, { min = -Infinity, max = Infinity } = {}) {
  if (raw === undefined || raw === '') throw usageError(`${flag} requires a number`);
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    const range = Number.isFinite(min) && Number.isFinite(max) ? ` between ${min} and ${max}` : '';
    throw usageError(`${flag} requires a finite number${range}`);
  }
  return value;
}

function pathOption(flag, raw) {
  if (!raw || raw.startsWith('--')) throw usageError(`${flag} requires an output path`);
  return raw;
}

function parse(args) {
  const input = [...args];
  const ci = input[0] === 'ci';
  if (input[0] === 'compare' || ci) input.shift();
  const values = {
    offset: 0,
    at: undefined,
    mode: 'diff',
    split: .5,
    blend: .5,
    threshold: undefined,
    png: undefined,
    report: undefined,
    fullResolution: false,
    ...(ci ? { exact: true } : {}),
  };
  const paths = [];
  let failOnChange = false;
  let windowUsed = false;
  for (let i = 0; i < input.length; i++) {
    const arg = input[i];
    if (arg === '--fail-on-change') { failOnChange = true; continue; }
    if (arg === '--full-resolution') { values.fullResolution = true; continue; }
    if (arg === '--exact') { values.exact = true; continue; }
    if (arg === '--vmaf') { values.vmaf = true; continue; }
    if (arg === '--offset') { values.offset = numberOption(arg, input[++i]); continue; }
    if (arg === '--at') { values.at = numberOption(arg, input[++i], { min: 0 }); continue; }
    if (arg === '--split') { values.split = numberOption(arg, input[++i], { min: 0, max: 1 }); continue; }
    if (arg === '--blend') { values.blend = numberOption(arg, input[++i], { min: 0, max: 1 }); continue; }
    if (arg === '--threshold') { values.threshold = numberOption(arg, input[++i], { min: 0, max: 1 }); continue; }
    if (arg === '--start-frame') {
      if (windowUsed) throw usageError('--window cannot be combined with frame flags');
      values.startFrame = numberOption(arg, input[++i], { min: 0 }); continue;
    }
    if (arg === '--end-frame') {
      if (windowUsed) throw usageError('--window cannot be combined with frame flags');
      values.endFrame = numberOption(arg, input[++i], { min: 1 }); continue;
    }
    if (arg === '--window') {
      if (!ci) throw usageError('--window is only available with ci');
      const raw = input[++i];
      const match = /^(0|[1-9]\d*):([1-9]\d*)$/.exec(raw ?? '');
      if (!match || Number(match[2]) <= Number(match[1]) || !Number.isSafeInteger(Number(match[2]))) {
        throw usageError('--window requires START:END with integer A frames and END > START');
      }
      if (values.startFrame !== undefined || values.endFrame !== undefined) throw usageError('--window cannot be combined with frame flags');
      values.startFrame = Number(match[1]); values.endFrame = Number(match[2]);
      windowUsed = true;
      continue;
    }
    if (arg === '--mode') {
      const mode = input[++i];
      if (!['wipe', 'side', 'blend', 'diff'].includes(mode)) {
        throw usageError('--mode must be wipe, side, blend, or diff');
      }
      values.mode = mode;
      continue;
    }
    if (arg === '--png') { values.png = pathOption(arg, input[++i]); continue; }
    if (arg === '--profile') {
      if (!ci) throw usageError('--profile is only available with ci');
      values.profile = pathOption(arg, input[++i]); continue;
    }
    if (arg === '--json') {
      if (!ci) throw usageError('--json is only available with ci');
      values.json = pathOption(arg, input[++i]); continue;
    }
    if (arg === '--report') { values.report = pathOption(arg, input[++i]); continue; }
    if (arg.startsWith('-')) throw usageError(`Unknown option: ${arg}`);
    paths.push(arg);
  }
  if (paths.length !== 2) throw usageError('Provide exactly two input paths: A B');
  if (values.vmaf && !values.exact) throw usageError('--vmaf requires --exact');
  if ((values.startFrame !== undefined || values.endFrame !== undefined) && !values.exact) throw usageError('Frame bounds require --exact');
  for (const key of ['startFrame', 'endFrame']) {
    if (values[key] !== undefined && !Number.isSafeInteger(values[key])) throw usageError(`${key} requires a safe integer`);
  }
  if (values.startFrame !== undefined && values.endFrame !== undefined && values.endFrame <= values.startFrame) {
    throw usageError('--end-frame must be greater than --start-frame');
  }
  if (ci && (!values.png || !values.json || failOnChange || values.fullResolution)) {
    throw usageError('ci requires --png and --json; --fail-on-change and --full-resolution are not supported');
  }
  if (values.profile && (values.startFrame !== undefined || values.endFrame !== undefined ||
      values.threshold !== undefined || values.offset !== 0 || values.vmaf)) {
    throw usageError('--profile cannot be combined with offset, threshold, frame window, or VMAF flags');
  }
  return { options: { a: paths[0], b: paths[1], ...values }, failOnChange, ci };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(HELP);
    return;
  }
  if (args.includes('--version') || args.includes('-v')) {
    const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    process.stdout.write(`${packageJson.version}\n`);
    return;
  }
  if (args[0] === 'mcp') {
    if (args.length !== 1) throw usageError('mcp takes no arguments');
    await (await import('../agent/mcp.mjs')).serve();
    return;
  }
  const { options, failOnChange, ci } = parse(args);
  if (ci) {
    const { runCi } = await import('../agent/ci.mjs');
    const { result, exitCode } = await runCi(options);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = exitCode;
    return;
  }
  const { comparePaths } = await import('../agent/engine.mjs');
  const result = await comparePaths(options);
  if (failOnChange && options.exact && !result.coverage?.fullInputs) {
    throw new Error('Exact change gate requires both full inputs. Rerun without --fail-on-change to inspect the overlap.');
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (failOnChange && result.changed === true) process.exitCode = 1;
}

await main().catch(async error => {
  const exitCode = process.argv[2] === 'ci'
    ? (error?.code === 'USAGE_ERROR' || error?.code === 'OUTPUT_ERROR' ? 4 : error?.code === 'INCOMPLETE_ERROR' ? 3 : 2)
    : 2;
  process.stderr.write(`${JSON.stringify({ error: error?.message || String(error), code: error?.code || 'COMPARISON_ERROR' })}\n`);
  if (process.argv[2] === 'ci' && process.env.GITHUB_STEP_SUMMARY) {
    try {
      await appendFile(process.env.GITHUB_STEP_SUMMARY,
        `### TwinPeek CI: ${exitCode === 4 ? 'invocation error' : exitCode === 3 ? 'incomplete' : 'incompatible or failed'}\n\nExit code: ${exitCode}. ${String(error?.message || error).replace(/[\r\n]/g, ' ')}\n\n`);
    } catch { /* stderr retains the primary error. */ }
  }
  process.exitCode = exitCode;
});
