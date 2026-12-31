import {
  createElement, ArrowDownUp, Blend, ChartNoAxesColumn, ChevronDown, ChevronsLeftRight,
  Clapperboard, Columns2, Contrast, Download, FileCode2, Files, FolderOpen, ImageDown,
  Keyboard, Languages, Maximize, Minus, Pause, Play, Plus, Repeat2, Replace, RotateCcw,
  ScanLine, ShieldCheck, SquareSplitHorizontal, StepBack, StepForward, Sunset, X
} from 'lucide';
import { clampOffset, openSource, rangeFor, seekSource } from './media.js';
import { dimensions, drawSource, render } from './render.js';
import { makeGif, makeReport } from './export.js';
import { analyze } from './analysis.js';
import { compare } from './compare.js';

window.TwinPeek = Object.freeze({ compare });

const icons = { ArrowDownUp, Blend, ChartNoAxesColumn, ChevronDown, ChevronsLeftRight,
  Clapperboard, Columns2, Contrast, Download, FileCode2, Files, FolderOpen, ImageDown,
  Keyboard, Languages, Maximize, Minus, Pause, Play, Plus, Repeat2, Replace, RotateCcw,
  ScanLine, ShieldCheck, SquareSplitHorizontal, StepBack, StepForward, Sunset, X };
const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const icon = node => createElement(node, { class: 'lucide', 'aria-hidden': 'true' });
const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
const bound = (n, low, high) => Math.min(high, Math.max(low, n));
const text = (en, zh) => chinese ? zh : en;
const pad = n => String(n).padStart(2, '0');
function clock(t) {
  const n = Math.round(t * 100);
  return pad(Math.floor(n / 6000)) + ':' + pad(Math.floor(n / 100) % 60) + '.' + pad(n % 100);
}
let chinese = navigator.language.startsWith('zh');
try { chinese = (localStorage.getItem('twinpeek-lang') || navigator.language).startsWith('zh'); } catch {}
let sources, analysis, timer, target, busy, dragging;
let precisionResult = null, precisionError = null, precisionStatus = '', precisionProgress = 0;
let precisionLocated = false, precisionLocateTime = 0;
let playing = false, epoch = 0, loop = true, generation = 0;
let range = {start:0, end:8};
const state = { mode:'wipe', split:.47, blend:.5, time:0, offset:0, zoom:1, panX:0, panY:0 };
const view = $('view'), screen = $('screen'), stage = $('stage');
const step = () => 1 / parseFloat($('fps').value);
const rate = () => parseFloat($('speed').value);
const videos = () => sources.filter(s => s.kind === 'video');
const demo = (glitch = false) => ['a','b'].map((variant, index) => ({
  kind:'demo', variant, glitch, width:1280, height:720, duration:8,
  name:glitch ? (index ? 'After' : 'Before') : (index ? 'Moonrise' : 'Sunset')
}));
const span = () => range.end - range.start;
const localPair = () => sources.every(s => s.file);
const durationText = seconds => seconds.toFixed(2) + ' s';
const signed = n => (n < 0 ? '' : '+') + n.toFixed(3) + ' s';
const modes = all('[data-mode]');
all('[data-i]').forEach(n => n.replaceWith(icon(icons[n.dataset.i])));
all('[data-zh]').forEach(n => n.dataset.en = n.textContent);

function toast(message) {
  $('toast').hidden = false;
  $('toast').textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => $('toast').hidden = true, 4200);
}
function warn(error) {
  if (error.name !== 'AbortError') toast(error.message || String(error));
}
function translate() {
  document.documentElement.lang = chinese ? 'zh-CN' : 'en';
  all('[data-zh]').forEach(n => n.textContent = text(n.dataset.en, n.dataset.zh));
  $('locale').querySelector('span').textContent = text('中文', 'EN');
  const shortcuts = [
    ['Space', 'Play / pause', '播放或暂停'], ['← / →', 'Step one frame interval', '按设定帧率步进'],
    ['Shift + ← / →', 'Seek one second', '前后跳转一秒'], ['1 – 4', 'Switch view', '切换对比模式'],
    ['[ / ]', 'Nudge B', '微调 B 时间'], ['+ / − / 0', 'Zoom in, out or reset', '放大、缩小或复位'],
    ['Drag', 'Pan when zoomed in', '放大后拖动画面'], ['F', 'Fullscreen', '全屏'],
    ['S', 'Swap A and B', '交换 A 和 B'], ['?', 'Show shortcuts', '查看快捷键']
  ];
  $('help').replaceChildren(...shortcuts.map(([key, en, zh]) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.append(text(en,zh), Object.assign(document.createElement('kbd'), {textContent:key}));
    return row;
  }));
  const titles = { full:'全屏', out:'缩小', in:'放大', fit:'复位缩放', prev:'后退一帧', next:'前进一帧',
    earlier:'B 后退一帧', later:'B 前进一帧', offset:'B 时间偏移（秒）', loop:'循环', speed:'播放速度',
    fps:'步进帧率', reset:'重置偏移', close:'关闭', divider:'显示 A 的比例', locale:'切换语言' };
  for (const [id,zh] of Object.entries(titles)) {
    const node = $(id);
    node.dataset.label ||= node.getAttribute('aria-label');
    node.title = text(node.dataset.label, zh);
    node.setAttribute('aria-label', node.title);
  }
  updateCards();
  controls();
  renderPrecision();
}
function updateCards() {
  $('files').replaceChildren(...sources.map((source, index) => {
    const card = document.createElement('button');
    card.className = 'file';
    card.dataset.index = index;
    const letter = index ? 'B' : 'A';
    card.title = text('Replace ', '替换 ') + letter + ' · ' + source.name;
    const picture = document.createElement('div');
    picture.className = 'thumb';
    const thumb = canvas(160, 100);
    drawSource(thumb, source, state.time + (index ? state.offset : 0));
    picture.append(thumb, Object.assign(document.createElement('b'), {textContent:letter}));
    const label = document.createElement('span');
    const translations = {Sunset:'落日', Moonrise:'月升', Before:'改动前', After:'改动后'};
    const name = source.kind === 'demo' ? text(source.name, translations[source.name]) + ' · ' + text('Demo', '示例') : source.name;
    label.append(Object.assign(document.createElement('strong'), {textContent:name}),
      Object.assign(document.createElement('small'), {textContent:source.width + ' × ' + source.height +
        (Number.isFinite(source.duration) ? ' · ' + source.duration.toFixed(1) + 's' : '')}));
    card.append(picture, label, icon(Replace));
    card.onclick = () => choose(index);
    return card;
  }));
}

function layout() {
  const fit = Math.min(stage.clientWidth / view.width, stage.clientHeight / view.height);
  screen.style.width = Math.round(view.width * fit) + 'px';
  screen.style.height = Math.round(view.height * fit) + 'px';
}
function paint() {
  render(view, sources, state);
  renderBounds();
}
function reveal(value) {
  state.split = bound(value, 0, 1);
  $('divider').style.left = (state.split * 100) + '%';
  $('divider').setAttribute('aria-valuenow', Math.round(state.split * 100));
  paint();
}
function setMode(mode) {
  state.mode = mode;
  modes.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  $('divider').hidden = mode !== 'wipe';
  $('mixbox').hidden = mode !== 'blend';
  all('.tag').forEach(tag => tag.hidden = mode === 'diff' || mode === 'blend');
  Object.assign(view, dimensions(sources, mode));
  layout();
  reveal(state.split);
}
function pan(x,y) {
  const edge = (state.zoom - 1) / 2;
  state.panX = bound(x, -edge, edge);
  state.panY = bound(y, -edge, edge);
  paint();
}
function zoom(n) {
  state.zoom = bound(n,1,8);
  $('fit').textContent = (state.zoom * 100).toFixed() + '%';
  $('in').disabled = state.zoom >= 8;
  $('out').disabled = state.zoom <= 1;
  view.dataset.pan = state.zoom > 1;
  pan(state.panX, state.panY);
}
new ResizeObserver(layout).observe(stage);
$('in').onclick = () => zoom(state.zoom * 2);
$('out').onclick = () => zoom(state.zoom / 2);
$('fit').onclick = () => zoom(1);
$('mix').oninput = e => { state.blend = e.target.value / 100; paint(); };
modes.forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('full').onclick = async () => {
  if (!stage.requestFullscreen) {
    stage.classList.toggle('expanded');
    return;
  }
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await stage.requestFullscreen(); }
  catch (e) { warn(e); }
};
screen.onpointerdown = e => {
  if (e.button || e.target.closest('#mixbox')) return;
  const wipe = state.mode === 'wipe' && (state.zoom === 1 || e.target.closest('#divider'));
  if (!wipe && state.zoom === 1) return;
  screen.setPointerCapture(e.pointerId);
  dragging = {wipe, x:e.clientX, y:e.clientY, panX:state.panX, panY:state.panY};
  screen.onpointermove(e);
};
screen.onpointermove = e => {
  if (!dragging || !screen.hasPointerCapture(e.pointerId)) return;
  const rect = screen.getBoundingClientRect();
  if (dragging.wipe) reveal((e.clientX - rect.left) / rect.width);
  else pan(dragging.panX + (e.clientX - dragging.x) / rect.width * (state.mode === 'side' ? 2 : 1),
           dragging.panY + (e.clientY - dragging.y) / rect.height);
};
screen.onlostpointercapture = () => dragging = null;
$('divider').onkeydown = e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault(); e.stopPropagation();
    reveal(state.split + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? .1 : .01));
  }
};

function playIcon() {
  $('play').replaceChildren(icon(playing ? Pause : Play));
  $('play').title = playing ? text('Pause', '暂停') : text('Play', '播放');
  $('play').setAttribute('aria-label', $('play').title);
}
function updateTime() {
  $('now').textContent = clock(state.time);
  $('seek').value = state.time;
  $('seek').style.setProperty('--p', (span() ? (state.time - range.start) / span() * 100 : 0) + '%');
  if (analysis) chart();
  renderBounds();
}
function renderQuickScan(exactReady) {
  const note = $('quick-note');
  $('hint').hidden = !!analysis;
  $('summary').hidden = !analysis;
  if (!analysis) {
    note.textContent = text('Samples 60–100 points at 80 × 45 resolution.', '以 80 × 45 分辨率抽查 60–100 个时间点。');
    return;
  }
  const count = analysis.scores.length;
  // A flat zero scan also has a maximum at index 0, but no change to visit.
  const hits = analysis.scores.filter(score => score > 0).length;
  $('peak').hidden = hits === 0;
  $('align').hidden = !analysis.shift;
  if (hits) {
    note.textContent = text(`${hits} of ${count} samples differed at 80 × 45.`,
      `以 80 × 45 分辨率抽查 ${count} 个时间点，${hits} 个有差异。`);
    $('peak').textContent = text('Go to peak · ', '跳至峰值 · ') + clock(range.start + analysis.peak) + ' ↗';
  } else {
    let detail = text('Sampling can miss brief changes.', '抽样可能漏掉短暂变化。');
    if (precisionResult?.firstChangedFrame != null) {
      const frame = '#' + precisionResult.firstChangedFrame;
      detail = text(`Exact comparison found the first change at frame ${frame}.`,
        `逐帧比较在 ${frame} 发现了首个差异。`);
    } else if (exactReady && !precisionResult && !precisionError) {
      detail = text('Choose “Compare every frame” to check for brief changes.', '要检查短暂变化，请选「比较每一帧」。');
    }
    note.textContent = text(`No difference in ${count} samples at 80 × 45. `,
      `以 80 × 45 分辨率抽查 ${count} 个时间点，未发现差异。`) + detail;
  }
  if (analysis.shift) $('align').textContent = text('Adjust B by ', '将 B 调整 ') + signed(analysis.shift);
}
function controls() {
  // The standalone editor does not ship with the separate WebM sample page.
  $('examples').hidden = location.protocol === 'file:' || !sources.every(source => source.kind === 'demo');
  range = rangeFor(sources, state.offset);
  state.time = bound(state.time, range.start, range.end);
  $('end').textContent = clock(range.end);
  $('seek').min = range.start; $('seek').max = range.end;
  for (const id of ['play','seek','next','prev','speed','fps','loop','gif']) $(id).disabled = !span();
  $('sync').hidden = sources.some(s => s.kind === 'image');
  $('offset').value = String(Number(state.offset.toFixed(7)));
  $('offsetinfo').textContent = text('Seconds · ±1 step at ', '单位为秒，步长按 ') + $('fps').value;
  $('analysis').hidden = false;
  $('quick').hidden = !span();
  const oversized = localPair() && sources[0].file.size + sources[1].file.size > 100 * 1024 * 1024;
  $('report').disabled = !localPair() || oversized;
  $('report').querySelector('small').textContent = !localPair() ? text('Open two files to enable', '请先打开两份本地文件')
    : oversized ? text('100 MiB combined limit','两份文件合计上限 100 MiB')
    : text('Includes both original files and names','包含两份原文件和文件名');
  $('gif').querySelector('small').textContent = span() ? text('Up to 6 seconds from playhead','从当前位置开始，最长 6 秒') : text('Open a video to enable','请先打开视频');
  const exactReady = localPair() && sources[0].kind === sources[1].kind &&
    sources[0].width === sources[1].width && sources[0].height === sources[1].height;
  renderQuickScan(exactReady);
  $('exact').disabled = !exactReady || !!busy;
  $('precision-note').textContent = !localPair()
    ? text('Open two local files to compare every pixel or frame.', '打开两份本地文件，即可逐像素或逐帧比较。')
    : !exactReady
      ? text('Use two images or two videos with matching dimensions.', '请选择两张或两段同尺寸的图片或视频。')
      : sources[0].kind === 'video'
        ? text('Every frame at source resolution. Videos need matching constant frame rates and a whole-frame offset. Longer clips may take time.',
          '按原始分辨率逐帧比较。视频须采用相同的固定帧率，偏移须为整帧。长视频可能较慢。')
        : text('Compare every pixel at the original image resolution.', '以图片原始分辨率比较每一个像素。');
  playIcon();
  updateTime();
}
function resetPrecision() {
  precisionResult = null;
  precisionError = null;
  precisionStatus = '';
  precisionProgress = 0;
  precisionLocated = false;
  precisionLocateTime = 0;
  renderPrecision();
}
function renderBounds() {
  const box = precisionResult?.peakBounds;
  const overlay = $('diffbounds');
  const visible = precisionLocated && box && state.mode === 'diff' &&
    Math.abs(state.time - precisionLocateTime) < .002;
  overlay.hidden = !visible;
  if (!visible) return;
  const source = sources[0];
  const scale = Math.min(view.width / source.width, view.height / source.height) * state.zoom;
  const x = (view.width - source.width * scale) / 2 + state.panX * view.width + box.x * scale;
  const y = (view.height - source.height * scale) / 2 + state.panY * view.height + box.y * scale;
  overlay.style.left = x / view.width * 100 + '%';
  overlay.style.top = y / view.height * 100 + '%';
  overlay.style.width = Math.max(2, box.width * scale / view.width * 100) + '%';
  overlay.style.height = Math.max(2, box.height * scale / view.height * 100) + '%';
}
function renderPrecision() {
  const result = precisionResult;
  $('precision-result').hidden = !result;
  $('precision-error').hidden = !precisionError;
  $('precision-error').textContent = precisionError
    ? text('Exact comparison failed. ', '精确比较失败。') + precisionError : '';
  $('precision-progress').hidden = precisionStatus !== 'working';
  $('precision-progress').value = precisionProgress;
  $('precision-status').hidden = !precisionStatus;
  $('precision-status').textContent = precisionStatus === 'working'
    ? text('Comparing every frame · ', '正在逐帧比较 · ') + Math.round(precisionProgress * 100) + '%'
    : precisionStatus === 'cancelled' ? text('Comparison cancelled.', '已取消比较。')
    : precisionStatus === 'complete' ? text('Comparison complete.', '比较已完成。')
    : '';
  if (!result) { renderBounds(); return; }
  const coverage = result.coverage || {};
  const quality = result.quality || {};
  const numeric = (value, digits = 3) => Number.isFinite(value) ? value.toFixed(digits) : '—';
  const psnr = quality.perfect ? '∞ dB' : Number.isFinite(quality.psnrDb)
    ? quality.psnrDb.toFixed(2) + ' dB' : '—';
  const verdict = $('precision-verdict');
  verdict.classList.toggle('changed', !!result.changed);
  verdict.textContent = result.changed
    ? text('Difference found', '发现画面差异')
    : text('No difference found', '未发现画面差异');
  const entries = [
    [text('Frames compared', '已比较帧数'), String(coverage.framesCompared ?? result.samples ?? '—')],
    [text('Changed frames', '差异帧数'), String(result.changedFrames ?? '—')],
    ['SSIM', numeric(quality.ssim, 4)],
    ['PSNR', psnr]
  ];
  $('precision-metrics').replaceChildren(...entries.map(([name, value]) => {
    const tile = document.createElement('div');
    tile.append(Object.assign(document.createElement('small'), {textContent:name}),
      Object.assign(document.createElement('strong'), {textContent:value}));
    return tile;
  }));
  const first = result.firstChangedTime == null ? text('No changed frame', '没有差异帧')
    : text('First change', '首个差异') + ' ' + clock(result.firstChangedTime) +
      (result.firstChangedFrame == null ? '' : ' · #' + result.firstChangedFrame);
  const peak = result.changed ? text(' · Peak ', ' · 峰值 ') + clock(result.peakTime) +
    (result.peakFrame == null ? '' : ' · #' + result.peakFrame) : '';
  const completion = coverage.complete === false
    ? text(' · Incomplete', ' · 未完成') : '';
  const overlap = coverage.fullInputs === false && Number.isInteger(coverage.framesCompared)
    ? text(' · Overlap ', ' · 重叠范围 ') +
      `A #${coverage.startFrameA}–#${coverage.startFrameA + coverage.framesCompared - 1} / ${coverage.totalFramesA} · ` +
      `B #${coverage.startFrameB}–#${coverage.startFrameB + coverage.framesCompared - 1} / ${coverage.totalFramesB}` +
      ` (${clock(result.start)}–${clock(result.end)})`
    : '';
  const bounds = result.peakBounds
    ? text(' · changed region ', ' · 差异区域 ') +
      `x=${result.peakBounds.x}, y=${result.peakBounds.y} · ${result.peakBounds.width} × ${result.peakBounds.height}`
    : '';
  $('precision-detail').textContent = first + peak + completion + overlap + bounds;
  $('precision-first').hidden = result.firstChangedTime == null;
  $('precision-first').textContent = text('Go to first change · ', '定位首个差异 · ') +
    (result.firstChangedTime == null ? '' : clock(result.firstChangedTime));
  $('precision-peak').hidden = !result.changed;
  $('precision-peak').textContent = text('Locate peak difference · ', '定位峰值差异 · ') + clock(result.peakTime);
  $('precision-align').hidden = result.suggestedOffset == null;
  $('precision-align').textContent = result.suggestedOffset == null ? ''
    : text('Set B offset to ', '将 B 偏移设为 ') + preciseSigned(result.suggestedOffset);
  renderBounds();
}
function pause() {
  playing = false;
  generation++;
  videos().forEach(s => s.element.pause());
  playIcon();
}
async function seekPair(t) {
  await Promise.all(sources.map((source,i) => seekSource(source, Math.max(0, t + (i ? state.offset : 0)))));
}
async function jump(t) {
  pause();
  state.time = bound(t, range.start, range.end);
  updateTime();
  try { await seekPair(state.time); paint(); } catch (e) { warn(e); }
}
async function play() {
  if (!span() || busy) return;
  const ticket = ++generation;
  if (state.time >= range.end - .001) state.time = range.start;
  playing = true;
  playIcon();
  try {
    await seekPair(state.time);
    if (!playing || ticket !== generation) return;
    await Promise.all(videos().map(s => {
      s.element.playbackRate = rate();
      return s.element.play();
    }));
    if (!playing || ticket !== generation) return;
    epoch = performance.now() - (state.time - range.start) / rate() * 1000;
    const tick = now => {
      if (!playing || ticket !== generation) return;
      const active = videos();
      const t = active.length ? active[0].element.currentTime : range.start + (now - epoch) / 1000 * rate();
      if (t >= range.end - .0005 || active.some(s => s.element.ended)) {
        pause();
        if (loop) { state.time = range.start; play(); } else jump(range.end);
        return;
      }
      state.time = bound(t, range.start, range.end);
      if (active.length === 2) {
        const b = active[1].element;
        if (!b.seeking && Math.abs(b.currentTime - (state.time + state.offset)) > .08)
          b.currentTime = state.time + state.offset;
      }
      paint(); updateTime();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } catch (e) { if (generation === ticket) { pause(); warn(e); } }
}
function changeOffset(value) {
  pause();
  state.offset = clampOffset(sources, value);
  analysis = null;
  resetPrecision();
  controls();
  jump(state.time);
}
$('seek').oninput = e => jump(+e.target.value);
$('play').onclick = () => playing ? pause() : play();
$('loop').onclick = () => $('loop').setAttribute('aria-pressed', loop = !loop);
$('prev').onclick = () => jump(state.time - step());
$('next').onclick = () => jump(state.time + step());
$('speed').onchange = () => { if (playing) { pause(); play(); } };
$('fps').onchange = controls;
$('offset').onchange = e => changeOffset(+e.target.value);
$('earlier').onclick = () => changeOffset(state.offset - step());
$('later').onclick = () => changeOffset(state.offset + step());
$('reset').onclick = () => changeOffset(0);
$('swap').onclick = () => {
  pause();
  sources.reverse();
  state.time += state.offset;
  state.offset *= -1;
  analysis = null;
  resetPrecision();
  updateCards(); controls(); setMode(state.mode); jump(state.time);
};

function install(pair) {
  if (sources) {
    pause();
    sources.filter(s => !pair.includes(s)).forEach(s => s.dispose?.());
  }
  sources = pair;
  state.time = state.offset = 0;
  analysis = null;
  resetPrecision();
  updateCards(); controls(); setMode(state.mode); zoom(1);
  jump(0);
}
function choose(index) {
  target = index;
  $('picker').multiple = index == null;
  $('picker').click();
}
async function load(files,index) {
  if (!files.length || busy) return;
  if (files.length > 2) return toast(text('Choose one or two files.', '一次请选择一到两个文件。'));
  pause();
  const pair = [...sources];
  const opened = [];
  const destination = index ?? (sources[0].file && !sources[1].file ? 1 : 0);
  await task(text('Opening files…','正在打开文件…'), async () => {
    try {
      for (const file of files) opened.push(await openSource(file));
      if (opened.length === 2) install(opened);
      else {
        pair[destination] = opened[0];
        install(pair);
        if (!localPair()) toast(text('Open the second file to finish the pair.', '再打开一个文件即可完成配对。'));
      }
    } catch (e) {
      opened.forEach(s => s.dispose());
      throw new Error(text('Could not open this file. Try a browser-compatible video or image.','无法打开文件，请选择浏览器能解码的视频或图片。'));
    }
  }, false);
}
$('picker').onchange = e => {
  load([...e.target.files], target);
  e.target.value = '';
  target = undefined;
};
$('open').onclick = $('dropzone').onclick = () => choose();
$('demo').onclick = () => { install(demo()); reveal(.47); setMode('wipe'); };
$('glitch').onclick = async () => {
  install(demo(true));
  reveal(.5);
  setMode('wipe');
  await $('scan').onclick();
  if (analysis) await jump(range.start + analysis.peak);
};
document.ondragover = e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  const card = e.target.closest('.file');
  $('drop').hidden = !!card;
  all('.file').forEach(b => b.classList.toggle('over', b === card));
};
function hideDrop() {
  $('drop').hidden = true;
  all('.over').forEach(b => b.classList.remove('over'));
}
document.ondragleave = e => { if (!e.relatedTarget) hideDrop(); };
document.ondrop = e => {
  e.preventDefault(); hideDrop();
  const card = e.target.closest('.file');
  load([...e.dataTransfer.files], card ? +card.dataset.index : undefined);
};
document.onpaste = e => { if (e.clipboardData.files.length) load([...e.clipboardData.files]); };

async function task(title, callback, cancellable = true) {
  if (busy) return;
  const controller = new AbortController();
  busy = controller;
  const dialog = $('work');
  dialog.querySelector('strong').textContent = title;
  const progress = fraction => {
    dialog.querySelector('progress').value = fraction;
    dialog.querySelector('span').textContent = Math.round(fraction * 100) + '%';
  };
  progress(0);
  $('cancel').hidden = !cancellable;
  dialog.oncancel = e => { e.preventDefault(); if (cancellable) controller.abort(); };
  $('cancel').onclick = () => controller.abort();
  dialog.showModal();
  try {
    await callback({signal:controller.signal, progress});
  } catch (e) { warn(e); }
  finally { dialog.close(); busy = null; controls(); }
}

const preciseSigned = n => (n < 0 ? '' : '+') + Number(n.toFixed(7)) + ' s';
function precisionFrameTime(time) {
  const fps = precisionResult?.coverage?.fps;
  return Number.isFinite(fps) && fps > 0
    ? bound(time + .5 / fps, range.start, Math.max(range.start, range.end - .001))
    : time;
}
$('exact').onclick = async () => {
  if ($('exact').disabled || busy) return;
  pause();
  resetPrecision();
  precisionStatus = 'working';
  renderPrecision();
  const files = sources.map(source => source.file);
  const offset = state.offset;
  await task(text('Comparing every frame…', '正在逐帧比较…'), async ({signal, progress}) => {
    try {
      const {result} = await compare(files, {
        exact: true, offset, signal,
        onProgress: fraction => {
          precisionProgress = bound(fraction, 0, 1);
          progress(precisionProgress);
          renderPrecision();
        }
      });
      if (signal.aborted) throw new DOMException('Comparison cancelled', 'AbortError');
      precisionResult = result;
      precisionProgress = 1;
      precisionStatus = 'complete';
      renderPrecision();
    } catch (error) {
      precisionStatus = error.name === 'AbortError' ? 'cancelled' : 'failed';
      precisionError = error.name === 'AbortError' ? null : error.message || String(error);
      renderPrecision();
      throw error;
    }
  });
  controls();
  renderPrecision();
};
$('precision-first').onclick = () => {
  if (!precisionResult || precisionResult.firstChangedTime == null) return;
  precisionLocated = false;
  jump(precisionFrameTime(precisionResult.firstChangedTime));
};
$('precision-peak').onclick = async () => {
  if (!precisionResult) return;
  precisionLocateTime = precisionFrameTime(precisionResult.peakTime);
  precisionLocated = true;
  setMode('diff');
  await jump(precisionLocateTime);
  renderBounds();
};
$('precision-align').onclick = () => {
  if (precisionResult?.suggestedOffset == null) return;
  changeOffset(precisionResult.suggestedOffset);
};

function chart() {
  const c = $('chart'), ctx = c.getContext('2d');
  const {scores} = analysis, peak = Math.max(.0001, ...scores);
  const stepWidth = c.width / scores.length;
  const position = (state.time - range.start) / span();
  ctx.clearRect(0,0,c.width,c.height);
  scores.forEach((score,i) => {
    const bar = Math.max(2, (c.height-12) * score / peak);
    ctx.fillStyle = score === peak ? '#cbf977' : '#768984';
    ctx.fillRect(i * stepWidth, c.height - bar - 4, stepWidth - 2, bar);
  });
  ctx.fillStyle = '#fff';
  ctx.fillRect(bound(c.width * position, 0, c.width-3), 0, 3, c.height);
  c.setAttribute('aria-valuenow', Math.round(position * 100));
}
$('scan').onclick = async () => {
  pause();
  const frames = [canvas(80,45),canvas(80,45)];
  const contexts = frames.map(c => c.getContext('2d',{willReadFrequently:true}));
  await task(text('Scanning differences','正在扫描差异'), async ({signal,progress}) => {
    let count = 0;
    analysis = await analyze({duration:span(), signal, progress, sample:async seconds => {
      const t = range.start + seconds;
      await seekPair(t);
      if ((++count % 4) === 0) await new Promise(resolve => setTimeout(resolve,0));
      return frames.map((frame,i) => {
        drawSource(frame,sources[i],t + (i ? state.offset : 0));
        return contexts[i].getImageData(0,0,80,45);
      });
    }});
    controls();
  });
  await jump(state.time);
};
$('peak').onclick = () => jump(range.start + analysis.peak);
$('align').onclick = () => changeOffset(state.offset + analysis.shift);
$('chart').onpointerdown = e => {
  const {left,width} = e.target.getBoundingClientRect();
  const index = bound(Math.floor((e.clientX - left) / width * analysis.scores.length),0,analysis.scores.length-1);
  jump(range.start + span() * index / analysis.scores.length);
};

function menu(show) {
  $('menu').hidden = !show;
  $('export').setAttribute('aria-expanded', show);
}
$('export').onclick = () => menu($('menu').hidden);
document.addEventListener('click', e => {
  if (!e.target.closest('#export')) menu(false);
});
function download(blob, name) {
  if (!blob) throw new Error(text('Export failed.', '导出失败。'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'twinpeek-' + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('png').onclick = async () => {
  pause();
  try {
    await seekPair(state.time);
    const {width,height} = dimensions(sources,state.mode,3840,3840);
    const frame = canvas(width,height);
    render(frame,sources,{...state, line:true});
    download(await new Promise(resolve => frame.toBlob(resolve)), 'frame.png');
  } catch(e) { warn(e); }
};
$('gif').onclick = async () => {
  pause();
  const start = range.end - state.time < .1 ? range.start : state.time;
  const duration = Math.min(6,range.end - start);
  const {width,height} = dimensions(sources,state.mode,800,640);
  const frame = canvas(width,height);
  frame.getContext('2d', {willReadFrequently:true});
  await task(text('Encoding GIF','正在生成 GIF'),async options => {
    const result = await makeGif({...options,duration,render:async t => {
      await seekPair(start + t);
      render(frame,sources,{...state,time:start+t, line:true});
      return frame;
    }});
    download(result,'comparison.gif');
  });
  await jump(state.time);
};
$('report').onclick = async () => {
  pause();
  await task(text('Packaging originals','正在打包原始文件'),async () => {
    await seekPair(state.time);
    const report = await makeReport({...state, durations:sources.map(s => s.duration),
      files:sources.map(s => s.file), labels:sources.map(s => s.name), snapshots:sources.map(s => s.element)});
    download(report,'comparison.html');
  },false);
};
$('keys').onclick = () => $('shortcuts').showModal();
$('close').onclick = () => $('shortcuts').close();
$('locale').onclick = () => {
  chinese = !chinese;
  try { localStorage.setItem('twinpeek-lang', chinese ? 'zh' : 'en'); } catch {}
  translate();
};
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') ||
      ['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) return;
  const key = e.key.toLowerCase();
  if (key === 'escape') { menu(false); stage.classList.remove('expanded'); return; }
  if (key === ' ' && e.target.matches('button:focus-visible') && e.target.id !== 'play') return;
  const actions = {
    ' ': () => $('play').click(), '?': () => $('keys').click(),
    'arrowleft': () => jump(state.time - (e.shiftKey ? 1 : step())),
    'arrowright': () => jump(state.time + (e.shiftKey ? 1 : step())),
    '[': () => $('earlier').click(), ']': () => $('later').click(),
    '=': () => $('in').click(), '+': () => $('in').click(), '-': () => $('out').click(),
    '0': () => zoom(1), f: () => $('full').click(), s: () => $('swap').click()
  };
  if (/^[1-4]$/.test(key)) { e.preventDefault(); modes[+key - 1].click(); }
  if (Object.hasOwn(actions, key)) { e.preventDefault(); actions[key](); }
});
install(demo());
translate();
if (location.hash === '#glitch') $('glitch').click();
else if (!matchMedia('(prefers-reduced-motion: reduce)').matches) play();
