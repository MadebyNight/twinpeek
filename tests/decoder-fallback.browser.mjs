// Run after npm run build. Exercise the editor when native video seeking fails
// after metadata and the first frame have loaded.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const built = path.join(root, 'dist/index.html');
assert.ok(existsSync(built), 'Run npm run build before the decoder fallback test');
const scratch = await mkdtemp(path.join(tmpdir(), 'twinpeek-decoder-'));

async function launchBrowser() {
  const choices = existsSync(chromium.executablePath())
    ? [{ headless: true }, { channel: 'chrome', headless: true }, { channel: 'msedge', headless: true }]
    : [{ channel: 'chrome', headless: true }, { channel: 'msedge', headless: true }];
  const failures = [];
  for (const choice of choices) {
    try { return await chromium.launch(choice); }
    catch (error) { failures.push(error.message.split('\n')[0]); }
  }
  throw new Error('No Chromium, Chrome or Edge browser. ' + failures.join(' / '));
}

async function diffEnergy(page) {
  return page.locator('#view').evaluate(canvas => {
    const pixels = canvas.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
    }
    return sum;
  });
}

async function waitForEnergy(page, matches) {
  await page.waitForFunction(condition => {
    const canvas = document.querySelector('#view');
    const pixels = canvas.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
    }
    return condition === 'blank' ? sum === 0 : sum > 10000;
  }, matches, { timeout: 15000 });
}

const browser = await launchBrowser();
const page = await browser.newPage({ locale: 'en-US', acceptDownloads: true });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));
try {
  await page.goto(pathToFileURL(built).href);
  await page.locator('#picker').setInputFiles([
    path.join(root, 'assets/one-frame/A-original.webm'),
    path.join(root, 'assets/one-frame/B-checkout.webm')
  ]);
  await page.locator('#preflight-title').getByText('Ready for exact comparison').waitFor({ timeout: 30000 });

  // The current source elements are fully loaded. Leave their File data and
  // WebCodecs alone while making every subsequent native currentTime seek fail.
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    window.nativeSeekAttempts = 0;
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      get() { return descriptor.get.call(this); },
      set() {
        window.nativeSeekAttempts++;
        throw new Error('Simulated native video seek failure');
      },
    });
  });

  await page.locator('#window-start').fill('100');
  await page.locator('#window-start').dispatchEvent('change');
  await page.locator('#window-end').fill('103');
  await page.locator('#window-end').dispatchEvent('change');
  await page.locator('#exact').click();
  await page.locator('#precision-result').waitFor({ state: 'visible', timeout: 60000 });
  assert.match(await page.locator('#precision-detail').innerText(), /#101\b/);
  assert.ok(await page.locator('#review-track').isVisible(), 'Exact scores should provide frame navigation');
  await page.locator('[data-mode=diff]').click();
  await waitForEnergy(page, 'changed');
  const changedEnergy = await diffEnergy(page);

  const score = page.locator('#score-map');
  await score.focus();
  await score.press('Home');
  await waitForEnergy(page, 'blank');
  assert.equal(await score.getAttribute('aria-valuenow'), '100');
  const cleanEnergy = await diffEnergy(page);
  await score.press('ArrowRight');
  await waitForEnergy(page, 'changed');
  assert.equal(await score.getAttribute('aria-valuenow'), '101');
  assert.ok(await page.evaluate(() => window.nativeSeekAttempts) > 0,
    'The test must actually exercise native seek failure');
  assert.equal(cleanEnergy, 0, 'The normal preceding frame should have no differing pixels');
  assert.ok(changedEnergy > 10000, 'The one-frame overlay should be visible');

  // Show both originals at #101 so the two canvas halves can be compared
  // pixel-for-pixel with the exact-mode snapshots saved in the HTML report.
  await page.locator('[data-mode=side]').click();
  const reportPath = path.join(scratch, 'comparison.html');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-report').click(),
  ]);
  await download.saveAs(reportPath);
  const html = await readFile(reportPath, 'utf8');
  const match = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'The exported report must contain its local data');
  const data = JSON.parse(match[1]);
  assert.equal(data.evidence?.firstChangedFrame, 101);
  assert.equal(data.evidence?.frameIndex, 101);
  assert.ok(data.items.every(item => item.snapshot?.startsWith('data:image/png;base64,')));
  const pixels = await page.locator('#view').evaluate(async (canvas, snapshots) => {
    const images = await Promise.all(snapshots.map(url => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    })));
    const width = images[0].naturalWidth;
    const height = images[0].naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (canvas.width !== width * 2 || canvas.height !== height) {
      return { dimensions: [canvas.width, canvas.height, width, height] };
    }
    const mismatches = images.map((image, side) => {
      const expected = document.createElement('canvas');
      expected.width = width;
      expected.height = height;
      const expectedContext = expected.getContext('2d', { willReadFrequently: true });
      expectedContext.drawImage(image, 0, 0);
      const truth = expectedContext.getImageData(0, 0, width, height).data;
      const actual = context.getImageData(side * width, 0, width, height).data;
      let count = 0;
      for (let i = 0; i < truth.length; i++) if (truth[i] !== actual[i]) count++;
      return count;
    });
    return { dimensions: [canvas.width, canvas.height, width, height], mismatches };
  }, data.items.map(item => item.snapshot));
  assert.deepEqual(pixels.dimensions, [1920, 540, 960, 540]);
  assert.deepEqual(pixels.mismatches, [0, 0],
    'Both editor previews must equal the exact frame #101 PNGs in the saved report');
  const report = await browser.newPage({ offline:true });
  report.on('pageerror', error => pageErrors.push(error.message));
  await report.goto(pathToFileURL(reportPath).href);
  await report.locator('#stage[data-state=ready]').waitFor();
  await report.locator('#a video').evaluate(video => video.dispatchEvent(new Event('error')));
  await report.locator('#stage[data-decoder=webcodecs] #b canvas[data-frame="101"]').waitFor();
  await report.keyboard.press('ArrowLeft');
  await report.locator('#a canvas[data-frame="100"]').waitFor();
  await report.locator('#b canvas[data-frame="100"]').waitFor();
  await report.locator('#evidence section button').first().click();
  await report.locator('#b canvas[data-frame="101"]').waitFor();
  await report.close();
  assert.deepEqual(pageErrors, []);
  console.log('Decoder fallback passed: forced native seek failure, #100 clean, #101 changed, report snapshots match both previews.');
} finally {
  await browser.close();
  if (path.dirname(scratch) === tmpdir()) await rm(scratch, { recursive: true, force: true });
}
