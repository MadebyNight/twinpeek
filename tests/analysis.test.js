import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze, estimateShift } from '../src/analysis.js';

test('one isolated flash on a static reference never produces an offset', () => {
  const a = Array.from({ length: 120 }, () => [0]);
  const b = a.map((_, i) => [Number(i === 37)]);
  for (const pair of [[a,b], [b,a]]) {
    assert.deepEqual(estimateShift(...pair, 4, true), { shift: null, confidence: 0 });
  }
});

function frameAt(t, still = false) {
  const width = 80;
  const height = 45;
  const data = new Uint8ClampedArray(width * height * 4);
  const position = still ? 22 : Math.floor(t * 16) % 70;
  const accent = still ? 15 : Math.floor(t * 11) % 35;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lit = x >= position && x < position + 10 && y >= accent && y < accent + 9;
      data[i] = lit ? 250 : 18;
      data[i + 1] = lit ? 180 : 30;
      data[i + 2] = lit ? 60 : 54;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

test('finds a one second offset and reports normalized differences', async () => {
  const fractions = [];
  const result = await analyze({
    duration: 8,
    sample: async t => [frameAt(t), frameAt(t - 1)],
    progress: value => fractions.push(value),
  });
  assert.equal(result.scores.length, 72);
  assert.ok(result.scores.every(score => score >= 0 && score <= 1));
  assert.ok(Math.abs(result.shift - 1) <= 8 / 72, String(result.shift));
  assert.ok(result.confidence > 0.2);
  assert.equal(fractions.at(-1), 1);
});

test('does not invent timing from identical stills', async () => {
  const result = await analyze({
    duration: 5,
    sample: async () => [frameAt(0, true), frameAt(0, true)],
  });
  assert.equal(result.shift, null);
  assert.equal(result.confidence, 0);
  assert.ok(result.scores.every(score => score === 0));
});

test('reports a negative B adjustment when B leads A', async () => {
  const result = await analyze({
    duration: 8,
    sample: async t => [frameAt(t), frameAt(t + 1)],
  });
  assert.ok(Math.abs(result.shift + 1) <= 8 / 72, String(result.shift));
  assert.ok(result.peak >= 0 && result.peak < 8);
});

test('rejects aborts and malformed frames', async () => {
  const controller = new AbortController();
  const pending = analyze({
    duration: 5,
    signal: controller.signal,
    sample: async () => { controller.abort(); return [frameAt(0), frameAt(0)]; },
  });
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(
    analyze({ duration: 2, sample: async () => [{ width: 1, height: 1, data: [] }, frameAt(0)] }),
    /80×45/,
  );
});
