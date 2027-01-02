// Run after npm run build: node tests/regression.browser.mjs
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = await mkdtemp(path.join(tmpdir(), 'twinpeek-regression-'));
const reference = path.join(root, 'assets/one-frame/A-original.webm');
const candidate = path.join(root, 'assets/one-frame/B-checkout.webm');
const control = path.join(scratch, 'A-clean-control.webm');
await copyFile(reference, control);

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

async function downloadTo(page, trigger, target) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  await download.saveAs(target);
  return target;
}

async function setAnchor(dialog, index, frame) {
  const input = dialog.locator('.anchors-card input[type=number]').nth(index);
  await input.fill(String(frame));
  await input.dispatchEvent('change');
  assert.equal(await input.inputValue(), String(frame));
}

const browser = await launchBrowser();
const editor = await browser.newPage({
  viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true,
});
const pageErrors = [];
editor.on('pageerror', error => pageErrors.push(error.message));
let report;
try {
  await editor.goto(pathToFileURL(path.join(root, 'dist/index.html')).href);
  assert.ok(await editor.locator('#sample').isVisible(), 'A new user can try the real sample');
  await editor.locator('#picker').setInputFiles([reference, candidate]);
  await editor.locator('#preflight-title').getByText('Ready for exact comparison').waitFor();
  await editor.locator('#mark-event').waitFor({ state: 'visible' });

  await editor.locator('#mark-event').click();
  const anchors = editor.locator('#anchors');
  await anchors.waitFor({ state: 'visible' });
  await anchors.locator('.anchors-name input').fill('checkout-ready');
  await setAnchor(anchors, 0, 100);
  await setAnchor(anchors, 1, 100);
  await anchors.locator('.anchors-length input').fill('3');
  await anchors.locator('.anchors-control summary').click();
  await anchors.locator('.anchors-pick input').setInputFiles(control);
  await anchors.locator('.anchors-control-status').getByText('Normal recording ready.').waitFor({ timeout: 30000 });
  await setAnchor(anchors, 2, 100);
  await anchors.locator('.anchors-apply').click();
  await anchors.waitFor({ state: 'detached' });
  assert.equal(await editor.locator('#window-start').inputValue(), '100');
  assert.equal(await editor.locator('#window-end').inputValue(), '103');
  assert.ok(await editor.locator('#event-summary').isVisible());

  await editor.locator('#exact').click();
  await editor.locator('#precision-result').waitFor({ state: 'visible', timeout: 60000 });
  const verdict = await editor.locator('#precision-verdict').innerText();
  const detail = await editor.locator('#precision-detail').innerText();
  assert.match(verdict, /difference|change/i);
  assert.match(detail, /#101\b/);
  assert.ok(await editor.locator('#review-track').isVisible(), 'Timeline shows measured scores');
  assert.ok(await editor.locator('#score-map').isVisible());
  const threshold = Number(await editor.locator('#threshold').inputValue());
  assert.ok(Number.isFinite(threshold) && threshold >= 0 && threshold < 1);

  const profilePath = path.join(scratch, 'event.json');
  await downloadTo(editor, () => editor.locator('#save-profile').click(), profilePath);
  const profile = JSON.parse(await readFile(profilePath, 'utf8'));
  assert.equal(profile.name, 'checkout-ready');
  assert.equal(profile.referenceFrame, 100);
  assert.equal(profile.candidateFrame, 100);
  assert.equal(profile.control.frame, 100);
  assert.equal(profile.frames, 3);
  assert.equal(profile.fps, 30);

  const reportPath = path.join(scratch, 'comparison.html');
  await downloadTo(editor, () => editor.locator('#save-report').click(), reportPath);
  report = await browser.newPage({ locale: 'en-US', acceptDownloads: true });
  report.on('pageerror', error => pageErrors.push(error.message));
  await report.goto(pathToFileURL(reportPath).href);
  const evidence = report.locator('#evidence');
  await evidence.waitFor({ state: 'visible', timeout: 30000 });
  assert.match(await evidence.innerText(), /checkout-ready/);
  const evidencePath = path.join(scratch, 'evidence.json');
  await downloadTo(report, () => evidence.getByRole('button', { name: /Save JSON/i }).click(), evidencePath);
  const measured = JSON.parse(await readFile(evidencePath, 'utf8'));
  assert.equal(measured.verdict, 'changed');
  assert.equal(measured.firstChangedFrame, 101);
  assert.equal(measured.changedFrames, 1);
  assert.equal(measured.coverage.scope, 'window');
  assert.equal(measured.coverage.startFrameA, 100);
  assert.equal(measured.coverage.framesCompared, 3);
  assert.equal(measured.profile.name, profile.name);
  assert.equal(measured.profile.candidateFrame, profile.candidateFrame);
  assert.equal(measured.threshold, threshold);
  assert.match(detail, new RegExp(`#${measured.firstChangedFrame}\\b`));
  assert.match(verdict, /difference|change/i);

  await report.locator('#stage[data-state=ready]').waitFor({ timeout: 15000 });
  await report.locator('#seek').evaluate(element => {
    element.value = String(100.5 / 240);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.match(await report.locator('#clock').innerText(), /#100\b/);
  await evidence.locator('section button').first().click();
  assert.match(await report.locator('#clock').innerText(), /#101\b/);
  await report.keyboard.press('ArrowLeft');
  assert.match(await report.locator('#clock').innerText(), /#100\b/);
  await report.keyboard.press('ArrowRight');
  assert.match(await report.locator('#clock').innerText(), /#101\b/);

  await editor.locator('#swap').click();
  assert.ok(await editor.locator('#event-summary').isHidden(), 'Swapping sources clears event calibration');
  assert.ok(await editor.locator('#precision-result').isHidden(), 'Swapping sources clears stale evidence');
  assert.ok(await editor.locator('#save-profile').isHidden());

  await editor.reload();
  await editor.locator('#sample').waitFor({ state: 'visible' });
  await editor.locator('#sample').click();
  await editor.locator('#precision-result').waitFor({ state: 'visible', timeout: 90000 });
  assert.match(await editor.locator('#precision-detail').innerText(), /#101\b/);
  assert.deepEqual(pageErrors, []);
  console.log('Regression workflow passed: event anchors, normal control, exact #101, report and JSON replay, keyboard, swap reset, built-in sample.');
} finally {
  await report?.close();
  await browser.close();
  if (path.dirname(scratch) === tmpdir()) await rm(scratch, { recursive: true, force: true });
}
