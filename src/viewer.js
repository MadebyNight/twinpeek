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
    play.textContent = '▶ Play';
    videos.forEach(video => video.pause());
  }
  function ready() {
    if (failed || stage.dataset.state === 'ready') return;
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
  }
  function setTime(next) {
    if (failed) return;
    time = end > start ? clamp(next, start, end) : Math.max(0, next);
    seek.value = end > start ? String((time - start) / (end - start)) : '0';
    clock.textContent = format(time) + ' / ' + format(end);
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
    if (failed) return;
    const span = bounds();
    if (span) {
      start = span.first;
      end = span.last;
      setTime(time);
    }
    ready();
  }
  function fallback() {
    if (failed) return;
    failed = true;
    clearTimeout(loadTimer);
    pause();
    play.disabled = true;
    seek.disabled = true;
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
    } else {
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
    play.textContent = 'Ⅱ Pause';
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
    if (event.key === 'ArrowLeft') { event.preventDefault(); setTime(time - .1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); setTime(time + .1); }
  });
  document.getElementById('offset').textContent = (data.offset >= 0 ? '+' : '') + data.offset.toFixed(2) + 's offset';
  setMode();
  updateDuration();
}
