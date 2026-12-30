import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';

const run = promisify(execFile);

function processError(program, error) {
  if (error.code === 'ENOENT') return new Error(`${program} is unavailable on PATH.`);
  const detail = String(error.stderr || error.message).trim();
  if (/No such filter: 'libvmaf'|Filter not found|No such filter.*libvmaf/i.test(detail)) {
    return new Error('This FFmpeg build does not include the libvmaf filter.');
  }
  return new Error(`${program} failed: ${detail.slice(-1600)}`);
}

async function execute(program, args, options = {}) {
  try {
    return await run(program, args, { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 180000, ...options });
  } catch (error) {
    throw processError(program, error);
  }
}

function positiveRate(text) {
  const match = /^(\d+)\/(\d+)$/.exec(text || '');
  if (!match || !Number(match[1]) || !Number(match[2])) return null;
  const top = Number(match[1]);
  const bottom = Number(match[2]);
  return Number.isSafeInteger(top) && Number.isSafeInteger(bottom) ? { top, bottom } : null;
}

async function videoInfo(file) {
  const { stdout } = await execute('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,r_frame_rate,avg_frame_rate',
    '-of', 'json', file
  ]);
  let stream;
  try { stream = JSON.parse(stdout).streams?.[0]; } catch { /* An invalid probe result is reported below. */ }
  const rate = positiveRate(stream?.avg_frame_rate);
  const nominal = positiveRate(stream?.r_frame_rate);
  if (!stream || !Number.isInteger(stream.width) || !Number.isInteger(stream.height) || !rate || !nominal ||
      rate.top * nominal.bottom !== nominal.top * rate.bottom) {
    throw new Error(`Expected a constant-frame-rate video with a decodable video stream: ${file}`);
  }
  return { width: stream.width, height: stream.height, rate };
}

/** Measure VMAF for corresponding frames of two equal-size, constant-rate videos. */
export async function measureVmaf(a, b, { startFrameA, startFrameB, frames } = {}) {
  if (!path.isAbsolute(a || '') || !path.isAbsolute(b || '')) {
    throw new TypeError('VMAF input paths must be absolute local file paths.');
  }
  for (const [name, value] of Object.entries({ startFrameA, startFrameB, frames })) {
    if (!Number.isSafeInteger(value) || value < (name === 'frames' ? 1 : 0)) {
      throw new TypeError(`${name} must be a ${name === 'frames' ? 'positive' : 'nonnegative'} integer.`);
    }
  }
  for (const file of [a, b]) {
    if (!(await stat(file)).isFile()) throw new TypeError(`Not a file: ${file}`);
  }
  const [reference, distorted] = await Promise.all([videoInfo(a), videoInfo(b)]);
  if (reference.width !== distorted.width || reference.height !== distorted.height ||
      reference.rate.top * distorted.rate.bottom !== distorted.rate.top * reference.rate.bottom) {
    throw new Error('VMAF inputs must have the same dimensions and constant frame rate.');
  }

  const temp = await mkdtemp(path.join(os.tmpdir(), 'twinpeek-vmaf-'));
  try {
    const { top, bottom } = reference.rate;
    const timebase = `${bottom}/${top}`;
    const graph = [
      `[0:v]trim=start_frame=${startFrameB}:end_frame=${startFrameB + frames},settb=expr=${timebase},setpts=N[distorted]`,
      `[1:v]trim=start_frame=${startFrameA}:end_frame=${startFrameA + frames},settb=expr=${timebase},setpts=N[reference]`,
      '[distorted][reference]libvmaf=log_fmt=json:log_path=vmaf.json'
    ].join(';');
    await execute('ffmpeg', [
      '-hide_banner', '-loglevel', 'warning', '-i', b, '-i', a,
      '-filter_complex', graph, '-an', '-sn', '-dn', '-fps_mode', 'passthrough',
      '-f', 'null', '-'
    ], { cwd: temp });
    let report;
    try { report = JSON.parse(await readFile(path.join(temp, 'vmaf.json'), 'utf8')); }
    catch (error) { throw new Error(`FFmpeg did not produce a valid libvmaf JSON report: ${error.message}`); }
    const values = report.frames?.map(frame => frame.metrics?.vmaf);
    if (!Array.isArray(values) || values.length !== frames || values.some(value => !Number.isFinite(value))) {
      throw new Error(`libvmaf measured ${values?.length ?? 0} valid frames, expected ${frames}.`);
    }
    const mean = report.pooled_metrics?.vmaf?.mean;
    const min = report.pooled_metrics?.vmaf?.min;
    if (!Number.isFinite(mean) || !Number.isFinite(min)) throw new Error('libvmaf returned invalid mean or minimum scores.');
    return { mean, min, frames: values.length };
  } finally {
    if (path.dirname(path.resolve(temp)) !== path.resolve(os.tmpdir()) ||
        !path.basename(temp).startsWith('twinpeek-vmaf-')) {
      throw new Error('Refusing to remove a VMAF directory outside the temporary folder.');
    }
    await rm(temp, { recursive: true, force: true });
  }
}
