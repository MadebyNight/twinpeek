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
  const media = data.items.map((item, i) => {
    const element = document.createElement(item.kind === 'video' ? 'video' : 'img');
    element.src = item.url;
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
  function setTime(next) {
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
    const span = bounds();
    if (span) {
      start = span.first;
      end = span.last;
      setTime(time);
    }
    play.disabled = videos.length === 0;
    seek.disabled = videos.length === 0;
  }
  function frame(now) {
    if (playing) {
      if (!lastFrame) lastFrame = now;
      setTime(time + (now - lastFrame) / 1000);
      lastFrame = now;
      if (time >= end && end > start) {
        playing = false;
        play.textContent = '▶ Play';
        videos.forEach(video => video.pause());
      } else {
        media.forEach((video, i) => {
          if (video.tagName !== 'VIDEO') return;
          const wanted = time + (i ? data.offset : 0);
          const duration = mediaDuration(video, i);
          if (wanted >= 0 && wanted < duration && video.paused) video.play().catch(() => {});
          if ((wanted < 0 || wanted >= duration) && !video.paused) video.pause();
        });
      }
    }
    requestAnimationFrame(frame);
  }
  videos.forEach(video => {
    video.addEventListener('loadedmetadata', updateDuration);
    video.addEventListener('durationchange', updateDuration);
  });
  seek.addEventListener('input', () => setTime(start + Number(seek.value) * (end - start)));
  play.addEventListener('click', () => {
    if (time >= end && end > start) setTime(start);
    playing = !playing;
    lastFrame = 0;
    play.textContent = playing ? 'Ⅱ Pause' : '▶ Play';
    if (!playing) videos.forEach(video => video.pause());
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
  requestAnimationFrame(frame);
}
