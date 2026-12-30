// Full-resolution metrics for two already-composited, equally sized RGBA frames.
// RGB channels are measured in their supplied 0..255 encoding. Alpha is ignored:
// callers should composite transparent sources over the desired background first.

const BLOCK = 8;
const LUMA_R = 0.2126;
const LUMA_G = 0.7152;
const LUMA_B = 0.0722;
const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;

function checkFrames(a, b) {
  if (!a || !b || !Number.isSafeInteger(a.width) || !Number.isSafeInteger(a.height) ||
      a.width <= 0 || a.height <= 0 || a.width !== b.width || a.height !== b.height) {
    throw new RangeError('Frames must have the same positive integer dimensions');
  }
  const expected = a.width * a.height * 4;
  if (!Number.isSafeInteger(expected) || !a.data || !b.data ||
      a.data.length !== expected || b.data.length !== expected) {
    throw new RangeError('Frame data must contain width × height × 4 RGBA values');
  }
}

/**
 * Measure two RGBA frames. `score` is mean absolute RGB channel error / 255.
 * `squaredError` is the sum of squared raw RGB channel differences.
 *
 * SSIM uses BT.709 luminance Y = .2126 R + .7152 G + .0722 B. Each 8×8
 * non-overlapping block, including partial right/bottom edge blocks, yields
 * ((2 μa μb + C1)(2 σab + C2)) /
 * ((μa² + μb² + C1)(σa² + σb² + C2)).
 * Population variance and covariance divide by the number of pixels in that
 * block. C1 = (0.01 × 255)² and C2 = (0.03 × 255)². The frame's SSIM is the
 * unweighted mean across blocks. Running moments avoid cancellation errors in
 * nearly constant patches.
 */
export function measureFrame(a, b) {
  checkFrames(a, b);
  const { width, height } = a;
  const aa = a.data;
  const bb = b.data;
  let absoluteError = 0;
  let squaredError = 0;
  let changedPixels = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let ssimSum = 0;
  let blocks = 0;

  for (let top = 0; top < height; top += BLOCK) {
    for (let left = 0; left < width; left += BLOCK) {
      const bottom = Math.min(top + BLOCK, height);
      const right = Math.min(left + BLOCK, width);
      let count = 0;
      let meanA = 0;
      let meanB = 0;
      let varianceA = 0;
      let varianceB = 0;
      let covariance = 0;

      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const index = (y * width + x) * 4;
          const dr = aa[index] - bb[index];
          const dg = aa[index + 1] - bb[index + 1];
          const db = aa[index + 2] - bb[index + 2];
          const ar = Math.abs(dr);
          const ag = Math.abs(dg);
          const ab = Math.abs(db);
          absoluteError += ar + ag + ab;
          squaredError += dr * dr + dg * dg + db * db;
          if (ar || ag || ab) {
            changedPixels++;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }

          const ya = LUMA_R * aa[index] + LUMA_G * aa[index + 1] + LUMA_B * aa[index + 2];
          const yb = LUMA_R * bb[index] + LUMA_G * bb[index + 1] + LUMA_B * bb[index + 2];
          count++;
          const deltaA = ya - meanA;
          const deltaB = yb - meanB;
          meanA += deltaA / count;
          meanB += deltaB / count;
          varianceA += deltaA * (ya - meanA);
          varianceB += deltaB * (yb - meanB);
          covariance += deltaA * (yb - meanB);
        }
      }

      const va = varianceA / count;
      const vb = varianceB / count;
      const co = covariance / count;
      const numerator = (2 * meanA * meanB + C1) * (2 * co + C2);
      const denominator = (meanA * meanA + meanB * meanB + C1) * (va + vb + C2);
      ssimSum += Math.max(-1, Math.min(1, numerator / denominator));
      blocks++;
    }
  }

  return {
    score: absoluteError / (width * height * 3 * 255),
    squaredError,
    ssim: ssimSum / blocks,
    changedPixels,
    bounds: changedPixels
      ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
      : null,
  };
}

/** Aggregate raw RGB squared error and per-frame SSIM values across frames. */
export function summarizeQuality(squaredError, ssimSum, pixelsPerFrame, frames) {
  if (!Number.isFinite(squaredError) || squaredError < 0 ||
      !Number.isFinite(ssimSum) ||
      !Number.isSafeInteger(pixelsPerFrame) || pixelsPerFrame <= 0 ||
      !Number.isSafeInteger(frames) || frames <= 0) {
    throw new RangeError('Quality totals require nonnegative error and positive pixel/frame counts');
  }
  const perfect = squaredError === 0;
  const meanSquaredError = squaredError / (pixelsPerFrame * frames * 3);
  return {
    psnrDb: perfect ? null : 10 * Math.log10((255 * 255) / meanSquaredError),
    ssim: ssimSum / frames,
    perfect,
  };
}
