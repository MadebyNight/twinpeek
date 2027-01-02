import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const browserPath = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const ffmpegAvailable = spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;

test('exact window preserves absolute indices, findings, coverage and verdict',
  { skip: !ffmpegAvailable || (!browserPath && process.platform === 'win32') }, async () => {
    const temp = await mkdtemp(path.join(tmpdir(), 'twinpeek-window-'));
    let browser;
    try {
      const paths = [path.join(temp, 'a.webm'), path.join(temp, 'b.webm')];
      for (let i = 0; i < 2; i++) {
        const filters = i ? ['-vf', "drawbox=x=0:y=0:w=iw:h=ih:t=fill:color=white:enable='between(n,2,3)'"] : [];
        const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
          'color=c=black:s=320x180:r=30', ...filters, '-frames:v', '5', '-an', '-c:v', 'libvpx-vp9',
          '-lossless', '1', '-threads', '2', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-f', 'webm',
          '-y', paths[i]], { windowsHide: true, encoding: 'utf8' });
        assert.equal(run.status, 0, run.stderr);
      }
      const bundle = await build({ entryPoints: ['src/compare.js'], bundle: true,
        format: 'iife', globalName: 'TestAPI', write: false });
      try { browser = await chromium.launch({ headless: true }); }
      catch (error) {
        if (!browserPath) throw error;
        browser = await chromium.launch({ headless: true, executablePath: browserPath });
      }
      const page = await browser.newPage();
      const htmlPath = path.join(temp, 'index.html');
      await writeFile(htmlPath, '<input type="file" multiple>');
      await page.goto(pathToFileURL(htmlPath).href);
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      await page.locator('input').setInputFiles(await Promise.all(paths.map(async p => ({
        name: path.basename(p), mimeType: 'video/webm', buffer: await readFile(p),
      }))));
      const result = await page.evaluate(async () => {
        const files = [...document.querySelector('input').files];
        const preflight = await TestAPI.preflight(files);
        const full = (await TestAPI.compare(files, { exact: true })).result;
        const tolerant = (await TestAPI.compare(files, { exact: true, threshold: 1 })).result;
        const same = (await TestAPI.compare([files[0], files[0]], { exact: true })).result;
        const window = (await TestAPI.compare(files,
          { exact: true, startFrame: 1, endFrame: 4, timeline: true })).result;
        const overlap = (await TestAPI.compare(files, { exact: true, offset: 1 / 30 })).result;
        const explicitOverlap = (await TestAPI.compare(files,
          { exact: true, offset: 1 / 30, startFrame: 0, endFrame: 4 })).result;
        const invalid = [];
        for (const options of [
          { exact: true, startFrame: 4, endFrame: 6 },
          { exact: true, startFrame: null },
          { exact: true, startFrame: 1.5 },
          { exact: true, startFrame: 1, endFrame: 3, at: 0 },
          { startFrame: 1, endFrame: 3 },
        ]) {
          try { await TestAPI.compare(files, options); invalid.push(null); }
          catch (error) { invalid.push(error.message); }
        }
        return { preflight, full, tolerant, same, window, overlap, explicitOverlap, invalid };
      });
      assert.equal(result.preflight.compatible, true);
      assert.deepEqual(result.preflight.sources.map(s => s.frames), [5, 5]);
      assert.equal(result.full.verdict, 'changed');
      assert.equal(result.tolerant.verdict, 'within-tolerance');
      assert.equal(result.same.verdict, 'same');
      assert.deepEqual(result.full.findings.map(f => [f.startFrame, f.endFrame]), [[2, 4]]);
      assert.equal(result.window.verdict, 'changed');
      assert.equal(result.window.coverage.complete, true);
      assert.equal(result.window.coverage.fullInputs, false);
      assert.equal(result.window.coverage.scope, 'window');
      assert.deepEqual(result.window.coverage.requestedRange, { startFrame: 1, endFrame: 4 });
      assert.deepEqual(result.window.coverage.unmatchedA,
        [{ startFrame: 0, endFrame: 1 }, { startFrame: 4, endFrame: 5 }]);
      assert.deepEqual(result.window.scores.length, 3);
      assert.deepEqual(result.window.findings.map(f => [f.startFrame, f.endFrame]), [[2, 4]]);
      assert.equal(result.overlap.verdict, 'incomplete');
      assert.equal(result.overlap.coverage.scope, 'overlap');
      assert.equal(result.overlap.alignment.offsetFrames, 1);
      assert.equal(result.explicitOverlap.coverage.scope, 'window');
      assert.equal(result.explicitOverlap.coverage.complete, true);
      assert.equal(result.explicitOverlap.coverage.fullInputs, false);
      assert.deepEqual(result.explicitOverlap.coverage.requestedRange,
        { startFrame: 0, endFrame: 4 });
      assert.equal(result.explicitOverlap.verdict, 'changed');
      assert.ok(result.invalid.slice(0, 3).every(message => /Frame window/.test(message)));
      assert.match(result.invalid[3], /at must be inside/);
      assert.match(result.invalid[4], /require exact/);
    } finally {
      await browser?.close();
      await rm(temp, { recursive: true, force: true });
    }
  });
