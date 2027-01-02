import { preflight } from './compare.js';
import { openSource, seekSource } from './media.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * Let a person mark the same visible event in the original recordings.
 * Frame numbers are zero-based, and the returned window starts at the anchors.
 * The caller owns all File objects. This dialog releases every media URL it opens.
 */
export async function chooseAnchors({ files, sources, text, initial = {} }) {
  if (!Array.isArray(files) || files.length !== 2 || files.some(file => !(file instanceof File))) {
    throw new TypeError('Anchor selection requires two local File objects');
  }
  if (!Array.isArray(sources) || sources.length !== 2 ||
      sources.some(source => source.kind !== 'video' || !Number.isInteger(source.frames) || source.frames < 1) ||
      !Number.isFinite(sources[0].fps) || sources[0].fps <= 0 ||
      Math.abs(sources[0].fps - sources[1].fps) > 1e-6) {
    throw new RangeError('Anchor selection requires two compatible constant-frame-rate videos');
  }
  const t = typeof text === 'function' ? text : en => en;
  const fps = sources[0].fps;
  const dialog = document.createElement('dialog');
  dialog.id = 'anchors';
  dialog.setAttribute('aria-labelledby', 'anchors-title');
  dialog.innerHTML = `
    <div class="anchors-head">
      <div><span class="anchors-eyebrow">${t('ALIGN ORIGINAL RECORDINGS', '对齐原始录屏')}</span>
        <h2 id="anchors-title">${t('Mark the same event', '标记同一个画面事件')}</h2>
        <p>${t('Step each original recording to the first frame of the same visible event. The comparison will start there.', '逐帧找到两段原片中同一事件首次出现的画面，比较从这两帧开始。')}</p></div>
      <button type="button" class="anchors-close" aria-label="${t('Close', '关闭')}">×</button>
    </div>
    <div class="anchors-pair"></div>
    <div class="anchors-config">
      <label class="anchors-name"><span>${t('Event name', '事件名称')}</span>
        <input type="text" maxlength="80" autocomplete="off" placeholder="${t('e.g. checkout ready', '例如：结算就绪')}"></label>
      <label class="anchors-length"><span>${t('Frames to compare', '比较帧数')}</span>
        <input type="number" min="1" step="1" inputmode="numeric"></label>
      <div class="anchors-window" role="status"></div>
    </div>
    <details class="anchors-control"><summary>${t('Calibrate with a normal recording', '用正常录屏校准')}</summary>
      <p>${t('Choose a second clean recording of A. Mark the same event in it. TwinPeek can then measure the normal variation before checking B.', '选择另一段正常录屏，标记相同事件。TwinPeek 会先测出正常波动，再检查 B。')}</p>
      <div class="anchors-control-actions">
        <label class="anchors-pick"><input type="file" accept="video/*,.mp4,.webm,.mov,.m4v,.ogv"><span>${t('Choose normal recording', '选择正常录屏')}</span></label>
        <button type="button" class="anchors-remove" hidden>${t('Remove', '移除')}</button>
      </div>
      <div class="anchors-control-status" role="status" aria-live="polite"></div>
      <div class="anchors-control-card"></div>
    </details>
    <div class="anchors-foot"><p class="anchors-error" role="alert" hidden></p>
      <button type="button" class="anchors-cancel">${t('Cancel', '取消')}</button>
      <button type="button" class="anchors-apply primary">${t('Use these frames', '使用这些帧')}</button></div>`;
  const q = selector => dialog.querySelector(selector);
  const pair = q('.anchors-pair');
  const name = q('.anchors-name input');
  const length = q('.anchors-length input');
  const apply = q('.anchors-apply');
  const error = q('.anchors-error');
  const controlCard = q('.anchors-control-card');
  const controlInput = q('.anchors-pick input');
  const controlStatus = q('.anchors-control-status');
  const remove = q('.anchors-remove');
  const states = [];
  let controlFile = null;
  let controlPending = false;
  let controlVersion = 0;
  let active = true;
  let chosen;

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  function readFrame(value, max) {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? clamp(parsed, 0, max) : 0;
  }

  function refresh() {
    if (!active) return;
    const [a, b] = states;
    if (!a || !b) return;
    const available = Math.min(...states.map(state => state.count - state.frame));
    const rawLength = Number(length.value);
    const validLength = Number.isInteger(rawLength) && rawLength >= 1 && rawLength <= available;
    const ready = !!a.source && !!b.source && !controlPending && (!controlInput.files?.length || !!controlFile);
    length.max = String(available);
    q('.anchors-window').textContent = validLength
      ? t(`A [${a.frame}, ${a.frame + rawLength}) · B [${b.frame}, ${b.frame + rawLength}) · ${(rawLength / fps).toFixed(2)} s`,
          `A [${a.frame}, ${a.frame + rawLength}) · B [${b.frame}, ${b.frame + rawLength}) · ${(rawLength / fps).toFixed(2)} 秒`)
      : t(`Choose 1–${available} frames inside every recording.`, `请在所有录屏可用范围内选择 1–${available} 帧。`);
    apply.disabled = !validLength || !ready;
  }

  function makeCard(label, file, count, start) {
    const card = document.createElement('section');
    card.className = 'anchors-card';
    const title = document.createElement('div');
    title.className = 'anchors-card-head';
    const heading = document.createElement('strong');
    heading.textContent = label;
    const fileName = document.createElement('span');
    fileName.textContent = file.name;
    fileName.title = file.name;
    title.append(heading, fileName);
    const media = document.createElement('div');
    media.className = 'anchors-media';
    const controls = document.createElement('div');
    controls.className = 'anchors-controls';
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = '−1';
    back.setAttribute('aria-label', t(`Previous frame of ${label}`, `${label} 上一帧`));
    const number = document.createElement('input');
    number.type = 'number';
    number.min = '0';
    number.max = String(count - 1);
    number.step = '1';
    number.inputMode = 'numeric';
    number.setAttribute('aria-label', t(`Anchor frame of ${label}`, `${label} 锚点帧号`));
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = '+1';
    next.setAttribute('aria-label', t(`Next frame of ${label}`, `${label} 下一帧`));
    const position = document.createElement('span');
    position.className = 'anchors-position';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = String(count - 1);
    slider.step = '1';
    slider.setAttribute('aria-label', t(`Browse frames of ${label}`, `${label} 浏览帧`));
    controls.append(back, number, next, position);
    card.append(title, media, slider, controls);
    const state = { card, media, label, count, frame: readFrame(start, count - 1), source: null, serial: 0 };
    states.push(state);
    function update(value) {
      const frame = readFrame(value, count - 1);
      state.frame = frame;
      number.value = String(frame);
      slider.value = String(frame);
      position.textContent = `#${frame} / #${count - 1} · ${(frame / fps).toFixed(3)} s`;
      back.disabled = frame === 0;
      next.disabled = frame === count - 1;
      refresh();
      const serial = ++state.serial;
      if (!state.source) return;
      seekSource(state.source, (frame + 0.5) / fps).then(() => {
        if (active && serial === state.serial) {
          if (state.source.preview) state.media.replaceChildren(state.source.preview);
          showError('');
        }
      }).catch(cause => {
        if (active && serial === state.serial && cause.name !== 'AbortError') {
          showError(t('Could not show this frame. ', '无法显示该帧。') + cause.message);
        }
      });
    }
    slider.addEventListener('input', () => update(slider.value));
    number.addEventListener('change', () => update(number.value));
    back.addEventListener('click', () => update(state.frame - 1));
    next.addEventListener('click', () => update(state.frame + 1));
    // Loading a slow decoder must not overwrite a frame number being typed.
    state.preview = () => {
      if (document.activeElement !== number) update(number.value);
      else if (number.value && number.validity.valid) update(number.value);
      else refresh();
    };
    update(state.frame);
    return state;
  }

  async function loadCard(state, file) {
    const source = await openSource(file);
    if (!active || !states.includes(state)) { source.dispose(); return; }
    state.source = source;
    source.element.controls = false;
    source.element.setAttribute('aria-label', t(`${state.label} original recording preview`, `${state.label} 原始录屏预览`));
    state.media.append(source.element);
    state.preview();
  }

  async function setControl(file, initialFrame = 0) {
    const version = ++controlVersion;
    const old = states[2];
    if (old) {
      old.source?.dispose();
      old.card.remove();
      states.pop();
    }
    controlFile = null;
    remove.hidden = !file;
    controlPending = !!file;
    controlStatus.textContent = file ? t('Checking the recording…', '正在检查录屏…') : '';
    showError('');
    refresh();
    if (!file) return;
    try {
      if (files.some(input => input.name === file.name && input.size === file.size &&
          input.lastModified === file.lastModified)) {
        throw new Error(t('Use a separate clean recording, distinct from A and B.', '请选择与 A、B 不同的另一段正常录屏。'));
      }
      const check = await preflight([files[0], file]);
      if (!check.compatible) throw new Error(check.reason);
      if (!active || version !== controlVersion) return;
      const state = makeCard('C · ' + t('normal', '正常'), file, check.sources[1].frames, initialFrame);
      controlCard.append(state.card);
      await loadCard(state, file);
      if (!active || version !== controlVersion) return;
      controlFile = file;
      controlStatus.textContent = t('Normal recording ready.', '正常录屏已就绪。');
    } catch (cause) {
      if (active && version === controlVersion) {
        const state = states[2];
        if (state) { state.source?.dispose(); state.card.remove(); states.pop(); }
        controlStatus.textContent = t('This recording cannot be used. ', '这段录屏无法使用。') + cause.message;
        showError(controlStatus.textContent);
      }
    } finally {
      if (active && version === controlVersion) {
        controlPending = false;
        refresh();
      }
    }
  }

  name.value = initial.name || '';
  const first = makeCard('A · ' + t('reference', '参照'), files[0], sources[0].frames, initial.referenceFrame ?? 0);
  const second = makeCard('B · ' + t('candidate', '待测'), files[1], sources[1].frames, initial.candidateFrame ?? 0);
  pair.append(first.card, second.card);
  length.value = String(initial.frames ?? Math.min(60,
    sources[0].frames - first.frame, sources[1].frames - second.frame));
  name.addEventListener('input', refresh);
  length.addEventListener('input', refresh);
  controlInput.addEventListener('change', () => setControl(controlInput.files?.[0]));
  remove.addEventListener('click', () => {
    controlInput.value = '';
    setControl(null);
  });
  q('.anchors-close').onclick = q('.anchors-cancel').onclick = () => dialog.close('cancel');
  apply.onclick = () => {
    const frames = Number(length.value);
    const available = Math.min(...states.map(state => state.count - state.frame));
    if (!Number.isInteger(frames) || frames < 1 || frames > available || controlPending ||
        (controlInput.files?.length && !controlFile)) {
      refresh();
      return;
    }
    chosen = {
      name: name.value.trim().slice(0, 80) || t('Marked event', '已标记事件'),
      referenceFrame: first.frame,
      candidateFrame: second.frame,
      frames,
      ...(controlFile ? { controlFile, controlFrame: states[2].frame } : {}),
    };
    dialog.close('apply');
  };
  const closed = new Promise(resolve =>
    dialog.addEventListener('close', () => resolve(chosen), { once: true }));
  document.body.append(dialog);
  dialog.showModal();
  try {
    const loaded = Promise.all([loadCard(first, files[0]), loadCard(second, files[1])]);
    const ready = await Promise.race([loaded.then(() => true), closed.then(() => false)]);
    if (!ready) return undefined;
    if (initial.controlFile) {
      q('.anchors-control').open = true;
      await Promise.race([setControl(initial.controlFile, initial.controlFrame ?? 0), closed]);
    }
    refresh();
    return await closed;
  } finally {
    active = false;
    ++controlVersion;
    if (dialog.open) dialog.close();
    for (const state of states) state.source?.dispose();
    dialog.remove();
  }
}
