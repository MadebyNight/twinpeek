#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

const HELP = `TwinPeek — compare two images or videos locally

Usage
  twinpeek A B [options]
  twinpeek compare A B [options]
  twinpeek mcp

Options
  --offset SECONDS       Shift B relative to A (default 0)
  --at SECONDS           Export this time on A (default peak)
  --mode MODE            wipe, side, blend, or diff (default diff)
  --split FRACTION       Wipe position from 0 to 1 (default 0.5)
  --blend FRACTION       Blend opacity from 0 to 1 (default 0.5)
  --threshold FRACTION   Change threshold from 0 to 1
  --png PATH             Write a comparison PNG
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
  if (input[0] === 'compare') input.shift();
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
  };
  const paths = [];
  let failOnChange = false;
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
    if (arg === '--mode') {
      const mode = input[++i];
      if (!['wipe', 'side', 'blend', 'diff'].includes(mode)) {
        throw usageError('--mode must be wipe, side, blend, or diff');
      }
      values.mode = mode;
      continue;
    }
    if (arg === '--png') { values.png = pathOption(arg, input[++i]); continue; }
    if (arg === '--report') { values.report = pathOption(arg, input[++i]); continue; }
    if (arg.startsWith('-')) throw usageError(`Unknown option: ${arg}`);
    paths.push(arg);
  }
  if (paths.length !== 2) throw usageError('Provide exactly two input paths: A B');
  if (values.vmaf && !values.exact) throw usageError('--vmaf requires --exact');
  return { options: { a: paths[0], b: paths[1], ...values }, failOnChange };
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
  const { options, failOnChange } = parse(args);
  const { comparePaths } = await import('../agent/engine.mjs');
  const result = await comparePaths(options);
  if (failOnChange && options.exact && !result.coverage?.fullInputs) {
    throw new Error('Exact change gate requires both full inputs. Rerun without --fail-on-change to inspect the overlap.');
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (failOnChange && result.changed === true) process.exitCode = 1;
}

main().catch(error => {
  process.stderr.write(`${JSON.stringify({ error: error?.message || String(error), code: error?.code || 'COMPARISON_ERROR' })}\n`);
  process.exitCode = 2;
});
