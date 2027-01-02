// Kept self-contained so makeReport can embed this function in an offline HTML file.
export function initViewer() {
  const data = JSON.parse(document.getElementById('data').textContent);
  const stage = document.getElementById('stage');
  const seek = document.getElementById('seek');
  const clock = document.getElementById('clock');
  const play = document.getElementById('play');
  const mode = document.getElementById('mode');
  const blend = document.getElementById('blend');
  const second = document.getElementById('b');
  const divider = document.getElementById('divider');
  const status = document.getElementById('status');
  const instructions = document.getElementById('instructions');
  const chinese = navigator.language.startsWith('zh');
  const message = (en, zh) => chinese ? zh : en;
  document.documentElement.lang = chinese ? 'zh-CN' : 'en';
  const evidence = data.evidence;
  const coverage = evidence?.coverage;
  const fps = coverage?.strategy === 'exact' && coverage.fps;
  const playLabel = message('▶ Play', '▶ 播放');
  play.textContent = playLabel;
  if (chinese) {
    document.querySelector('header a').textContent = '查看源代码 ↗';
    document.querySelector('.eyebrow').textContent = '离线对比报告';
    document.querySelector('h2').textContent = '双路回放';
    document.querySelector('footer').textContent = 'TwinPeek · 本文件内嵌双方原始素材';
    instructions.textContent = '拖动分隔线、调整时间或切换视图。这份文件包含两份原始素材。';
    [...mode.options].forEach((item, i) => { item.textContent = ['滑动','并排','叠加','差异'][i]; });
    blend.parentElement.firstChild.textContent = '叠加';
  }
  const media = data.items.map((item, i) => {
    const element = document.createElement(item.kind === 'video' ? 'video' : 'img');
    if (item.kind === 'video') {
      element.preload = 'auto';
      element.muted = true;
      element.playsInline = true;
    }
    element.draggable = false;
    document.getElementById(i ? 'b' : 'a').append(element);
    document.getElementById(i ? 'labelB' : 'labelA').textContent = item.label;
    return element;
  });
  const videos = media.filter(element => element.tagName === 'VIDEO');
  let start = 0;
  let end = 0;
  let time = data.time;
  let playing = false;
  let lastFrame = 0;
  let animation;
  let loadTimer;
  let failed = false;
  let decoding = false, replay, lastIndex = -1;
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const format = seconds => {
    const whole = Math.max(0, Math.floor(seconds));
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  };
  const mediaDuration = (element, i) => {
    if (element.tagName !== 'VIDEO') return Infinity;
    if (Number.isFinite(element.duration)) return element.duration;
    const estimate = data.items[i].duration;
    return Number.isFinite(estimate) && estimate > 0 ? estimate : NaN;
  };
  function bounds() {
    const a = mediaDuration(media[0], 0);
    const b = mediaDuration(media[1], 1);
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    const first = media[1].tagName === 'VIDEO' ? Math.max(0, -data.offset) : 0;
    const last = Math.min(a, b - data.offset);
    return { first, last: Math.max(first, Number.isFinite(last) ? last : first) };
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(animation);
    lastFrame = 0;
    play.textContent = playLabel;
    videos.forEach(video => video.pause());
  }
  function ready() {
    if (failed || decoding || stage.dataset.state === 'ready') return;
    if (videos.some(video => {
      const i = media.indexOf(video);
      const duration = mediaDuration(video, i);
      if (!Number.isFinite(duration)) return true;
      const target = clamp(time + (i ? data.offset : 0), 0, duration);
      return video.readyState < 2 || video.seeking || Math.abs(video.currentTime - target) > .04;
    })) return;
    clearTimeout(loadTimer);
    stage.dataset.state = 'ready';
    play.disabled = videos.length === 0;
    seek.disabled = videos.length === 0;
    for (const node of document.querySelectorAll('.review section button')) node.disabled = !fps;
  }
  function setTime(next) {
    if (failed) return;
    time = end > start ? clamp(next, start, end) : Math.max(0, next);
    seek.value = end > start ? String((time - start) / (end - start)) : '0';
    clock.textContent = fps ? '#' + Math.min(coverage.totalFramesA - 1, Math.floor(time * fps)) +
      ' · ' + time.toFixed(3) + ' s' : format(time) + ' / ' + format(end);
    if (replay) {
      const index = clamp(Math.floor(time * fps), Math.round(start * fps), Math.round(end * fps) - 1);
      if (index !== lastIndex) replay.draw(lastIndex = index).catch(showSavedFrames);
      return;
    }
    media.forEach((element, i) => {
      if (element.tagName !== 'VIDEO' || element.readyState < 1) return;
      const maximum = mediaDuration(element, i);
      if (!Number.isFinite(maximum)) return;
      const target = clamp(time + (i ? data.offset : 0), 0, maximum);
      if (Math.abs(element.currentTime - target) > (playing ? .08 : .0005)) {
        try { element.currentTime = target; } catch { /* Metadata is still loading. */ }
      }
    });
    ready();
  }
  function position(x) {
    data.split = clamp((x - stage.getBoundingClientRect().left) / stage.clientWidth, 0, 1);
    second.style.clipPath = mode.value === 'wipe' ? `inset(0 0 0 ${data.split * 100}%)` : 'none';
    divider.style.left = `${data.split * 100}%`;
  }
  function setMode() {
    stage.className = 'stage ' + (mode.value === 'wipe' ? '' : mode.value);
    blend.parentElement.hidden = mode.value !== 'blend';
    second.style.opacity = mode.value === 'blend' ? String(data.blend) : '';
    position(data.split * stage.clientWidth + stage.getBoundingClientRect().left);
  }
  function updateDuration() {
    if (failed || decoding || replay) return;
    const span = bounds();
    if (span) {
      start = span.first;
      end = span.last;
      setTime(time);
    }
    ready();
  }
  async function fallback() {
    if (failed || decoding || replay) return;
    if (!fps || !window.twinPeekReplay || !window.VideoDecoder) return showSavedFrames();
    decoding = true;
    clearTimeout(loadTimer);
    pause();
    stage.dataset.state = 'loading';
    play.disabled = seek.disabled = true;
    try {
      const lag = coverage.startFrameB - coverage.startFrameA;
      start = Math.max(0, -lag) / fps;
      end = Math.min(coverage.totalFramesA, coverage.totalFramesB - lag) / fps;
      replay = await window.twinPeekReplay(data.items, coverage);
      lastIndex = clamp(Math.floor(time * fps), Math.round(start * fps), Math.round(end * fps) - 1);
      await replay.draw(lastIndex);
      replay.frames.forEach((canvas,i) => {
        canvas.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;background:#060a10';
        document.getElementById(i ? 'b' : 'a').replaceChildren(canvas);
      });
      play.disabled = seek.disabled = false;
      for (const node of document.querySelectorAll('.review section button')) node.disabled = false;
      stage.dataset.state = 'ready';
      stage.dataset.decoder = 'webcodecs';
      setTime((lastIndex + .5) / fps);
    } catch { showSavedFrames(); }
    finally { decoding = false; }
  }
  function showSavedFrames() {
    if (failed) return;
    failed = true;
    if (replay) {
      replay.close();
      replay.frames.forEach(canvas => canvas.remove());
      replay = undefined;
    }
    clearTimeout(loadTimer);
    pause();
    play.disabled = true;
    seek.disabled = true;
    for (const node of document.querySelectorAll('.review section button')) node.disabled = true;
    // Playback opens near the middle of a frame. Exact reports label the
    // measured frame by its start, even if the decoder stopped much later.
    const savedTime = data.items[0].snapshotTime ?? data.time;
    const aTime = savedTime.toFixed(3);
    const bTime = (data.items[1].snapshotTime ?? savedTime + data.offset).toFixed(3);
    clock.textContent = aTime + ' s';
    seek.value = end > start ? String((savedTime - start) / (end - start)) : '0';
    const saved = message(
      `Video unavailable. Showing saved frames at A ${aTime}s and B ${bTime}s. You can still switch comparison modes.`,
      `视频无法播放，已显示导出时保存的静帧（A ${aTime} 秒，B ${bTime} 秒）。仍可切换对比模式。`
    );
    let missing = 0;
    let pending = 0;
    const missingFrame = layer => {
      const placeholder = document.createElement('div');
      placeholder.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;padding:16px;text-align:center;color:#e9f2f8;background:#101924';
      placeholder.textContent = message('Saved frame unavailable', '导出静帧不可用');
      layer.append(placeholder);
    };
    const settle = () => {
      if (missing) {
        mode.value = 'side';
        mode.disabled = true;
        setMode();
      }
      stage.dataset.state = missing ? 'unavailable' : 'snapshot';
      status.textContent = missing ? message(
        `Video playback is unavailable and a saved frame is missing or cannot be opened. Available frames were saved at export time (A ${aTime}s, B ${bTime}s).`,
        `视频无法播放，部分导出静帧缺失或无法打开。可见的静帧保存于导出时（A ${aTime} 秒，B ${bTime} 秒）。`
      ) : saved;
      status.hidden = false;
      instructions.hidden = true;
    };
    data.items.forEach((item, i) => {
      const layer = document.getElementById(i ? 'b' : 'a');
      media[i].remove();
      const url = item.kind === 'video' ? item.snapshot : item.url;
      if (typeof url !== 'string' || !url.startsWith('data:image/')) {
        missing++;
        missingFrame(layer);
        return;
      }
      pending++;
      const picture = document.createElement('img');
      picture.draggable = false;
      picture.alt = message(i ? 'Saved frame B' : 'Saved frame A', i ? '保存的 B 帧' : '保存的 A 帧');
      picture.onload = () => {
        pending--;
        if (!pending) settle();
      };
      picture.onerror = () => {
        picture.remove();
        missing++;
        missingFrame(layer);
        pending--;
        if (!pending) settle();
      };
      layer.append(picture);
      picture.src = url;
    });
    if (!pending) settle();
  }
  function frame(now) {
    if (!playing || failed) return;
    if (!lastFrame) lastFrame = now;
    setTime(time + (now - lastFrame) / 1000);
    lastFrame = now;
    if (time >= end && end > start) {
      pause();
    } else if (!replay) {
      media.forEach((video, i) => {
        if (video.tagName !== 'VIDEO') return;
        const wanted = time + (i ? data.offset : 0);
        const duration = mediaDuration(video, i);
        if (wanted >= 0 && wanted < duration && video.paused) video.play().catch(() => {});
        if ((wanted < 0 || wanted >= duration) && !video.paused) video.pause();
      });
    }
    if (playing) animation = requestAnimationFrame(frame);
  }
  // The inspection result remains readable even if neither video can play.
  if (evidence && coverage) {
    const h2 = document.querySelector('h2');
    const exact = coverage.strategy === 'exact';
    const scoped = coverage.scope === 'window';
    const verdicts = {
      same: message('Identical decoded pixels', '解码画面一致'),
      'within-tolerance': message('Within tolerance', '差异在容差内'),
      changed: message('Visual changes found', '发现画面变化'),
      incomplete: message('Partial coverage', '未覆盖完整输入'),
      preview: message('Sampled preview only', '仅作抽样预览')
    };
    const verdict = exact && !coverage.fullInputs && !scoped ? 'incomplete' : evidence.verdict;
    h2.classList.add('review-heading');
    h2.textContent = (scoped ? message('Window · ', '所选区间 · ') : '') + (verdicts[verdict] || verdicts.preview);
    h2.style.color = ['same', 'within-tolerance'].includes(verdict) ? '#d8fa80' : '#ffbd98';
    const panel = document.createElement('div');
    panel.className = 'review';
    panel.id = 'evidence';
    instructions.before(panel);
    function add(parent, tag, text) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    const bar = add(panel, 'nav', '');
    add(bar, 'strong', exact ? message(
      evidence.changedFrames + ' changed / ' + coverage.framesCompared + ' compared',
      '已比较 ' + coverage.framesCompared + ' 帧，' + evidence.changedFrames + ' 帧超过阈值'
    ) : message(evidence.samples + ' samples · brief changes may be missed',
      '抽查 ' + evidence.samples + ' 次，可能漏掉短暂变化'));
    add(bar, 'button', message('Save JSON ↓', '保存 JSON ↓')).onclick = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(evidence, null, 2)], {type:'application/json'}));
      link.download = 'twinpeek-evidence.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    };
    if (exact) {
      const span = (i, count) => '#' + i + (count > 1 ? '–' + (i + count - 1) : '');
      const spanText = ['A','B'].map(side => side + ' ' + span(coverage['startFrame'+side], coverage.framesCompared)
        + ' / ' + coverage['totalFrames'+side]).join('　·　');
      add(panel, 'p', spanText + (fps ? '　·　' + Number(fps.toFixed(3)) + ' fps' : ''));
      if (!coverage.fullInputs) {
        const excluded = ['A','B'].flatMap(side => (coverage['unmatched'+side] || [])
          .map(r => side + ' ' + span(r.startFrame, r.endFrame-r.startFrame)));
        add(panel, 'p', message('Outside comparison · ', '未比较 · ') + excluded.join(', ')).style.color = '#ffcc86';
      }
      const events = add(panel, 'section', '');
      for (const event of evidence.findings || []) {
        const count = event.endFrame - event.startFrame;
        const button = add(events, 'button', 'A ' + span(event.startFrame, count) +
          (fps ? ' / B ' + span(event.startFrame + coverage.startFrameB - coverage.startFrameA, count) : '') +
          (fps ? ' · ' + Math.round(1000 * count / fps) + ' ms' : ''));
        button.disabled = true;
        button.onclick = () => {
          if (failed || !fps) return;
          pause();
          setTime((event.peakFrame + .5) / fps);
          stage.scrollIntoView({block:'nearest'});
        };
      }
      if (evidence.profile) {
        const profile = evidence.profile;
        add(panel, 'p', message('Event · ', '对齐事件 · ') + profile.name +
          '　A #' + profile.referenceFrame + ' / B #' + profile.candidateFrame +
          (profile.controlFrame != null ? ' / C #' + profile.controlFrame : ''));
        if (profile.baselinePeak != null) add(panel, 'p', message('Normal control peak ', '正常对照峰值 ') +
          profile.baselinePeak.toPrecision(5) + ' × ' + profile.thresholdMultiplier + ' = ' + evidence.threshold.toPrecision(5));
      }
      const details = add(panel, 'details', '');
      add(details, 'summary', message('Measurement details', '测量详情'));
      const first = evidence.firstChangedFrame ?? '—';
      const box = evidence.peakBounds;
      add(details, 'p', message('First change ', '首次差异 ') + first + message(' · Peak #', ' · 峰值 #') +
        evidence.peakFrame + (box ? '　(' + box.x + ', ' + box.y + ') ' + box.width + '×' + box.height : ''));
      add(details, 'p', message('Mean RGB threshold ', '平均 RGB 阈值 ') + evidence.threshold +
        message(' · Peak score ', ' · 峰值 ') + Number(evidence.peakScore.toPrecision(6)));
      add(details, 'p', message('Zero-based frames. Decoded RGB only. Audio and metadata were not compared.',
        '帧号从 0 开始，仅比较解码后的 RGB 画面，未比较音频与元数据。'));
    }
  }
  stage.dataset.state = videos.length ? 'loading' : 'ready';
  play.disabled = true;
  seek.disabled = true;
  videos.forEach(video => {
    video.addEventListener('loadedmetadata', updateDuration);
    video.addEventListener('durationchange', updateDuration);
    video.addEventListener('loadeddata', ready);
    video.addEventListener('seeked', ready);
    video.addEventListener('error', fallback);
  });
  media.forEach((element, i) => { element.src = data.items[i].url; });
  if (videos.length && stage.dataset.state !== 'ready') {
    loadTimer = setTimeout(() => { if (stage.dataset.state !== 'ready') fallback(); }, 8000);
  }
  seek.addEventListener('input', () => {
    if (stage.dataset.state === 'ready') setTime(start + Number(seek.value) * (end - start));
  });
  play.addEventListener('click', () => {
    if (stage.dataset.state !== 'ready' || !videos.length) return;
    if (time >= end && end > start) setTime(start);
    if (playing) { pause(); return; }
    playing = true;
    lastFrame = 0;
    play.textContent = message('Ⅱ Pause', 'Ⅱ 暂停');
    animation = requestAnimationFrame(frame);
  });
  mode.value = data.mode;
  mode.addEventListener('change', setMode);
  blend.value = String(Math.round(data.blend * 100));
  blend.addEventListener('input', () => {
    data.blend = Number(blend.value) / 100;
    second.style.opacity = String(data.blend);
  });
  stage.addEventListener('pointerdown', event => {
    if (mode.value !== 'wipe') return;
    stage.setPointerCapture(event.pointerId);
    position(event.clientX);
  });
  stage.addEventListener('pointermove', event => {
    if (stage.hasPointerCapture(event.pointerId) && mode.value === 'wipe') position(event.clientX);
  });
  window.addEventListener('keydown', event => {
    if (stage.dataset.state !== 'ready' || !videos.length) return;
    if (event.key === ' ' && event.target.tagName !== 'BUTTON') {
      event.preventDefault();
      play.click();
    }
    if (['INPUT', 'SELECT'].includes(event.target.tagName)) return;
    const step = fps ? 1 / fps : .1;
    if (event.key === 'ArrowLeft') { event.preventDefault(); pause(); setTime(time - step); }
    if (event.key === 'ArrowRight') { event.preventDefault(); pause(); setTime(time + step); }
  });
  document.getElementById('offset').textContent = (data.offset >= 0 ? '+' : '') + data.offset.toFixed(3) + message('s offset',' 秒偏移');
  setMode();
  updateDuration();
}
