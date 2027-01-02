import { BlobSource, Input, MP4, QTFF, WEBM, VideoSampleSink } from 'mediabunny';

const LOAD_TIMEOUT_MS = 12000;
const SEEK_TIMEOUT_MS = 3500;
const FRAME_SECONDS = 1 / 30;

function abortError() {
  return new DOMException('Video seek was superseded', 'AbortError');
}

function mediaError(element, fallback) {
  return new Error(element.error?.message || fallback);
}

function untilEvent(element, success, failure, timeoutMs, ready) {
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let timer;
    function cleanup() {
      element.removeEventListener(success, onSuccess);
      element.removeEventListener(failure, onFailure);
      clearTimeout(timer);
    }
    function onSuccess() { cleanup(); resolve(); }
    function onFailure() { cleanup(); reject(mediaError(element, 'Unable to load media')); }
    element.addEventListener(success, onSuccess, { once: true });
    element.addEventListener(failure, onFailure, { once: true });
    timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out loading media'));
    }, timeoutMs);
  });
}

/**
 * Load a local File without uploading it. The returned HTML media element is
 * immediately usable by canvas.drawImage. Call dispose when replacing it.
 */
export async function openSource(file) {
  if (!(file instanceof Blob)) throw new TypeError('Expected an image or video File');
  const name = file.name || 'Untitled';
  const kind = /^video\//i.test(file.type) || /\.(mp4|webm|mov|m4v|ogv)$/i.test(name)
    ? 'video'
    : /^image\//i.test(file.type) || /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(name)
      ? 'image'
      : null;
  if (!kind) throw new TypeError('Choose an image or video file');
  const objectURL = URL.createObjectURL(file);
  const element = kind === 'video' ? document.createElement('video') : new Image();
  let disposed = false;
  const source = {
    file, name, kind, element, width: 0, height: 0,
    duration: kind === 'image' ? Infinity : NaN,
    dispose() {
      if (disposed) return;
      disposed = true;
      source._revision = (source._revision || 0) + 1;
      source._input?.dispose();
      source._seek?.cancel();
      if (kind === 'video') {
        element.pause();
        element.removeAttribute('src');
        element.load();
      } else element.removeAttribute('src');
      URL.revokeObjectURL(objectURL);
    },
  };
  try {
    if (kind === 'video') {
      element.muted = true;
      element.defaultMuted = true;
      element.playsInline = true;
      element.preload = 'auto';
      const loaded = untilEvent(element, 'loadedmetadata', 'error', LOAD_TIMEOUT_MS,
        () => element.readyState >= 1);
      element.src = objectURL;
      element.load();
      await loaded;
      source.width = element.videoWidth;
      source.height = element.videoHeight;
      if (!source.width || !source.height) throw new Error('Video has no drawable frames');
      let duration = element.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        // MediaRecorder WebM often lacks a Duration field. Seeking very far
        // makes Chromium discover its final timestamp from the last cluster.
        const seekable = element.seekable;
        if (seekable.length) duration = seekable.end(seekable.length - 1);
        if (!Number.isFinite(duration) || duration <= 0) {
          await seekSource(source, Number.MAX_SAFE_INTEGER);
          duration = element.duration || element.currentTime;
        }
      }
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new Error('Could not determine video duration');
      }
      source.duration = duration;
      if (element.currentTime > 0) await seekSource(source, 0);
      else await untilEvent(element, 'loadeddata', 'error', LOAD_TIMEOUT_MS,
        () => element.readyState >= 2);
    } else {
      const loaded = untilEvent(element, 'load', 'error', LOAD_TIMEOUT_MS,
        () => element.complete && element.naturalWidth > 0);
      element.src = objectURL;
      await loaded;
      if (element.decode) await element.decode();
      source.width = element.naturalWidth;
      source.height = element.naturalHeight;
      if (!source.width || !source.height) throw new Error('Image has no drawable pixels');
    }
    return source;
  } catch (error) {
    source.dispose();
    throw error;
  }
}

/**
 * Seek to an absolute time and wait until a drawable frame is available.
 * A newer call cancels an older pending call on the same source.
 */
export async function seekSource(source, time) {
  if (source.kind !== 'video') return;
  const video = source.element;
  if (!Number.isFinite(time) || time < 0) throw new RangeError('Invalid video time');
  const end = Number.isFinite(source.duration)
    ? Math.max(0, source.duration - 0.001)
    : Number.MAX_SAFE_INTEGER;
  const target = Math.min(time, end);
  source._seek?.cancel();
  const revision = source._revision = (source._revision || 0) + 1;
  // Some Playwright WebMs load their first frame, then native playback
  // fails on a later packet. The exact decoder can still read those frames.
  if (source._input || video.error) return decodePreview(source, target, revision);
  try {
    await nativeSeek(source, video, target);
  } catch (error) {
    if (error.name === 'AbortError' || !source.file || !Number.isFinite(source.duration)) throw error;
    await decodePreview(source, target, revision);
  }
}

async function decodePreview(source, target, revision) {
  if (!source._input) {
    source._input = new Input({formats:[MP4, QTFF, WEBM], source:new BlobSource(source.file)});
    source._sink = source._input.getPrimaryVideoTrack().then(track => {
      if (!track) throw new Error('No video track for frame preview');
      return new VideoSampleSink(track);
    });
  }
  const sink = await source._sink;
  if (source._revision !== revision) throw abortError();
  const sample = await sink.getSample(target);
  try {
    if (source._revision !== revision) throw abortError();
    if (!sample) throw new Error('No video sample at the requested time');
    const canvas = source.preview ??= Object.assign(document.createElement('canvas'),
      {width:source.width, height:source.height});
    sample.draw(canvas.getContext('2d'), 0, 0, canvas.width, canvas.height);
  } finally { sample?.close(); }
}

function nativeSeek(source, video, target) {
  return new Promise((resolve, reject) => {
    let finished = false;
    let timer;
    let frameCallbackId;
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      video.removeEventListener('loadeddata', onLoaded);
      clearTimeout(timer);
      if (frameCallbackId != null && video.cancelVideoFrameCallback) {
        video.cancelVideoFrameCallback(frameCallbackId);
      }
      if (source._seek === pending) source._seek = null;
    };
    const done = error => {
      if (finished) return;
      finished = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const pending = { cancel: () => done(abortError()) };
    const onError = () => done(mediaError(video, 'Video seeking failed'));
    const onLoaded = () => {
      if (!video.seeking && video.readyState >= 2) done();
    };
    const onSeeked = () => {
      if (video.readyState < 2) return;
      // seeked means the target frame is available. A video frame callback
      // can add certainty on browsers that support it, with a short fallback.
      if (video.requestVideoFrameCallback) {
        frameCallbackId = video.requestVideoFrameCallback(() => done());
        setTimeout(() => done(), 120);
      } else done();
    };
    source._seek = pending;
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);
    timer = setTimeout(() => done(new Error('Timed out seeking video')), SEEK_TIMEOUT_MS);
    try {
      if (Math.abs(video.currentTime - target) < 0.0005 && !video.seeking &&
          video.readyState >= 2) done();
      else video.currentTime = target;
    } catch (error) { done(error); }
  });
}

function dynamic(source) {
  return source?.kind === 'video' || source?.kind === 'demo';
}

export function rangeFor([a, b], offset = 0) {
  if (!dynamic(a) && !dynamic(b)) return { start: 0, end: 0 };
  if (!dynamic(a)) return { start: 0, end: b.duration };
  if (!dynamic(b)) return { start: 0, end: a.duration };
  const start = Math.max(0, -offset);
  return { start, end: Math.max(start, Math.min(a.duration, b.duration - offset)) };
}

export function clampOffset(sources, offset) {
  const [a, b] = sources;
  if (!dynamic(a) || !dynamic(b)) return 0;
  if (!Number.isFinite(offset)) return 0;
  const margin = Math.min(FRAME_SECONDS, a.duration / 2, b.duration / 2);
  return Math.max(-a.duration + margin, Math.min(b.duration - margin, offset));
}
