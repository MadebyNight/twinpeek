import { compare } from './compare.js';

const $ = id => document.getElementById(id);
const videos = [...document.querySelectorAll('video')];
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('a[href="../"]')) link.href = '../index.html';
}
const copy = [...document.querySelectorAll('[data-zh]')];
for (const el of copy) el.dataset.en = el.textContent;
const files = JSON.parse($('clips').textContent).map(({ name, base64 }) =>
  new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, {type:'video/webm'}));
$('clips').remove();

const fps = 30;
const expectedFrame = 101;
let index = expectedFrame, playing = false, generation = 0;
let lang = navigator.language.startsWith('zh') ? 'zh' : 'en';
try {
  const preference = localStorage.getItem('twinpeek-lang');
  if (preference === 'zh' || preference === 'en') lang = preference;
} catch {}
let status = 'loading', fraction = 0, preview, result;
const local = (en, zh) => lang === 'zh' ? zh : en;

function feedback() {
  const msg = $('outcome');
  msg.dataset.state = status;
  if (status === 'ready') msg.textContent = local('Two sample videos loaded. All processing stays here.', '两段样例已加载，比较过程在本机完成。');
  if (status === 'sampling') msg.textContent = local('Quick scan… ', '正在抽查… ') + Math.round(fraction * 100) + '%';
  if (status === 'working' || status === 'found') {
    const summary = preview ? local(
      'Quick scan (' + preview.samples + ' samples) ' + (preview.changed ? 'found a change.' : 'missed it.'),
      '快速扫描抽查 ' + preview.samples + ' 个时间点，' + (preview.changed ? '发现差异。' : '未发现差异。')
    ) : local('Quick scan unavailable.', '快速扫描不可用。');
    msg.textContent = summary + ' ';
  }
  if (status === 'working') msg.textContent += local('Checking all frames… ', '正在逐帧检查… ') + Math.round(fraction * 100) + '%';
  if (status === 'found') {
    const frame = '#' + result.firstChangedFrame;
    const time = result.firstChangedTime.toFixed(3);
    msg.textContent += local(
      '1 change in 240 frames · ' + frame + ' at ' + time + ' s',
      '逐帧检查了 240 帧，仅 ' + frame + '（' + time + ' 秒）有变化。');
  }
  if (status === 'failed') msg.textContent = local(
    'Could not verify the sample. Try Chrome or Edge with VP9 and WebCodecs, or download the clips below.',
    '未能验证样例。请用支持 VP9 和 WebCodecs 的 Chrome 或 Edge 重试，也可以下载下方视频。');
}

function translate() {
  document.documentElement.lang = local('en', 'zh-CN');
  for (const el of copy) el.textContent = el.dataset[lang];
  $('language').textContent = local('中文','EN');
  $('language').setAttribute('aria-label', local('Switch to Chinese', '切换到英文'));
  $('prev').setAttribute('aria-label', local('Previous frame', '上一帧'));
  $('next').setAttribute('aria-label', local('Next frame', '下一帧'));
  $('seek').setAttribute('aria-label', local('Frame number', '帧号'));
  if (playing) $('play').textContent = local('Pause','暂停');
  feedback();
}

function display(i) {
  index = Math.min(239, Math.max(0, i));
  $('seek').value = index;
  $('counter').textContent = '#' + index;
  $('time').textContent = (index / fps).toFixed(3) + ' s';
}
function jump(i) {
  generation++;
  playing = false;
  $('play').textContent = local('Play','播放');
  display(i);
  for (const video of videos) {
    video.pause();
    video.currentTime = (index + .5) / fps;
  }
}

$('language').onclick = () => {
  lang = local('zh','en');
  try { localStorage.setItem('twinpeek-lang', lang); } catch {}
  translate();
};
$('prev').onclick = () => jump(index - 1);
$('next').onclick = () => jump(index + 1);
$('peak').onclick = () => jump(expectedFrame);
$('seek').oninput = e => jump(+e.target.value);
$('play').onclick = async () => {
  if (playing) return jump(index);
  if (index === 239 || index === expectedFrame) jump(0);
  const ticket = ++generation;
  playing = true;
  $('play').textContent = local('Pause','暂停');
  try {
    await Promise.all(videos.map(video => video.play()));
    function tick() {
      if (ticket !== generation) return;
      if (videos.some(v => v.ended)) return jump(239);
      display(Math.floor(videos[0].currentTime * fps));
      requestAnimationFrame(tick);
    }
    tick();
  } catch {
    if (ticket === generation) jump(index);
  }
};

$('verify').onclick = async () => {
  jump(index);
  $('verify').disabled = true;
  status = 'sampling';
  preview = null;
  fraction = 0;
  feedback();
  const onProgress = value => { fraction = value; feedback(); };
  try {
    ({result: preview} = await compare(files, {onProgress}));
  } catch (error) {
    console.warn(error);
  }
  status = 'working';
  fraction = 0;
  feedback();
  try {
    ({result} = await compare(files, {exact:true, onProgress}));
    if (!result.coverage.fullInputs || result.coverage.framesCompared !== 240 ||
        result.changedFrames !== 1 || result.firstChangedFrame !== expectedFrame) {
      throw new Error('The result did not reproduce the expected single-frame change');
    }
    jump(result.firstChangedFrame);
    status = 'found';
  } catch (error) {
    console.warn(error);
    status = 'failed';
  } finally {
    $('verify').disabled = false;
    feedback();
  }
};

translate();
Promise.all(videos.map((video, i) => new Promise((resolve, reject) => {
  video.onloadeddata = resolve;
  video.onerror = reject;
  video.src = URL.createObjectURL(files[i]);
}))).then(() => {
  jump(expectedFrame);
  for (const el of document.querySelectorAll('button, input')) el.disabled = false;
  status = 'ready';
  feedback();
}).catch(() => {
  status = 'failed';
  feedback();
});
