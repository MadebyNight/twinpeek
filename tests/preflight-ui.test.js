import test from 'node:test';
import assert from 'node:assert/strict';
import { overlapFrames, frameBoundary, validWindow } from '../src/preflight-ui.js';

test('range uses absolute A frames, including whole-frame B offset', () => {
  const sources = [
    { kind: 'video', fps: 30, frames: 120 },
    { kind: 'video', fps: 30, frames: 100 },
  ];
  assert.deepEqual(overlapFrames(sources, 1 / 30), { start: 0, end: 99, fps: 30 });
  assert.deepEqual(overlapFrames(sources, -2 / 30), { start: 2, end: 102, fps: 30 });
  assert.equal(validWindow(2, 102, overlapFrames(sources, -2 / 30)), true);
  assert.equal(validWindow(1, 102, overlapFrames(sources, -2 / 30)), false);
  assert.equal(validWindow(2, 103, overlapFrames(sources, -2 / 30)), false);
  assert.equal(overlapFrames(sources, 1 / 60), null);
});

test('time values map to exact frame boundaries and reject empty fields', () => {
  assert.equal(frameBoundary('1.2', 'seconds', 30), 36);
  assert.equal(frameBoundary('36', 'frames', 30), 36);
  assert.equal(Number.isNaN(frameBoundary('', 'frames', 30)), true);
  assert.equal(validWindow(36, 36, {start:0,end:100}), false);
});
