import assert from 'node:assert/strict';
import test from 'node:test';
import { findingCollector, unmatchedRanges } from '../src/evidence.js';
import { planOverlap } from '../src/exact.js';

test('unmatched ranges are zero-based and end-exclusive', () => {
  assert.deepEqual(unmatchedRanges(10, 2, 5), [
    { startFrame: 0, endFrame: 2 }, { startFrame: 7, endFrame: 10 },
  ]);
  assert.deepEqual(unmatchedRanges(10, 0, 10), []);
  const plan = planOverlap({ fps: 30, count: 10 }, { fps: 30, count: 10 }, 1 / 30);
  assert.equal(plan.startFrameA, 0);
  assert.equal(plan.startFrameB, 1);
  assert.equal(plan.framesCompared, 9);
});

test('finding collector groups contiguous frames and unions their bounds', () => {
  const events = findingCollector(0.1);
  events.add(5, 0.1, null);
  events.add(6, 0.2, { x: 4, y: 5, width: 2, height: 2 });
  events.add(7, 0.4, { x: 2, y: 7, width: 4, height: 3 });
  events.add(8, 0, null);
  events.add(9, 0.3, { x: 1, y: 1, width: 1, height: 1 });
  assert.deepEqual(events.finish(), [
    { startFrame: 6, endFrame: 8, peakFrame: 7, peakScore: 0.4,
      bounds: { x: 2, y: 5, width: 4, height: 5 } },
    { startFrame: 9, endFrame: 10, peakFrame: 9, peakScore: 0.3,
      bounds: { x: 1, y: 1, width: 1, height: 1 } },
  ]);
});
