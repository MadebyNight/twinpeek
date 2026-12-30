import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { measureVmaf } from '../agent/vmaf.mjs';

const filters = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' });
const ffmpegReady = !filters.error && filters.status === 0 && /\blibvmaf\b/.test(filters.stdout);

test('VMAF validates frame indices and absolute paths', async () => {
  await assert.rejects(measureVmaf('relative.mp4', 'other.mp4', { startFrameA: 0, startFrameB: 0, frames: 1 }), /absolute/);
  await assert.rejects(measureVmaf(path.resolve('a.mp4'), path.resolve('b.mp4'), { startFrameA: -1, startFrameB: 0, frames: 1 }), /startFrameA/);
  await assert.rejects(measureVmaf(path.resolve('a.mp4'), path.resolve('b.mp4'), { startFrameA: 0, startFrameB: 0, frames: 0 }), /frames/);
});

test('VMAF measures precisely paired frames and rejects incomplete ranges', { skip: !ffmpegReady && 'FFmpeg with libvmaf is unavailable' }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'twinpeek-vmaf-test-'));
  const reference = path.join(dir, 'reference.mkv');
  const distorted = path.join(dir, 'distorted.mp4');
  const small = path.join(dir, 'small.mp4');
  function encode(args) {
    const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', timeout: 60000 });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
  }
  try {
    encode(['-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10:duration=1', '-c:v', 'ffv1', reference]);
    encode(['-i', reference, '-c:v', 'libx264', '-crf', '40', '-pix_fmt', 'yuv420p', distorted]);
    encode(['-f', 'lavfi', '-i', 'testsrc2=size=96x54:rate=10:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', small]);

    const same = await measureVmaf(reference, reference, { startFrameA: 2, startFrameB: 2, frames: 5 });
    assert.equal(same.frames, 5);
    assert.ok(same.mean > 95 && same.min > 90);
    const loss = await measureVmaf(reference, distorted, { startFrameA: 1, startFrameB: 1, frames: 6 });
    assert.equal(loss.frames, 6);
    assert.ok(loss.mean < same.mean && loss.mean > 0);
    assert.ok(loss.min <= loss.mean);
    await assert.rejects(measureVmaf(reference, distorted, { startFrameA: 8, startFrameB: 8, frames: 5 }), /valid frames|expected 5/);
    await assert.rejects(measureVmaf(reference, small, { startFrameA: 0, startFrameB: 0, frames: 1 }), /same dimensions/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
