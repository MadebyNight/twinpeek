#!/usr/bin/env node
// Browser smoke test for the built, self-contained file. No dev server or
// network is needed, including when the exported HTML is reopened.
import assert from 'node:assert/strict';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const builtPage = path.join(root, 'dist', 'index.html');
const cacheRoot = path.join(tmpdir(), 'twinpeek');
assert.ok(existsSync(builtPage), 'Run npm run build before npm run test:e2e');
await mkdir(cacheRoot, { recursive: true });
const tempDir = await mkdtemp(path.join(cacheRoot, 'e2e-'));
let browser;

function assertNoErrors(errors, requests) {
  assert.deepEqual(errors, [], 'Page errors occurred');
  assert.deepEqual(requests, [], 'Unexpected external requests occurred');
}

async function readDownload(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function exportDownload(page, selector) {
  await page.locator('#export').click();
  await page.locator('#menu').waitFor({ state: 'visible' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(selector).click(),
  ]);
  return download;
}

async function openDamagedReport(context, originalHtml, name, mutate, errors) {
  const match = originalHtml.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'Offline report contains its own media state');
  const data = JSON.parse(match[1]);
  assert.ok(data.items.every(item => item.snapshot?.startsWith('data:image/png;base64,')),
    'Both video snapshots are embedded as PNGs');
  mutate(data);
  const altered = originalHtml.replace(match[0],
    `<script id="data" type="application/json">${JSON.stringify(data)}</script>`);
  const file = path.join(tempDir, name);
  await writeFile(file, altered);
  const viewer = await context.newPage();
  viewer.on('pageerror', error => errors.push(error.message));
  await viewer.goto(pathToFileURL(file).href);
  return viewer;
}

async function pairOfPngs(page) {
  const images = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const draw = color => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 48, 32);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 4, 7, 7);
      return canvas.toDataURL('image/png').split(',')[1];
    };
    return [draw('#ff5648'), draw('#2eaeef')];
  });
  await page.locator('#picker').setInputFiles(images.map((base64, index) => ({
    name: index ? 'after.png' : 'before.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  })));
  await page.locator('#files').getByText('before.png').waitFor({ state: 'visible' });
  await page.locator('#files').getByText('after.png').waitFor({ state: 'visible' });
}

async function pairOfVideos(page) {
  // MediaRecorder commonly writes WebM with an infinite/unknown duration.
  // Generate it in memory, then dispatch the same change event as the picker.
  await page.evaluate(async () => {
    async function record(first, second) {
      const canvas = document.createElement('canvas');
      canvas.width = 80;
      canvas.height = 45;
      const ctx = canvas.getContext('2d');
      const chunks = [];
      const recorder = new MediaRecorder(canvas.captureStream(12), {
        mimeType: 'video/webm',
      });
      recorder.addEventListener('dataavailable', event => {
        if (event.data.size) chunks.push(event.data);
      });
      recorder.start();
      for (let index = 0; index < 17; index++) {
        ctx.fillStyle = index < 8 ? first : second;
        ctx.fillRect(0, 0, 80, 45);
        ctx.fillStyle = '#fff';
        ctx.fillRect((index * 4) % 65, 6, 9, 9);
        await new Promise(resolve => setTimeout(resolve, 85));
      }
      recorder.stop();
      await new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
      return new Blob(chunks, { type: 'video/webm' });
    }
    const [a, b] = await Promise.all([
      record('#f05442', '#ffa548'),
      record('#256fca', '#41d9bc'),
    ]);
    const data = new DataTransfer();
    data.items.add(new File([a], 'before.webm', { type: 'video/webm' }));
    data.items.add(new File([b], 'after.webm', { type: 'video/webm' }));
    const picker = document.querySelector('#picker');
    picker.files = data.files;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#files').getByText('before.webm').waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('#files').getByText('after.webm').waitFor({ state: 'visible', timeout: 15000 });
}

try {
  const browserPath = chromium.executablePath();
  browser = await chromium.launch(existsSync(browserPath)
    ? { headless: true }
    : { channel: 'chrome', headless: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const externalRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route(/^https?:\/\//, route => {
    externalRequests.push(route.request().url());
    return route.abort();
  });
  await page.goto(pathToFileURL(builtPage).href);
  await page.locator('#view').waitFor({ state: 'visible' });

  // The built file opens offline with a live two-source illustrated demo.
  assert.ok(await page.locator('#examples').isHidden(), 'The single-file editor has no sibling pages');
  const canvas = page.locator('#view');
  await page.waitForFunction(() => {
    const c = document.querySelector('#view');
    const pixel = c.getContext('2d').getImageData(200, 200, 1, 1).data;
    return pixel[3] > 0;
  });
  const demoColors = await canvas.evaluate(element => {
    const { width, height } = element;
    const pixels = element.getContext('2d').getImageData(0, 0, width, height).data;
    const colors = new Set();
    for (let y = 70; y < height; y += 91) {
      for (let x = 70; x < width; x += 101) {
        const i = (y * width + x) * 4;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      }
    }
    return colors.size;
  });
  assert.ok(demoColors > 10, `Illustrated demo should contain many visible colors: ${demoColors}`);
  const firstDemoFrame = await canvas.evaluate(element => element.toDataURL());
  await page.locator('[data-mode="side"]').click();
  assert.equal(await page.locator('[data-mode="side"]').getAttribute('aria-pressed'), 'true');
  const sideFrame = await canvas.evaluate(element => element.toDataURL());
  assert.notEqual(firstDemoFrame, sideFrame, 'Demo A/B should render differently across view modes');
  await page.locator('[data-mode="wipe"]').click();
  const divider = page.locator('#divider');
  const screen = await page.locator('#screen').boundingBox();
  const handle = await divider.boundingBox();
  assert.ok(screen && handle, 'Wipe divider should be visible');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(screen.x + screen.width * 0.77, screen.y + screen.height / 2, { steps: 6 });
  await page.mouse.up();
  const reveal = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(reveal > 55 && reveal <= 100, `Divider did not move: ${reveal}`);
  const draggedFrame = await canvas.evaluate(element => element.toDataURL());
  assert.notEqual(firstDemoFrame, draggedFrame, 'Wipe drag should reveal a different scene');
  const png = await readDownload(await exportDownload(page, '#png'));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

  await page.locator('#glitch').click();
  await page.waitForFunction(() => {
    const t = Number(document.querySelector('#seek').value);
    return t >= 3.2 && t < 3.6;
  });
  assert.ok(await page.locator('#summary').isVisible(), 'Found 400 ms glitch');
  assert.ok(await page.locator('#peak').isVisible(), 'A sampled difference should have a peak');

  // User-provided image files load and produce a portable HTML comparison.
  await pairOfPngs(page);
  const report = await exportDownload(page, '#report');
  const reportPath = path.join(tempDir, 'comparison.html');
  await pipeline(await report.createReadStream(), createWriteStream(reportPath));
  const html = await readFile(reportPath, 'utf8');
  assert.ok(!html.includes('"snapshot":'), 'Stills already embed the original image');
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /before\.png/);
  assert.match(html, /after\.png/);
  const offlineReport = await context.newPage();
  offlineReport.on('pageerror', error => errors.push(error.message));
  await offlineReport.goto(pathToFileURL(reportPath).href);
  await offlineReport.locator('#a img').waitFor({ state: 'visible' });
  await offlineReport.locator('#b img').waitFor({ state: 'visible' });
  await offlineReport.close();

  // Real browser-recorded clips exercise duration discovery, playback,
  // offset, and the complete scan-to-summary interaction.
  await pairOfVideos(page);
  await page.waitForFunction(() => Number(document.querySelector('#seek').max) > 0.7);
  const beforePlay = Number(await page.locator('#seek').inputValue());
  await page.locator('#play').click();
  await page.waitForFunction(previous =>
    Number(document.querySelector('#seek').value) > previous + 0.12,
  beforePlay, { timeout: 5000 });
  await page.locator('#play').click();
  await page.locator('#offset').fill('0.15');
  await page.locator('#offset').dispatchEvent('change');
  assert.ok(Math.abs(Number(await page.locator('#offset').inputValue()) - 0.15) < 0.01);
  await page.locator('#scan').click();
  await page.locator('#summary').waitFor({ state: 'visible', timeout: 75000 });
  const movie = await exportDownload(page, '#report');
  const moviePath = path.join(tempDir, 'video-report.html');
  await movie.saveAs(moviePath);
  const viewer = await context.newPage();
  viewer.on('pageerror', error => errors.push(error.message));
  await viewer.goto(pathToFileURL(moviePath).href);
  await viewer.waitForFunction(() => {
    const [a,b] = document.querySelectorAll('video');
    return document.getElementById('stage').dataset.state === 'ready' &&
      a?.readyState >= 2 && b?.readyState >= 2 &&
      Math.abs(b.currentTime - a.currentTime - .15) < .04;
  }, undefined, { timeout: 8000 });
  assert.equal(await viewer.locator('#stage').getAttribute('data-state'), 'ready');
  assert.ok(await viewer.locator('#status').isHidden(), 'Healthy videos need no fallback notice');
  await viewer.locator('#play').click();
  await viewer.waitForFunction(() => document.querySelector('video').currentTime > .4);
  // Some decoders display the initial frame and only fail during playback.
  const exported = await viewer.evaluate(() => {
    const { items } = JSON.parse(document.querySelector('#data').textContent);
    const video = document.querySelector('#b video');
    video.src = 'data:video/webm;base64,AQID';
    video.load();
    return items.map(item => item.snapshotTime);
  });
  assert.ok(Math.abs(exported[1] - exported[0] - .15) < .001);
  await viewer.locator('#stage[data-state="snapshot"]').waitFor();
  assert.equal(await viewer.locator('#clock').textContent(), exported[0].toFixed(3) + ' s');
  assert.ok(await viewer.locator('#play').isDisabled());
  assert.equal(await viewer.locator('video').count(), 0);
  await viewer.close();

  // A video can decode in the editor yet fail on another machine when this
  // self-contained report is reopened. Both sides must stop at the same saved
  // moment and show the exported stills instead of implying a live comparison.
  const movieHtml = await readFile(moviePath, 'utf8');
  for (const broken of [[1], [0], [0, 1]]) {
    const failed = await openDamagedReport(context, movieHtml,
      `broken-${broken.join('-')}.html`, data => {
        for (const i of broken) data.items[i].url = 'data:video/webm;base64,AQID';
      }, errors);
    await failed.waitForFunction(() => document.querySelector('#stage').dataset.state === 'snapshot');
    assert.ok(await failed.locator('#status').isVisible(), 'Decoder error must be explained');
    assert.ok(await failed.locator('#play').isDisabled());
    assert.ok(await failed.locator('#seek').isDisabled());
    assert.deepEqual(await failed.locator('#stage .layer img').evaluateAll(images => images.map(img =>
      img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)), [true, true],
    'Both saved frames must be drawable when one decoder fails');
    const clockBefore = await failed.locator('#clock').textContent();
    await failed.locator('#mode').selectOption('side');
    assert.ok(await failed.locator('#a img').isVisible());
    assert.ok(await failed.locator('#b img').isVisible());
    await failed.keyboard.press('ArrowRight');
    assert.equal(await failed.locator('#clock').textContent(), clockBefore,
      'A static frame must not advance the playback clock');
    await failed.close();
  }
  for (const damage of ['missing', 'invalid']) {
    const failed = await openDamagedReport(context, movieHtml,
      `missing-frame-${damage}.html`, data => {
        data.items[0].url = 'data:video/webm;base64,AQID';
        if (damage === 'missing') delete data.items[0].snapshot;
        else data.items[0].snapshot = 'data:image/png;base64,AQID';
      }, errors);
    await failed.waitForFunction(() => document.querySelector('#stage').dataset.state === 'unavailable');
    assert.ok(await failed.locator('#status').isVisible(), 'Missing still must be explained');
    assert.ok(await failed.locator('#play').isDisabled());
    assert.ok(await failed.locator('#seek').isDisabled());
    await failed.close();
  }
  // The ordinary editor must not send users to 0 s when all samples match.
  await page.locator('#picker').setInputFiles(['A-original.webm', 'B-checkout.webm'].map(
    name => path.join(root, 'assets', 'one-frame', name)));
  await page.locator('#files').getByText('B-checkout.webm').waitFor();
  await page.locator('#scan').click();
  await page.locator('#summary').waitFor({ state: 'visible', timeout: 75000 });
  assert.ok(await page.locator('#peak').isHidden(), 'No sampled difference, no peak to visit');
  if (await page.locator('html').getAttribute('lang') !== 'en') await page.locator('#locale').click();
  const note = page.locator('#quick-note');
  assert.match(await note.innerText(), /No difference.*72 samples.*Compare every frame/);
  await page.locator('#locale').click();
  assert.match(await note.innerText(), /72.*未发现差异.*比较每一帧/);
  await page.locator('#exact').click();
  await page.locator('#precision-result').waitFor({ state: 'visible', timeout: 60000 });
  assert.match(await page.locator('#precision-detail').innerText(), /#101\b/);
  assert.ok(await page.locator('#precision-peak').isVisible());
  assert.ok(await page.locator('#peak').isHidden());
  assert.match(await note.innerText(), /72.*未发现差异.*逐帧比较.*#101/);
  await page.locator('#precision-peak').click();
  await page.locator('#diffbounds').waitFor({state:'visible'});
  assert.equal(Math.floor(Number(await page.locator('#seek').inputValue()) * 30), 101);
  await page.locator('#later').click();
  assert.ok(await page.locator('#summary').isHidden());
  assert.doesNotMatch(await note.innerText(), /72/);
  await page.locator('#locale').click();
  // Two identical inputs have no exact peak either.
  await page.locator('#picker').setInputFiles(Array(2).fill(path.join(root, 'assets', 'one-frame.png')));
  await page.locator('#quick').waitFor({state:'hidden'});
  await page.locator('#exact').click();
  await page.locator('#precision-result').waitFor({state:'visible'});
  assert.match(await page.locator('#precision-verdict').innerText(), /No difference found/);
  assert.doesNotMatch(await page.locator('#precision-detail').innerText(), /Peak/);
  assert.ok(await page.locator('#precision-peak').isHidden());
  // The public demo contains the same VP9 files as the one-frame sample ZIP.
  const demo = await context.newPage();
  demo.on('pageerror', error => errors.push(error.message));
  await demo.goto(pathToFileURL(path.join(root, 'dist', 'one-frame', 'index.html')).href);
  await demo.waitForFunction(() => !document.querySelector('#verify').disabled);
  if (await demo.locator('html').getAttribute('lang') === 'zh-CN') await demo.locator('#language').click();
  assert.equal(await demo.locator('.open').evaluate(a => a.href), pathToFileURL(builtPage).href);
  // Check decoded pixels, not just the counter. The center of the button is
  // dark teal in both clips, except where B's orange alert covers it.
  async function checkButton(frame, covered) {
    await demo.waitForFunction(i => [...document.querySelectorAll('video')].every(v =>
      v.readyState >= 2 && !v.seeking && Math.floor(v.currentTime * 30) === i), frame);
    const [a, b] = await demo.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
      return [...document.querySelectorAll('video')].map(video => {
        ctx.drawImage(video, 480, 481, 10, 10, 0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data[0];
      });
    });
    assert.ok(a < 90 && (covered ? b > 180 : b < 90), 'Unexpected button at #' + frame + ' (' + [a,b] + ')');
  }
  await demo.locator('#prev').click();
  assert.equal(await demo.locator('#counter').textContent(), '#100');
  await checkButton(100, false);
  await demo.locator('#verify').click();
  await demo.locator('#outcome[data-state="found"]').waitFor({timeout:60000});
  assert.match(await demo.locator('#outcome').textContent(), /72 samples.*missed.*#101.*3\.367/);
  await checkButton(101, true);
  await demo.locator('#language').click();
  assert.match(await demo.locator('#outcome').textContent(), /72.*未发现差异.*#101.*3\.367/);
  await demo.locator('#next').click();
  assert.equal(await demo.locator('#counter').textContent(), '#102');
  await checkButton(102, false);
  await demo.locator('#peak').click();
  assert.equal(await demo.locator('#counter').textContent(), '#101');
  await demo.setViewportSize({width:390,height:844});
  assert.equal(await demo.evaluate(() => document.documentElement.scrollWidth), 390);
  await demo.close();
  // Serve the two built documents under the Pages subpath without network access.
  const entry = await context.newPage();
  entry.on('pageerror', error => errors.push(error.message));
  const home = 'https://example.test/twinpeek/';
  await entry.route(home, route => route.fulfill({path:builtPage}));
  await entry.route(home + 'one-frame/', route => route.fulfill({path:path.join(root, 'dist', 'one-frame', 'index.html')}));
  await entry.goto(home);
  for (const [width, height] of [[1366, 768], [320, 640], [390, 844]]) {
    await entry.setViewportSize({width, height});
    assert.equal(await entry.evaluate(() => document.documentElement.scrollWidth), width);
    const box = await entry.locator('#one-frame').boundingBox();
    assert.ok(box && box.y + box.height <= height, 'Demo link should be visible before scrolling');
  }
  await entry.locator('#locale').click();
  const language = await entry.locator('html').getAttribute('lang');
  await entry.locator('#one-frame').click();
  await entry.waitForURL(home + 'one-frame/');
  await entry.waitForFunction(() => !document.querySelector('#verify').disabled);
  assert.equal(await entry.locator('html').getAttribute('lang'), language);
  await entry.locator('.open').click();
  await entry.waitForURL(home);
  await pairOfPngs(entry);
  assert.ok(await entry.locator('#examples').isHidden(), 'Real inputs replace demo shortcuts');
  await entry.close();
  assertNoErrors(errors, externalRequests);
  console.log('Browser test passed: modes, drag, PNG, offline report, videos, offset, scan, one-frame test and Pages navigation.');
} finally {
  await browser?.close();
  const relative = path.relative(cacheRoot, tempDir);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    await rm(tempDir, { recursive: true, force: true });
  }
}
