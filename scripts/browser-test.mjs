#!/usr/bin/env node
// Browser smoke test for the built, self-contained file. No dev server or
// network is needed, including when the exported HTML is reopened.
import assert from 'node:assert/strict';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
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

  // User-provided image files load and produce a portable HTML comparison.
  await pairOfPngs(page);
  const report = await exportDownload(page, '#report');
  const reportPath = path.join(tempDir, 'comparison.html');
  await pipeline(await report.createReadStream(), createWriteStream(reportPath));
  const html = await readFile(reportPath, 'utf8');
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
    return a?.readyState >= 2 && b?.readyState >= 2 &&
      Math.abs(b.currentTime - a.currentTime - .15) < .04;
  }, undefined, { timeout: 8000 });
  await viewer.locator('#play').click();
  await viewer.waitForFunction(() => document.querySelector('video').currentTime > .4);
  await viewer.close();
  assertNoErrors(errors, externalRequests);
  console.log('Browser test passed: demo, modes, drag, PNG, offline report, videos, offset, scan.');
} finally {
  await browser?.close();
  const relative = path.relative(cacheRoot, tempDir);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    await rm(tempDir, { recursive: true, force: true });
  }
}
