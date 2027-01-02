import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runCi } from '../agent/ci.mjs';

test('CI writes JSON, appends a summary, and distinguishes full, window, and overlap scopes', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'twinpeek-ci-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const a = path.join(dir, 'a.webm');
  const b = path.join(dir, 'b.webm');
  const stepSummary = path.join(dir, 'summary.md');
  await Promise.all([writeFile(a, ''), writeFile(b, '')]);
  let count = 0;
  const compare = async options => {
    assert.equal(options.exact, true);
    count++;
    const scope = ['full', 'window', 'overlap'][count - 1];
    return {
      changed: count > 1, verdict: count === 1 ? 'same' : count === 2 ? 'changed' : 'incomplete',
      peakScore: count === 1 ? 0 : .1, threshold: .01,
      findings: count === 1 ? [] : [{ startFrame: 2, endFrame: 3, peakFrame: 2, peakScore: .1, bounds: null }],
      coverage: { strategy: 'exact', scope, complete: true, fullInputs: scope === 'full',
        startFrameA: 0, framesCompared: 4 },
      artifacts: { png: options.png }
    };
  };
  const statuses = [];
  for (const label of ['full', 'window', 'overlap']) {
    const png = path.join(dir, `${label}.png`);
    const json = path.join(dir, `${label}.json`);
    const { result, exitCode } = await runCi({ a, b, png, json, threshold: .01 },
      { compare, summaryPath: stepSummary });
    statuses.push(exitCode);
    assert.deepEqual(JSON.parse(await readFile(json, 'utf8')), result);
    assert.equal(result.artifacts.json, json);
  }
  assert.deepEqual(statuses, [0, 1, 3]);
  const markdown = await readFile(stepSummary, 'utf8');
  assert.match(markdown, /TwinPeek CI: changed/);
  assert.match(markdown, /Scope \/ full inputs/);
  await assert.rejects(() => runCi({ a, b, png: path.join(dir, 'new.png'), json: path.join(dir, 'full.json') },
    { compare }), { code: 'OUTPUT_ERROR' });
  assert.equal(count, 3, 'Existing JSON is rejected before comparison');
  await assert.rejects(() => runCi({ a, b, png: path.join(dir, 'decode.png'),
    json: path.join(dir, 'decode.json') },
  { compare: async () => { throw new Error('Incomplete video decode'); } }),
  { code: 'INCOMPLETE_ERROR' });
});
