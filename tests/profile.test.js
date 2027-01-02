import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { calibratedThreshold, profileEvidence, profileWindow, validateProfile } from '../agent/profile.mjs';
import { runCi } from '../agent/ci.mjs';

const raw = { name: 'checkout-ready', fps: 25, referenceFrame: 6, candidateFrame: 0,
  frames: 60, control: { path: 'normal.webm', frame: 0 }, thresholdMultiplier: 2 };

test('frame anchors map to a half-open A window and a whole-frame B offset', () => {
  const profile = validateProfile(raw);
  assert.deepEqual(profileWindow(profile, 0), { startFrame: 6, endFrame: 66, offset: -6 / 25 });
  assert.equal(calibratedThreshold(.0026, 2), .0052);
  assert.throws(() => calibratedThreshold(.8, 2), /reaches 1/);
  assert.deepEqual(profileEvidence(profile, .0026, .0052).candidateRange,
    { startFrame: 0, endFrame: 60 });
  for (const invalid of [{ ...raw, frames: 0 }, { ...raw, fps: 0 },
    { ...raw, candidateFrame: -1 }, { ...raw, control: { path: '', frame: 0 } },
    { ...raw, thresholdMultiplier: .5 }]) {
    assert.throws(() => validateProfile(invalid));
  }
});

test('CI calibrates from the normal recording before evaluating the candidate', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'twinpeek-profile-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const a = path.join(dir, 'reference.webm');
  const b = path.join(dir, 'candidate.webm');
  const control = path.join(dir, 'normal.webm');
  const profilePath = path.join(dir, 'event.json');
  const json = path.join(dir, 'result.json');
  const png = path.join(dir, 'diff.png');
  const summary = path.join(dir, 'summary.md');
  await Promise.all([a, b, control].map(file => writeFile(file, 'fixture')));
  await writeFile(profilePath, JSON.stringify(raw));
  const calls = [];
  const compare = async options => {
    calls.push(options);
    if (calls.length === 1) {
      return { peakScore: .0026, coverage: { strategy: 'exact', complete: true,
        framesCompared: 60, startFrameA: 6, startFrameB: 0, fps: 25 } };
    }
    return { changed: true, verdict: 'changed', peakScore: .1, threshold: options.threshold,
      profile: options.profile, findings: [{ startFrame: 34, endFrame: 38 }],
      coverage: { strategy: 'exact', scope: 'window', complete: true, fullInputs: false,
        framesCompared: 60, startFrameA: 6 } };
  };
  const { result, exitCode } = await runCi({ a, b, profile: profilePath, json, png, offset: 0 },
    { compare, summaryPath: summary });
  assert.equal(exitCode, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].b, control);
  assert.equal(calls[0].offset, -.24);
  assert.deepEqual([calls[0].startFrame, calls[0].endFrame], [6, 66]);
  assert.equal(calls[1].b, b);
  assert.equal(calls[1].threshold, .0052);
  assert.deepEqual(result.profile.candidateRange, { startFrame: 0, endFrame: 60 });
  assert.deepEqual(JSON.parse(await readFile(json, 'utf8')), result);
  assert.match(await readFile(summary, 'utf8'), /Normal peak × multiplier/);
  assert.match(await readFile(summary, 'utf8'), /B original frames/);
});
