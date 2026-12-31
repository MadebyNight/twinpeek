#!/usr/bin/env node
// Offline, generated-media regression test for exact video comparison.
// Run after `npm run build`: node scripts/precision-test.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const built = path.join(root, 'dist', 'index.html');
assert.ok(existsSync(built), 'Build first with npm run build');

async function command(program, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(program, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let errorText = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { errorText = (errorText + chunk).slice(-4000); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`${program} exited ${code}: ${errorText}`)));
  });
}

const temp = await mkdtemp(path.join(tmpdir(), 'twinpeek-precision-'));
let browser;
const output = [];
const target = name => path.join(temp, name + '.webm');
const encode = [
  '-an', '-c:v', 'libvpx-vp9', '-lossless', '1', '-threads', '2',
  '-row-mt', '1', '-pix_fmt', 'yuv420p', '-f', 'webm', '-y',
];

async function video(name, source, filters = [], frames, size = '320x180', fps = 30) {
  const args = ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    `${source}${source.includes('=') ? ':' : '='}s=${size}:r=${fps}`, ...filters, '-frames:v', String(frames),
    ...encode, target(name)];
  await command('ffmpeg', args);
  return target(name);
}

async function launchBrowser() {
  try { return await chromium.launch({ headless: true }); }
  catch (error) {
    const candidates = process.platform === 'win32'
      ? ['C:/Program Files/Google/Chrome/Application/chrome.exe',
         'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    for (const executablePath of candidates) {
      if (!existsSync(executablePath)) continue;
      try { return await chromium.launch({ headless: true, executablePath }); }
      catch { /* Try another locally installed browser. */ }
    }
    throw error;
  }
}

async function compare(page, a, b, options = {}, inspectPng = false) {
  const input = page.locator('#precision-input');
  await input.setInputFiles(await Promise.all([a, b].map(async file => ({
    name: path.basename(file), mimeType: 'video/webm', buffer: await readFile(file),
  }))));
  return page.evaluate(async ({ options, inspectPng }) => {
    const files = [...document.querySelector('#precision-input').files];
    const output = await window.TwinPeek.compare(files, options);
    let png = null;
    if (inspectPng) {
      assertPng(output.png);
      const bitmap = await createImageBitmap(output.png);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      png = { width: bitmap.width, height: bitmap.height,
        corner: [...ctx.getImageData(0, 0, 1, 1).data],
        center: [...ctx.getImageData(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2), 1, 1).data] };
      bitmap.close();
    }
    let savedFrames;
    if (options.report) {
      const html = new DOMParser().parseFromString(await output.report.text(), 'text/html');
      const { items } = JSON.parse(html.getElementById('data').textContent);
      savedFrames = await Promise.all(items.map(async ({ snapshot, snapshotTime }) => {
        const frame = new Image();
        frame.src = snapshot;
        await frame.decode();
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.drawImage(frame, 0, 0);
        return { time: snapshotTime, width: frame.naturalWidth, height: frame.naturalHeight,
          red: ctx.getImageData(0, 0, 1, 1).data[0] };
      }));
      if (!options.png && output.png) throw new Error('A report alone should not create a separate PNG');
    }
    return { result: output.result, png, savedFrames };
    function assertPng(blob) { if (!(blob instanceof Blob) || !blob.size) throw new Error('Expected a nonempty PNG Blob'); }
  }, { options, inspectPng });
}

async function rejection(page, a, b, options, matcher) {
  const input = page.locator('#precision-input');
  await input.setInputFiles(await Promise.all([a, b].map(async file => ({
    name: path.basename(file), mimeType: 'video/webm', buffer: await readFile(file),
  }))));
  const message = await page.evaluate(async options => {
    try {
      await window.TwinPeek.compare([...document.querySelector('#precision-input').files], options);
      return null;
    } catch (error) { return `${error.name}: ${error.message}`; }
  }, options);
  assert.match(message || 'No rejection', matcher);
  return message;
}

function exactCoverage(result, { width, height, frames }) {
  assert.equal(result.coverage?.strategy, 'exact');
  assert.equal(result.coverage?.complete, true);
  assert.equal(result.coverage?.width, width);
  assert.equal(result.coverage?.height, height);
  assert.equal(result.coverage?.framesCompared, frames);
  assert.equal(result.quality?.perfect, result.changed === false);
}

try {
  // The one-minute clip defeats a sparse 60–100 point preview scan.
  const black60 = await video('black60', 'color=c=black', [], 1800);
  const flash60 = await video('flash60', 'color=c=black',
    ['-vf', "drawbox=x=0:y=0:w=iw:h=ih:t=fill:color=white:enable='between(n,165,176)'"], 1800);
  const black4 = await video('black4', 'color=c=black', [], 120);
  const flash4 = await video('flash4', 'color=c=black',
    ['-vf', "drawbox=x=0:y=0:w=iw:h=ih:t=fill:color=white:enable='eq(n,37)'"], 120);
  const stripesA = await video('stripes-a', 'color=c=black',
    ['-vf', "geq=lum='16+219*mod(X,2)':cb=128:cr=128"], 30, '1920x1080');
  const stripesB = await video('stripes-b', 'color=c=black',
    ['-vf', "geq=lum='16+219*mod(X+1,2)':cb=128:cr=128"], 30, '1920x1080');
  const testsrc = await video('testsrc', 'testsrc2', [], 180);
  const delayed = await video('testsrc-delay', 'testsrc2',
    ['-vf', 'tpad=start_mode=clone:start_duration=0.033333333,trim=duration=6,setpts=PTS-STARTPTS'], 180);
  const differentSize = await video('different-size', 'color=c=black', [], 30, '160x90');
  const differentFps = await video('different-fps', 'color=c=black', [], 24, '320x180', 24);
  const gapped = await video('gapped', 'color=c=black',
    ['-vf', "select='not(eq(n,38))'", '-fps_mode', 'vfr'], 119);
  const dark = await video('dark', 'color=c=black', [], 8, '3840x2160');
  const dot = await video('dot', 'color=c=black',
    ['-vf', "drawbox=x=1234:y=1111:w=1:h=1:t=fill:c=white:enable='eq(n,6)'"], 8, '3840x2160');

  browser = await launchBrowser();
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(120000);
  await page.goto(pathToFileURL(built).href);
  await page.waitForFunction(() => typeof window.TwinPeek?.compare === 'function');
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'precision-input';
    input.type = 'file';
    input.multiple = true;
    input.hidden = true;
    document.body.append(input);
  });

  const noChange = (await compare(page, black4, black4, { exact: true })).result;
  exactCoverage(noChange, { width: 320, height: 180, frames: 120 });
  assert.equal(noChange.changed, false);
  assert.equal(noChange.firstChangedFrame, null);
  assert.equal(noChange.quality.psnrDb, null);
  output.push(['no change', noChange]);

  const preview = (await compare(page, black60, flash60)).result;
  assert.equal(preview.coverage?.complete, false);
  output.push(['preview incomplete coverage', preview]);

  const long = (await compare(page, black60, flash60, { exact: true })).result;
  exactCoverage(long, { width: 320, height: 180, frames: 1800 });
  assert.equal(long.firstChangedFrame, 165);
  assert.equal(long.changedFrames, 12);
  assert.ok(long.peakFrame >= 165 && long.peakFrame <= 176);
  assert.ok(Math.abs(long.firstChangedTime - 165 / 30) < 1 / 30);
  output.push(['one-minute 12-frame flash', long]);

  const single = await compare(page, black4, flash4, { exact: true, report: true, png: true, mode: 'diff' }, true);
  exactCoverage(single.result, { width: 320, height: 180, frames: 120 });
  assert.equal(single.result.firstChangedFrame, 37);
  assert.equal(single.result.peakFrame, 37);
  assert.equal(single.result.suggestedOffset, null);
  assert.equal(single.result.changedFrames, 1);
  assert.deepEqual(single.result.peakBounds, { x: 0, y: 0, width: 320, height: 180 });
  assert.equal(single.result.peakChangedPixels, 320 * 180);
  assert.equal(single.png.width, 320);
  assert.equal(single.png.height, 180);
  assert.ok(single.png.center[0] > 200, 'Native diff PNG should show the white flash');
  assert.ok(single.savedFrames.every(f => f.time === 37 / 30 && f.width === 320 && f.height === 180));
  assert.ok(single.savedFrames[0].red < 5 && single.savedFrames[1].red > 250,
    'Saved pair must contain the flash, not a neighbouring black frame or the composite');
  output.push(['frame-37 flash and native diff PNG', single]);
  const other = await compare(page, black4, flash4,
    { exact: true, at: 0.05, png: true, report: true, threshold: 1 }, true);
  assert.equal(other.result.frameIndex, 1);
  assert.equal(other.result.frameTime, 1 / 30);
  assert.equal(other.result.peakFrame, 37);
  assert.equal(other.result.firstChangedFrame, null);
  assert.equal(other.result.changed, false);
  assert.equal(other.result.quality.perfect, false);
  assert.equal(other.png.center[0], 0);
  assert.ok(other.savedFrames.every(f => f.time === 1 / 30 && f.red < 5));
  const offsetReport = await compare(page, black4, flash4,
    { exact: true, offset: 1 / 30, report: true });
  assert.equal(offsetReport.result.frameIndex, 36);
  assert.ok(offsetReport.savedFrames[0].red < 5 && offsetReport.savedFrames[1].red > 250);
  assert.ok(offsetReport.savedFrames.every((f, i) => Math.abs(f.time - (36 + i) / 30) < 1e-8));
  output.push(['saved report frames match peak, selected time and B offset', offsetReport.savedFrames]);
  output.push(['requested frame independent from threshold and peak', other]);

  const stripes = (await compare(page, stripesA, stripesB, { exact: true })).result;
  exactCoverage(stripes, { width: 1920, height: 1080, frames: 30 });
  assert.equal(stripes.changedFrames, 30);
  assert.equal(stripes.peakChangedPixels, 1920 * 1080);
  assert.ok(stripes.peakScore > .99);
  output.push(['1080p inverse one-pixel stripes', stripes]);
  const tiny = (await compare(page, dark, dot, { exact: true })).result;
  exactCoverage(tiny, { width: 3840, height: 2160, frames: 8 });
  assert.equal(tiny.firstChangedFrame, 6);
  assert.equal(tiny.changedFrames, 1);
  assert.equal(tiny.peakChangedPixels, 1);
  assert.deepEqual(tiny.peakBounds, { x: 1234, y: 1111, width: 1, height: 1 });
  output.push(['4K single pixel on one frame', tiny]);

  const shifted = (await compare(page, testsrc, delayed, { exact: true })).result;
  assert.ok(Math.abs(shifted.suggestedOffset - 1 / 30) < 1 / 60);
  output.push(['one-frame delay suggestion', shifted]);
  const aligned = (await compare(page, testsrc, delayed, { exact: true, offset: 1 / 30 })).result;
  assert.equal(aligned.changedFrames, 0);
  assert.equal(aligned.coverage.framesCompared, 179);
  assert.equal(aligned.coverage.fullInputs, false);
  const reversed = (await compare(page, delayed, testsrc, { exact: true, offset: -1 / 30 })).result;
  assert.equal(reversed.changedFrames, 0);
  assert.equal(reversed.coverage.startFrameA, 1);
  assert.equal(reversed.coverage.startFrameB, 0);
  output.push(['positive offset aligns', aligned]);
  const wrongSign = (await compare(page, testsrc, delayed, { exact: true, offset: -1 / 30 })).result;
  assert.ok(wrongSign.changedFrames > 0);
  output.push(['negative offset does not align', wrongSign]);

  output.push(['different size rejected', await rejection(page, black4, differentSize, { exact: true }, /dimension|size|resolution/i)]);
  output.push(['different fps rejected', await rejection(page, black4, differentFps, { exact: true }, /fps|frame.?rate/i)]);
  output.push(['timestamp gap rejected', await rejection(page, black4, gapped, { exact: true }, /timestamp|frame rate|duration/i)]);

  const cancelled = await page.evaluate(async () => {
    const controller = new AbortController();
    controller.abort();
    try {
      await window.TwinPeek.compare([...document.querySelector('#precision-input').files],
        { exact: true, signal: controller.signal });
      return null;
    } catch (error) { return `${error.name}: ${error.message}`; }
  });
  assert.match(cancelled || 'No rejection', /Abort|cancel/i);
  output.push(['pre-cancelled run', cancelled]);

  // Compare the exact same pair through all three agent interfaces.
  const cli = path.join(root, 'bin', 'twinpeek.mjs');
  const run = spawnSync(process.execPath, [cli, black4, flash4, '--exact', '--fail-on-change'],
    { encoding: 'utf8', timeout: 90000 });
  assert.equal(run.status, 1, run.stderr);
  const fromCli = JSON.parse(run.stdout);
  const cliReport = path.join(temp, 'precision-report.html');
  const reportRun = spawnSync(process.execPath,
    [cli, black4, flash4, '--exact', '--report', cliReport],
    { encoding: 'utf8', timeout: 90000 });
  assert.equal(reportRun.status, 0, reportRun.stderr);
  const reportHtml = await readFile(cliReport, 'utf8');
  const reportMatch = reportHtml.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(reportMatch, 'CLI report embeds TwinPeek state');
  const reportData = JSON.parse(reportMatch[1]);
  assert.ok(reportData.items.every(item => item.snapshot?.startsWith('data:image/png;base64,')),
    'CLI video report embeds both saved frames');
  assert.deepEqual(reportData.items.map(item => item.snapshotTime), [37 / 30, 37 / 30]);
  output.push(['CLI report embeds selected video frames', reportData.items.map(item => item.snapshotTime)]);
  const client = new Client({ name: 'twinpeek-precision', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'], stderr: 'pipe' }));
    const call = await client.callTool({ name: 'twinpeek_compare', arguments: { a: black4, b: flash4, exact: true } });
    assert.ok(!call.isError, call.content[0].text);
    for (const r of [fromCli, call.structuredContent]) {
      assert.deepEqual(r.coverage, single.result.coverage);
      assert.deepEqual(r.quality, single.result.quality);
      assert.equal(r.firstChangedFrame, 37);
      assert.equal(r.changedFrames, 1);
    }
    output.push(['CLI and MCP match the browser', fromCli.coverage]);
  } finally { await client.close(); }
  await command(process.execPath, [path.join(root, 'scripts', 'precision-ui-test.mjs'), black4, flash4]);
  output.push(['desktop and mobile UI, offset, cancellation', true]);

  console.log(JSON.stringify({ passed: output.map(([name]) => name), evidence: output }, null, 2));
} finally {
  if (browser) await browser.close();
  await rm(temp, { recursive: true, force: true });
}
