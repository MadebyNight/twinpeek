#!/usr/bin/env node
// Local UI acceptance check. Pass two same-size video paths with one short
// changed frame, such as the synthetic base.mp4 and flash.mp4 fixtures.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [first, second] = process.argv.slice(2).map(file => path.resolve(file));
if (!first || !second || !existsSync(first) || !existsSync(second)) {
  throw new Error('Usage: node scripts/precision-ui-test.mjs base.mp4 flash.mp4');
}
const pageFile = path.resolve('dist/index.html');
if (!existsSync(pageFile)) throw new Error('Run npm run build first');
let browser;
try {
  const installed = existsSync(chromium.executablePath());
  browser = await chromium.launch(installed ? {headless:true} : {channel:'chrome',headless:true});
  const page = await browser.newPage({offline:true, serviceWorkers:'block', reducedMotion:'reduce', locale:'en-US'});
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(pageFile).href);
  await page.locator('#picker').setInputFiles([first, second]);
  await page.locator('#files').getByText(path.basename(first)).waitFor({state:'visible'});
  await page.locator('#files').getByText(path.basename(second)).waitFor({state:'visible'});
  const exact = page.locator('#exact');
  await exact.waitFor({state:'visible'});
  await page.waitForFunction(() => !document.querySelector('#exact').disabled);
  assert.equal(await exact.isEnabled(), true);
  await exact.click();
  await page.locator('#precision-result').waitFor({state:'visible'});
  const metrics = await page.locator('#precision-metrics').innerText();
  const details = await page.locator('#precision-detail').innerText();
  assert.match(metrics, /120/);
  assert.match(details, /#37\b/);
  await page.locator('#precision-peak').click();
  assert.equal(await page.locator('[data-mode="diff"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#diffbounds').isVisible(), true);
  await page.locator('#locale').click();
  assert.match(await page.locator('#precision-verdict').innerText(), /差异/);
  await page.locator('#offset').fill(String(1 / 30));
  await page.locator('#offset').dispatchEvent('change');
  assert.equal(await page.locator('#precision-result').isVisible(), false);
  await exact.click();
  await page.locator('#precision-result').waitFor({state:'visible'});
  const overlap = await page.locator('#precision-detail').innerText();
  assert.match(overlap, /A #0–#118 \/ 120 · B #1–#119 \/ 120/);
  await page.locator('#offset').fill('0.015');
  await page.locator('#offset').dispatchEvent('change');
  assert.equal(await exact.isDisabled(), true, 'Invalid offsets must be blocked before a scan');
  assert.match(await page.locator('#window-help').innerText(), /整帧重叠范围/);
  assert.equal(await page.locator('#precision-result').isVisible(), false);
  await page.locator('#offset').fill('0');
  await page.locator('#offset').dispatchEvent('change');
  await exact.click();
  await page.locator('#work').waitFor({state:'visible'});
  await page.locator('#cancel').click();
  await page.waitForFunction(() => document.querySelector('#precision-status').textContent.includes('取消'));
  assert.equal(await page.locator('#precision-result').isVisible(), false);
  const mobile = await browser.newPage({
    offline:true, serviceWorkers:'block', reducedMotion:'reduce',
    locale:'en-US', viewport:{width:390,height:844},
  });
  mobile.on('pageerror', error => errors.push(error.message));
  await mobile.goto(pathToFileURL(pageFile).href);
  await mobile.locator('#picker').setInputFiles([first, second]);
  await mobile.waitForFunction(() => !document.querySelector('#exact').disabled);
  const exactBox = await mobile.locator('#exact').boundingBox();
  assert.ok(exactBox && exactBox.x >= 0 && exactBox.x + exactBox.width <= 391);
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 2, `Mobile layout overflows by ${overflow}px`);
  await mobile.close();
  assert.deepEqual(errors, []);
  process.stdout.write(JSON.stringify({metrics,details,overlap,peakLocated:true,translated:true,errorAndCancel:true,mobileOverflow:overflow}) + '\n');
} finally {
  await browser?.close();
}
