import assert from 'node:assert/strict';
import test from 'node:test';
import { clampOffset, rangeFor, seekSource } from '../src/media.js';

const video = duration => ({ kind: 'video', duration });
const demo = { kind: 'demo', duration: 8 };
const image = { kind: 'image', duration: Infinity };

test('time range intersects video clocks after offset', () => {
  assert.deepEqual(rangeFor([video(10), video(8)], 2), { start: 0, end: 6 });
  assert.deepEqual(rangeFor([video(10), video(8)], -3), { start: 3, end: 10 });
  assert.deepEqual(rangeFor([demo, video(6)], 1), { start: 0, end: 5 });
  assert.deepEqual(rangeFor([image, video(6)], 5), { start: 0, end: 6 });
  assert.deepEqual(rangeFor([image, image], 5), { start: 0, end: 0 });
});

test('offset clamps to an overlap of at least one frame', () => {
  const pair = [video(10), video(8)];
  assert.equal(clampOffset(pair, Infinity), 0);
  assert.equal(clampOffset([image, video(8)], 2), 0);
  assert.ok(rangeFor(pair, clampOffset(pair, 100)).end > 0);
  const negative = clampOffset(pair, -100);
  const range = rangeFor(pair, negative);
  assert.ok(range.end - range.start >= 1 / 30 - 1e-8);
});

test('static and demo sources do not seek', async () => {
  await seekSource(image, 4);
  await seekSource(demo, 4);
});
