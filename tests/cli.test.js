import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cliPath = fileURLToPath(new URL('../bin/twinpeek.mjs', import.meta.url));
const cliSource = await readFile(cliPath, 'utf8');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'twinpeek-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'bin'));
  await mkdir(join(root, 'agent'));
  await writeFile(join(root, 'package.json'), '{"type":"module","version":"9.8.7"}\n');
  await writeFile(join(root, 'bin', 'twinpeek.mjs'), cliSource);
  await writeFile(join(root, 'agent', 'engine.mjs'), `export async function comparePaths(options) {
    return { changed: true, artifacts: {}, received: options };
  }\n`);
  await writeFile(join(root, 'agent', 'ci.mjs'), `export async function runCi(options) {
    return { result: { received: options }, exitCode: 3 };
  }\n`);
  return join(root, 'bin', 'twinpeek.mjs');
}

function run(cli, ...args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 5000 });
}

test('direct and compare forms pass typed options to the engine', async t => {
  const cli = await fixture(t);
  const direct = run(cli, 'before.png', 'after.png');
  assert.equal(direct.status, 0);
  assert.equal(direct.stderr, '');
  assert.deepEqual(JSON.parse(direct.stdout).received, {
    a: 'before.png', b: 'after.png', offset: 0, mode: 'diff',
    split: .5, blend: .5, fullResolution: false,
  });
  const explicit = run(cli, 'compare', 'A.mp4', 'B.mp4', '--offset', '-.2', '--at', '3.5',
    '--mode', 'diff', '--split', '0', '--blend', '1', '--threshold', '.12',
    '--png', 'out.png', '--report', 'out.html', '--full-resolution');
  assert.equal(explicit.status, 0);
  assert.deepEqual(JSON.parse(explicit.stdout).received, {
    a: 'A.mp4', b: 'B.mp4', offset: -.2, at: 3.5, mode: 'diff',
    split: 0, blend: 1, threshold: .12, png: 'out.png', report: 'out.html',
    fullResolution: true,
  });
});

test('change gate returns code 1 after emitting the result', async t => {
  const cli = await fixture(t);
  const result = run(cli, 'A', 'B', '--fail-on-change');
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).changed, true);
  assert.equal(result.stderr, '');
});

test('quality flags are explicit and the exact gate refuses incomplete coverage', async t => {
  const cli = await fixture(t);
  const result = run(cli, 'A', 'B', '--exact', '--vmaf');
  assert.equal(result.status, 0);
  const { received } = JSON.parse(result.stdout);
  assert.equal(received.exact, true);
  assert.equal(received.vmaf, true);
  assert.equal(run(cli, 'A', 'B', '--vmaf').status, 2);
  const incomplete = run(cli, 'A', 'B', '--exact', '--fail-on-change');
  assert.equal(incomplete.status, 2);
  assert.match(JSON.parse(incomplete.stderr).error, /full inputs/);
});

test('invalid arguments return one JSON error on stderr and code 2', async t => {
  const cli = await fixture(t);
  for (const args of [[], ['A'], ['A', 'B', 'C'], ['A', 'B', '--mode', 'other'],
    ['A', 'B', '--split', '1.1'], ['A', 'B', '--at', '-1'],
    ['A', 'B', '--png', '--mode'], ['A', 'B', '--unknown']]) {
    const result = run(cli, ...args);
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.equal(result.stdout, '');
    assert.equal(JSON.parse(result.stderr).code, 'USAGE_ERROR');
  }
});

test('help and version work without the engine', async t => {
  const cli = await fixture(t);
  const help = run(cli, '--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage/);
  const version = run(cli, '--version');
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), '9.8.7');
});

test('ci passes exact window and artifact options to the runner', async t => {
  const cli = await fixture(t);
  const result = run(cli, 'ci', 'A.webm', 'B.webm', '--window', '60:120',
    '--threshold', '.01', '--png', 'diff.png', '--json', 'result.json', '--report', 'report.html');
  assert.equal(result.status, 3);
  assert.deepEqual(JSON.parse(result.stdout).received, {
    a: 'A.webm', b: 'B.webm', offset: 0, mode: 'diff', split: .5, blend: .5,
    threshold: .01, png: 'diff.png', json: 'result.json', report: 'report.html',
    fullResolution: false, exact: true, startFrame: 60, endFrame: 120
  });
  for (const args of [
    ['ci', 'A', 'B', '--window', '120:60', '--png', 'p', '--json', 'j'],
    ['ci', 'A', 'B', '--window', '1:2', '--start-frame', '1', '--png', 'p', '--json', 'j'],
    ['ci', 'A', 'B', '--png', 'p'],
    ['ci', 'A', 'B', '--png', 'p', '--json', 'j', '--fail-on-change'],
  ]) {
    const invalid = run(cli, ...args);
    assert.equal(invalid.status, 4, JSON.stringify(args));
    assert.equal(JSON.parse(invalid.stderr).code, 'USAGE_ERROR');
  }
});
