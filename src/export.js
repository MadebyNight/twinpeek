import * as gifenc from 'gifenc';
import { initViewer } from './viewer.js';
const { GIFEncoder, quantize, applyPalette } = gifenc.GIFEncoder ? gifenc : gifenc.default;

function throwIfAborted(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Export cancelled', 'AbortError');
}

/** Render a short, browser-native looping GIF from composite canvases. */
export async function makeGif({ render, duration, signal, progress = () => {} }) {
  if (typeof render !== 'function' || !Number.isFinite(duration) || duration <= 0) {
    throw new TypeError('A render function and positive duration are required');
  }
  const frames = Math.min(120, Math.max(1, Math.ceil(duration * 12)));
  const fps = Math.min(12, frames / duration);
  const delay = Math.max(2, Math.round(100 / fps)) * 10;
  const encoder = GIFEncoder();
  let width;
  let height;
  for (let i = 0; i < frames; i++) {
    throwIfAborted(signal);
    const canvas = await render((i / frames) * duration);
    throwIfAborted(signal);
    if (!canvas?.getContext || !canvas.width || !canvas.height || canvas.width > 840) {
      throw new TypeError('render() must return a canvas no wider than 840 pixels');
    }
    if (i === 0) ({ width, height } = canvas);
    if (canvas.width !== width || canvas.height !== height) {
      throw new TypeError('Every GIF frame must have the same dimensions');
    }
    const rgba = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const indexed = applyPalette(rgba, palette, 'rgb565');
    encoder.writeFrame(indexed, width, height, { palette, delay, repeat: 0 });
    progress((i + 1) / frames);
    if ((i & 3) === 3) await new Promise(resolve => setTimeout(resolve, 0));
  }
  throwIfAborted(signal);
  encoder.finish();
  return new Blob([encoder.bytes()], { type: 'image/gif' });
}

function mediaType(file) {
  const name = file?.name ?? '';
  if (file?.type?.startsWith('video/') || /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(name)) return 'video';
  if (file?.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(name)) return 'image';
  throw new TypeError(`Unsupported media: ${name || 'unnamed file'}`);
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function base64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 32768) {
    out += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return btoa(out);
}

// Exact comparisons pass measured pixels. The editor and preview pass the
// paused video element after seeking. Never scale or use the comparison UI.
function snapshotUrl(frame) {
  const pixels = frame instanceof ImageData;
  const canvas = document.createElement('canvas');
  canvas.width = frame.videoWidth ?? frame.width;
  canvas.height = frame.videoHeight ?? frame.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || !canvas.width || !canvas.height) throw new Error('Cannot allocate the saved video frame');
  if (pixels) ctx.putImageData(frame, 0, 0);
  else ctx.drawImage(frame, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (url === 'data:,') throw new Error('Cannot save the video frame');
  return url;
}

/** Package the two supplied files inside one offline, interactive HTML report. */
export async function makeReport({ files, offset = 0, time = 0, mode = 'wipe', split = 0.5, blend = 0.5,
  labels, durations, snapshots, snapshotTime = time, evidence = null } = {}) {
  if (!Array.isArray(files) || files.length !== 2 || files.some(file => !file?.arrayBuffer)) {
    throw new TypeError('Two local image or video files are required');
  }
  if (!Number.isFinite(offset) || !Number.isFinite(time) || !Number.isFinite(split) || !Number.isFinite(blend)) {
    throw new TypeError('Invalid playback position');
  }
  const total = files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  if (total > 100 * 1024 * 1024) {
    throw new RangeError('Files exceed 100 MB. Export a shorter clip or share the originals instead.');
  }
  const items = await Promise.all(files.map(async (file, i) => {
    const kind = mediaType(file);
    const mime = file.type || (kind === 'video' ? (/\.ogv$/i.test(file.name) ? 'video/ogg' : 'video/mp4') : 'image/png');
    const frame = kind === 'video' && snapshots?.[i];
    return {
      kind, duration: durations?.[i],
      ...(frame ? { snapshot: snapshotUrl(frame), snapshotTime: snapshotTime + (i ? offset : 0) } : {}),
      url: `data:${mime};base64,${base64(new Uint8Array(await file.arrayBuffer()))}`,
      label: String(labels?.[i] ?? file.name ?? (i ? 'After' : 'Before')),
    };
  }));
  const state = safeJson({ items, offset, time: Math.max(0, time), evidence,
    mode: ['wipe', 'side', 'blend', 'diff'].includes(mode) ? mode : 'wipe',
    split: Math.min(1, Math.max(0, split)), blend: Math.min(1, Math.max(0, blend)) });
  const notice = typeof __TWINPEEK_NOTICE__ === 'string' ? __TWINPEEK_NOTICE__ : '';
  const replay = evidence?.coverage?.fps && typeof __TWINPEEK_REPLAY__ === 'string'
    ? __TWINPEEK_REPLAY__ : '';
  const html = `<!doctype html>
<!-- ${notice} -->
${replay ? '<!-- ' + __TWINPEEK_MEDIA_NOTICE__ + ' -->' : ''}
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TwinPeek comparison</title>
<style>
.review{margin:14px 0 20px;border:1px solid #344455;border-radius:12px;padding:16px;background:#101b27}
.review nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.review nav strong{margin-right:auto}
.review p{font-size:13px;margin:7px 0;line-height:1.6;overflow-wrap:anywhere}
.review button{color:#e1f1fd;background:#1c3042;border:1px solid #354f64;border-radius:7px;font:inherit;cursor:pointer;padding:7px 12px;font-size:13px}
.review button:hover{background:#264055}.review button:disabled{opacity:.6;cursor:default}
.review section{display:flex;flex-wrap:wrap;gap:6px;max-height:144px;overflow:auto}
.review section button{color:#ffccb7;background:#352521;border-color:#644637;font-variant-numeric:tabular-nums}
.review details{font-size:13px;color:#bbc8d6;margin-top:12px}.review summary{cursor:pointer}
body .review-heading{font-size:clamp(24px,4vw,40px);letter-spacing:-.035em}
@media(max-width:540px){body header,body main,body footer{padding:14px}body header h1{font-size:20px}body .controls{font-size:12px}}
.controls :disabled{opacity:.55;cursor:default}.controls button:disabled{cursor:default}
.stage.side{grid-template-rows:minmax(0,1fr)}.stage.side .layer{min-height:0}
.stage .layer img,.stage .layer video{display:block}
@media(max-width:540px){header,main,footer{padding:16px}header a{font-size:13px}.controls input{max-width:100%}}
:root{color-scheme:dark;font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#0b101b;color:#f2f4f8}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 48% -20%,#233248 0,#0b101b 62%)}header,main,footer{max-width:1160px;margin:auto;padding:24px}header{display:flex;align-items:center;justify-content:space-between;gap:20px}h1{font-size:25px;letter-spacing:-.06em;margin:0}.mark{display:inline-grid;place-items:center;background:#d8fa80;color:#17231d;border-radius:9px;width:34px;height:34px;margin-right:8px;font-size:22px;font-weight:900;vertical-align:middle}.eyebrow{color:#a8bbc6;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin:0 0 14px}h2{font-size:clamp(28px,5vw,52px);letter-spacing:-.055em;line-height:1.06;margin:0 0 12px}p{color:#aebac5}.status{border:1px solid #a67b35;background:#332716;color:#f4d99b;border-radius:8px;padding:10px 12px;margin:0 0 14px;line-height:1.45}.stage{position:relative;aspect-ratio:16/9;overflow:hidden;border-radius:14px;background:#111925;border:1px solid #445366;box-shadow:0 28px 80px #0008;touch-action:none}.layer,.half{position:absolute;inset:0}.layer img,.layer video,.half img,.half video{width:100%;height:100%;object-fit:contain;background:#060a10}.layer.b{clip-path:inset(0 0 0 50%)}.stage.side{display:grid;grid-template-columns:1fr 1fr}.stage.side .layer{position:relative;min-width:0}.stage.side .layer.b{clip-path:none}.stage.blend .layer.b{clip-path:none;opacity:.5}.stage.diff .layer.b{clip-path:none;mix-blend-mode:difference}.divider{position:absolute;left:50%;top:0;bottom:0;width:2px;background:#d8fa80;box-shadow:0 0 14px #d8fa80aa;pointer-events:none}.divider:after{content:'↔';position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:#d8fa80;color:#152019;border-radius:50%;width:40px;height:40px;display:grid;place-items:center;font-weight:700;box-shadow:0 2px 16px #0008}.stage.side .divider,.stage.blend .divider,.stage.diff .divider{display:none}.chip{position:absolute;top:16px;padding:7px 11px;border-radius:6px;background:#0b101bc9;color:white;font-size:11px;font-weight:700;max-width:42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chip.left{left:16px}.chip.right{right:16px}.controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px}.controls button,.controls select{border:1px solid #405061;background:#172334;color:#e9f2f8;border-radius:8px;padding:9px 14px;font:inherit;cursor:pointer}.controls button:hover,.controls select:hover{border-color:#d8fa80}.controls input{flex:1;min-width:150px;accent-color:#d8fa80}output{font-variant-numeric:tabular-nums;color:#afc4cc;font-size:13px}footer{padding-top:6px;font-size:12px;color:#8295a1}a{color:#d8fa80}
</style></head><body><header><h1><span class="mark">↔</span>TwinPeek</h1><a href="https://github.com/MadebyNight/twinpeek">View on GitHub ↗</a></header><main><div class="eyebrow">Offline comparison report</div><h2>See what changed.</h2><p id="instructions">Drag across the preview, scrub the timeline, or switch comparison modes. The original media is embedded in this file.</p><div class="status" id="status" role="status" hidden></div><div class="stage" id="stage"><div class="layer a" id="a"></div><div class="layer b" id="b"></div><div class="divider" id="divider"></div><div class="chip left" id="labelA"></div><div class="chip right" id="labelB"></div></div><div class="controls"><button id="play" aria-label="Play or pause">▶ Play</button><input id="seek" type="range" min="0" max="1" step="0.0001" value="0" aria-label="Playback position"><output id="clock">0:00</output><select id="mode" aria-label="Comparison mode"><option value="wipe">Wipe</option><option value="side">Side by side</option><option value="blend">Blend</option><option value="diff">Difference</option></select><label id="blendbox" hidden>Blend <input id="blend" type="range" min="0" max="100" value="50" aria-label="Blend strength"></label><output id="offset"></output></div></main><footer>Made with TwinPeek. Your media stays inside this file.</footer>
<script id="data" type="application/json">${state}</script><script>${replay}
(${initViewer.toString()})();</script></body></html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
