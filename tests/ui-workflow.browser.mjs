// Run after npm run build: node tests/ui-workflow.browser.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch(existsSync(chromium.executablePath())
  ? { headless:true } : { channel:'chrome', headless:true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale:'en-US', acceptDownloads: true,
  permissions:['clipboard-write','clipboard-read'] });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(pathToFileURL(path.join(root, 'dist/index.html')).href);
  const assets = ['A-original.webm', 'B-checkout.webm'].map(name => path.join(root, 'assets/one-frame', name));
  await page.locator('#picker').setInputFiles(assets);
  await page.locator('#preflight-title').getByText('Ready for exact comparison').waitFor();
  assert.equal(await page.locator('#window-start').inputValue(), '0');
  assert.equal(await page.locator('#window-end').inputValue(), '240');
  await page.locator('#window-start').fill('100');
  await page.locator('#window-start').dispatchEvent('change');
  await page.locator('#window-end').fill('103');
  await page.locator('#window-end').dispatchEvent('change');
  await page.locator('#exact').click();
  await page.locator('#precision-result').waitFor({ state:'visible', timeout:60000 });
  assert.match(await page.locator('#precision-coverage').innerText(), /Selected range only/);
  assert.match(await page.locator('#precision-detail').innerText(), /#101\b/);
  assert.ok(await page.locator('#precision-findings').isVisible());
  await page.locator('#precision-copy').click();
  await page.locator('#toast').filter({hasText:'Evidence JSON copied.'}).waitFor();
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  assert.equal(copied.firstChangedFrame, 101);
  assert.equal(copied.coverage.framesCompared, 3);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {value:{async writeText(){ throw new Error('Denied'); }}});
  });
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.locator('#precision-copy').click()
  ]);
  assert.equal(download.suggestedFilename(), 'twinpeek-evidence.json');
  assert.deepEqual(JSON.parse(await readFile(await download.path(),'utf8')), copied);
  await page.screenshot({ path:path.join(tmpdir(), 'twinpeek-ui-workflow.png'), fullPage:true });
  await page.setViewportSize({ width:390, height:844 });
  assert.ok(await page.locator('#precision-verdict').isVisible());
  assert.ok(await page.locator('#precision-copy').isVisible());
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, 'No horizontal overflow on a narrow phone viewport');
  await page.screenshot({ path:path.join(tmpdir(), 'twinpeek-ui-workflow-mobile.png'), fullPage:true });
  await page.locator('#window-unit').selectOption('seconds');
  assert.equal(await page.locator('#window-start').inputValue(), '3.333333');
  await page.locator('#window-reset').click();
  assert.equal(await page.locator('#window-start').inputValue(), '0');
  assert.equal(await page.locator('#window-end').inputValue(), '8');
  assert.ok(await page.locator('#precision-result').isHidden(), 'Changing range clears stale evidence');
  assert.deepEqual(errors, []);
  console.log('UI workflow passed: preflight, frame window, verdict coverage, findings, evidence copy, time mapping.');
} catch (error) {
  console.error('Preflight title:', await page.locator('#preflight-title').textContent());
  console.error('Preflight detail:', await page.locator('#preflight-detail').textContent());
  console.error('Browser errors:', errors);
  throw error;
} finally {
  await browser.close();
}
