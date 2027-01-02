// Included only in exact video reports. All inputs are embedded data URLs.
import { BlobSource, Input, MP4, QTFF, WEBM, VideoSampleSink } from 'mediabunny';

window.twinPeekReplay = async function (items, coverage) {
  const inputs = [];
  const close = () => inputs.forEach(input => input.dispose());
  try {
    const sinks = await Promise.all(items.map(async item => {
      const bytes = atob(item.url.slice(item.url.indexOf(',') + 1));
      const buffer = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
      const input = new Input({formats:[MP4, QTFF, WEBM], source:new BlobSource(new Blob([buffer]))});
      inputs.push(input);
      return new VideoSampleSink(await input.getPrimaryVideoTrack());
    }));
    const frames = sinks.map(() => Object.assign(document.createElement('canvas'),
      {width:coverage.width, height:coverage.height}));
    // Serialize seeks and draw both sides together. Drop superseded positions.
    let pending, rendering = false;
    async function draw(index) {
      pending = index;
      if (rendering) return;
      rendering = true;
      try {
        while (pending != null) {
          const wanted = pending;
          pending = null;
          const lag = coverage.startFrameB - coverage.startFrameA;
          const samples = await Promise.allSettled(sinks.map((sink,i) =>
            sink.getSample((wanted + (i ? lag : 0) + .5) / coverage.fps)));
          try {
            if (pending != null && pending !== wanted) continue;
            if (samples.some(s => !s.value)) throw new Error('Could not decode embedded frames');
            samples.forEach(({value}, i) => {
              const canvas = frames[i];
              value.draw(canvas.getContext('2d'), 0, 0, canvas.width, canvas.height);
              canvas.dataset.frame = wanted + (i ? lag : 0);
            });
          } finally { samples.forEach(s => s.value?.close()); }
        }
      } finally { rendering = false; }
    }
    return {draw, frames, close};
  } catch (error) { close(); throw error; }
};
