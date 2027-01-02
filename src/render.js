import { drawDemo } from './demo.js';
import { drawGlitch } from './glitch.js';

const MIN_RATIO = 1 / 4;
const MAX_RATIO = 4;
const demoFrames = new Map();
let compositeBuffer;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function pair(sources) {
  const a = Array.isArray(sources) ? sources[0] : sources?.a ?? sources?.A;
  const b = Array.isArray(sources) ? sources[1] : sources?.b ?? sources?.B;
  if (!a || !b) throw new TypeError('Two sources are required');
  return [a, b];
}

function mediaSize(source) {
  const width = Number(source?.width);
  const height = Number(source?.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Source dimensions must be positive');
  }
  return { width, height };
}

/** Return the output size. Side mode reserves two equally sized viewports. */
export function dimensions(sources, mode, maxWidth = 1920, maxHeight = 1440) {
  const [a] = pair(sources);
  const natural = mediaSize(a);
  const ratio = clamp(natural.width / natural.height, MIN_RATIO, MAX_RATIO);
  const views = mode === 'side' ? 2 : 1;
  const widthLimit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth / views : natural.width;
  const heightLimit = Number.isFinite(maxHeight) && maxHeight > 0 ? maxHeight : natural.height;
  const viewWidth = Math.max(1, Math.floor(Math.min(natural.width, natural.height * ratio, widthLimit, heightLimit * ratio)));
  const viewHeight = Math.max(1, Math.floor(Math.min(natural.height, natural.width / ratio, heightLimit, widthLimit / ratio)));
  return { width: viewWidth * views, height: viewHeight };
}

function demoFrame(source, time) {
  const variant = source.variant === 'b' ? 'b' : 'a';
  let canvas = demoFrames.get(variant);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    demoFrames.set(variant, canvas);
  }
  const draw = source.glitch ? drawGlitch : drawDemo;
  draw(canvas.getContext('2d'), variant, time);
  return canvas;
}

function imageFor(source, time) {
  if (source.preview) return source.preview;
  if (source.kind === 'demo') return demoFrame(source, time);
  if ((source.kind === 'image' || source.kind === 'video') && source.element) return source.element;
  throw new TypeError(`Unsupported source kind: ${source?.kind}`);
}

function drawInto(ctx, source, time, box, zoom, panX, panY) {
  const { width, height } = mediaSize(source);
  const image = imageFor(source, time);
  const scale = Math.min(box.width / width, box.height / height) * zoom;
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  const drawX = box.x + (box.width - drawWidth) / 2 + panX * box.width;
  const drawY = box.y + (box.height - drawHeight) / 2 + panY * box.height;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(box.x, box.y, box.width, box.height);
  try {
    ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
  } catch (error) {
    // A browser can briefly report a decoded video frame as unavailable while
    // seeking. The caller will paint again when that seek completes.
    if (source.kind !== 'video') throw error;
  }
  ctx.restore();
}

/** Paint one source into the current canvas with black contain letterboxing. */
export function drawSource(canvas, source, time = 0) {
  if (!canvas?.getContext) throw new TypeError('A canvas is required');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawInto(ctx, source, time, { x: 0, y: 0, width: canvas.width, height: canvas.height }, 1, 0, 0);
}

function separator(ctx, x, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.fillRect(Math.round(x) - 1, 0, 2, height);
  ctx.restore();
}

function otherFrame(width, height, source, time, box, zoom, panX, panY) {
  if (!compositeBuffer) compositeBuffer = document.createElement('canvas');
  if (compositeBuffer.width !== width || compositeBuffer.height !== height) {
    compositeBuffer.width = width;
    compositeBuffer.height = height;
  }
  const context = compositeBuffer.getContext('2d');
  context.clearRect(0, 0, width, height);
  drawInto(context, source, time, box, zoom, panX, panY);
  return compositeBuffer;
}

/** Paint a synchronized comparison frame into the caller's canvas. */
export function render(canvas, sources, options = {}) {
  if (!canvas?.getContext) throw new TypeError('A canvas is required');
  const [a, b] = pair(sources);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  const { width, height } = canvas;
  const mode = options.mode ?? 'wipe';
  const time = Number.isFinite(options.time) ? options.time : 0;
  const offset = Number.isFinite(options.offset) ? options.offset : 0;
  const zoom = clamp(Number.isFinite(options.zoom) ? options.zoom : 1, 1, 16);
  const panX = clamp(Number.isFinite(options.panX) ? options.panX : 0, -(zoom - 1) / 2, (zoom - 1) / 2);
  const panY = clamp(Number.isFinite(options.panY) ? options.panY : 0, -(zoom - 1) / 2, (zoom - 1) / 2);
  const split = clamp(Number.isFinite(options.split) ? options.split : .5, 0, 1);
  const blend = clamp(Number.isFinite(options.blend) ? options.blend : .5, 0, 1);
  ctx.clearRect(0, 0, width, height);

  if (mode === 'side') {
    const half = width / 2;
    drawInto(ctx, a, time, { x: 0, y: 0, width: half, height }, zoom, panX, panY);
    drawInto(ctx, b, time + offset, { x: half, y: 0, width: half, height }, zoom, panX, panY);
    if (options.line) separator(ctx, half, height);
    return;
  }

  const box = { x: 0, y: 0, width, height };
  drawInto(ctx, a, time, box, zoom, panX, panY);

  if (mode === 'wipe') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(width * split, 0, width * (1 - split), height);
    ctx.clip();
    drawInto(ctx, b, time + offset, box, zoom, panX, panY);
    ctx.restore();
    if (options.line) separator(ctx, width * split, height);
    return;
  }

  if (mode === 'blend') {
    ctx.save();
    ctx.globalAlpha = blend;
    ctx.drawImage(otherFrame(width, height, b, time + offset, box, zoom, panX, panY), 0, 0);
    ctx.restore();
    return;
  }

  if (mode === 'diff') {
    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.drawImage(otherFrame(width, height, b, time + offset, box, zoom, panX, panY), 0, 0);
    ctx.restore();
    return;
  }

  throw new RangeError(`Unsupported comparison mode: ${mode}`);
}
