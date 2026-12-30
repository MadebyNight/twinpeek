import test from 'node:test';
import assert from 'node:assert/strict';
import { measureFrame, summarizeQuality } from '../src/precision-metrics.js';

function frame(width, height, rgb = [0, 0, 0], alpha = 255) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data.set([...rgb, alpha], i);
  }
  return { width, height, data };
}

function pixel(target, x, y, rgba) {
  target.data.set(rgba, (y * target.width + x) * 4);
}

test('identical constant and patterned frames are perfect, even below 8×8', () => {
  for (const [width, height] of [[1, 1], [2, 3], [16, 9]]) {
    const a = frame(width, height, [71, 132, 19]);
    for (let i = 0; i < a.data.length; i += 4) {
      a.data[i] = (i / 4 * 17) % 256;
    }
    assert.deepEqual(measureFrame(a, a), {
      score: 0, squaredError: 0, ssim: 1, changedPixels: 0, bounds: null,
    });
  }
});

test('one white pixel is measured at native 1920×1080 resolution', () => {
  const a = frame(1920, 1080);
  const b = frame(1920, 1080);
  pixel(b, 100, 100, [255, 255, 255, 255]);
  const result = measureFrame(a, b);
  assert.equal(result.score, 1 / (1920 * 1080));
  assert.equal(result.squaredError, 3 * 255 ** 2);
  assert.equal(result.changedPixels, 1);
  assert.deepEqual(result.bounds, { x: 100, y: 100, width: 1, height: 1 });
  assert.ok(result.ssim < 1 && result.ssim > 0);
});

test('BT.709 luminance SSIM handles constant black/white and an edge block', () => {
  const c1 = (0.01 * 255) ** 2;
  const constantSsim = c1 / (255 ** 2 + c1);
  const black = frame(1, 1);
  const white = frame(1, 1, [255, 255, 255]);
  assert.ok(Math.abs(measureFrame(black, white).ssim - constantSsim) < 1e-15);
  const a = frame(9, 9);
  const b = frame(9, 9);
  pixel(b, 8, 8, [255, 255, 255, 255]);
  assert.ok(Math.abs(measureFrame(a, b).ssim - (3 + constantSsim) / 4) < 1e-15);
});

test('SSIM covariance detects inverted detail within a nonconstant block', () => {
  const a = frame(2, 2);
  const b = frame(2, 2);
  pixel(a, 0, 0, [255, 255, 255, 255]);
  pixel(a, 1, 1, [255, 255, 255, 255]);
  pixel(b, 1, 0, [255, 255, 255, 255]);
  pixel(b, 0, 1, [255, 255, 255, 255]);
  const variance = (255 / 2) ** 2;
  const c2 = (0.03 * 255) ** 2;
  const expected = (-2 * variance + c2) / (2 * variance + c2);
  assert.ok(Math.abs(measureFrame(a, b).ssim - expected) < 1e-14);
});

test('channel-level changes and inclusive bounds ignore alpha-only differences', () => {
  const a = frame(6, 7);
  const b = frame(6, 7);
  pixel(b, 1, 2, [1, 0, 0, 255]);
  pixel(b, 4, 5, [0, 2, 0, 255]);
  pixel(b, 0, 0, [0, 0, 0, 0]);
  assert.deepEqual(measureFrame(a, b).bounds, { x: 1, y: 2, width: 4, height: 4 });
  assert.equal(measureFrame(a, b).changedPixels, 2);
  assert.equal(measureFrame(a, b).squaredError, 5);
  assert.equal(measureFrame(a, b).score, 3 / (6 * 7 * 3 * 255));
  const alpha = frame(1, 1, [0, 0, 0], 0);
  assert.deepEqual(measureFrame(blackPixel(), alpha), {
    score: 0, squaredError: 0, ssim: 1, changedPixels: 0, bounds: null,
  });
});

function blackPixel() { return frame(1, 1); }

test('PSNR and SSIM summaries use all RGB samples and signal perfect matches', () => {
  assert.deepEqual(summarizeQuality(0, 2, 1, 2), {
    psnrDb: null, ssim: 1, perfect: true,
  });
  const result = summarizeQuality(255 ** 2, 1.5, 1, 2);
  assert.ok(Math.abs(result.psnrDb - 10 * Math.log10(6)) < 1e-12);
  assert.equal(result.ssim, .75);
  assert.equal(result.perfect, false);
});

test('rejects missing dimensions, mismatched data, and invalid totals', () => {
  assert.throws(() => measureFrame(frame(1, 1), frame(2, 1)), RangeError);
  assert.throws(() => measureFrame({ width: 2, height: 2, data: [] }, frame(2, 2)), RangeError);
  assert.throws(() => summarizeQuality(-1, 0, 1, 1), RangeError);
  assert.throws(() => summarizeQuality(0, 0, 1, 0), RangeError);
});
