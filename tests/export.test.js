import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGif, makeReport } from '../src/export.js';

function media(name, type, bytes = [1, 2, 3]) {
  return { name, type, size: bytes.length, async arrayBuffer() { return Uint8Array.from(bytes).buffer; } };
}

test('GIF export produces a looping GIF from uniformly sized canvases', async () => {
  const fractions = [];
  const times = [];
  const canvas = {
    width: 2, height: 2,
    getContext() { return { getImageData() { return { data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]) }; } }; }
  };
  const blob = await makeGif({ duration: .25, render: async t => { times.push(t); return canvas; }, progress: n => fractions.push(n) });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(blob.type, 'image/gif');
  assert.equal(new TextDecoder().decode(bytes.slice(0, 6)), 'GIF89a');
  assert.equal(bytes.at(-1), 0x3b);
  assert.equal(times.length, 3);
  assert.ok(times.every(t => t < .25));
  assert.deepEqual(fractions, [1 / 3, 2 / 3, 1]);
});

test('GIF export honours cancellation', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(makeGif({ duration: 1, render: async () => ({}), signal: controller.signal }), { name: 'AbortError' });
});

test('offline report embeds both files and safely treats labels as text', async () => {
  const files = [media('first.png', 'image/png'), media('second.webp', 'image/webp', [4, 5])];
  const blob = await makeReport({ files, offset: -1.25, time: 3, split: .35, mode: 'diff', labels: ['Before </script><img src=x>', 'After & compare'] });
  const html = await blob.text();
  assert.match(blob.type, /^text\/html/);
  assert.match(html, /data:image\/png;base64,AQID/);
  assert.match(html, /data:image\/webp;base64,BAU=/);
  assert.ok(!html.includes('</script><img src=x>'));
  assert.match(html, /-1\.25/);
  assert.match(html, /"mode":"diff"/);
  assert.match(html, /View on GitHub/);
});

test('offline report rejects oversized media', async () => {
  const huge = { ...media('huge.mp4', 'video/mp4'), size: 101 * 1024 * 1024 };
  await assert.rejects(makeReport({ files: [huge, media('other.png', 'image/png')] }), /100 MB/);
});

test('offline report retains blend strength and accepts OGV video', async () => {
  const files = [media('sample.ogv', '', [1]), media('still.svg', 'image/svg+xml', [2])];
  const html = await (await makeReport({ files, mode: 'blend', blend: .23 })).text();
  assert.match(html, /"blend":0\.23/);
  assert.match(html, /data:video\/ogg;base64,AQ==/);
  assert.match(html, /id="blend"/);
  assert.match(html, /"mode":"blend"/);
});
