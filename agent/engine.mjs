import path from 'node:path';
import { access, stat, copyFile, constants, lstat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const app = new URL('../dist/index.html', import.meta.url);

async function launch(preferSystem) {
  const failures = [];
  // Stock Chromium may lack licensed MP4 codecs available in installed browsers.
  const channels = preferSystem ? ['chrome', 'msedge', undefined] : [undefined, 'chrome', 'msedge'];
  for (const channel of channels) {
    try {
      return await chromium.launch({ channel, headless: true, timeout: 15000 });
    } catch (error) {
      failures.push(error.message.split('\n')[0]);
    }
  }
  throw new Error('No working browser. Run "npx playwright install chromium" or install Chrome or Edge. ' + failures.join(' / '));
}

async function checkOutput(target) {
  if (!(await stat(path.dirname(target))).isDirectory()) {
    throw new Error('Output parent must be a directory: ' + target);
  }
  try {
    await lstat(target);
    throw new Error('Output already exists: ' + target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/**
 * Run the packaged app in an isolated, offline browser context.
 * File inputs and browser downloads avoid serializing media through JSON-RPC.
 */
export async function comparePaths({ a, b, png, report, vmaf = false, ...options }) {
  if (!a || !b) throw new TypeError('Two local file paths are required');
  if (vmaf && options.exact !== true) throw new TypeError('VMAF requires exact video comparison');
  const inputs = [path.resolve(a), path.resolve(b)];
  const sizes = await Promise.all(inputs.map(async file => {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('Expected a local file: ' + file);
    return info.size;
  }));
  if (report && sizes[0] + sizes[1] > 100 * 1024 ** 2) {
    throw new Error('HTML reports support a combined input size of up to 100 MiB.');
  }
  const artifacts = {};
  if (png) artifacts.png = path.resolve(png);
  if (report) artifacts.report = path.resolve(report);
  if (png && report && artifacts.png === artifacts.report) {
    throw new Error('Choose separate output files for the PNG and HTML report.');
  }
  await Promise.all(Object.values(artifacts).map(checkOutput));
  try { await access(fileURLToPath(app)); }
  catch { throw new Error('Missing dist/index.html. Run npm run build in the TwinPeek checkout.'); }
  const browser = await launch(inputs.some(file => /\.(mp4|mov|m4v)$/i.test(file)));
  try {
    const page = await browser.newPage({
      offline: true, acceptDownloads: true, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    await page.goto(app.href);
    await page.evaluate(() => {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.id = 'local-comparison';
      picker.multiple = true;
      document.body.append(picker);
    });
    const picker = page.locator('#local-comparison');
    await picker.setInputFiles(inputs);
    const result = await picker.evaluate(async (input, settings) => {
      try {
        const output = await window.TwinPeek.compare([...input.files], settings);
        window.comparison = output;
        return output.result;
      } catch (error) {
        return { error: error.message };
      }
    }, { ...options, png: !!png, report: !!report });
    if (result.error) throw new Error(result.error);
    if (vmaf) {
      if (!result.sources.every(s => s.kind === 'video')) throw new TypeError('VMAF requires two videos');
      const { startFrameA, startFrameB, framesCompared } = result.coverage;
      const { measureVmaf } = await import('./vmaf.mjs');
      result.quality.vmaf = await measureVmaf(...inputs, { startFrameA, startFrameB, frames: framesCompared });
    }
    for (const [key, target] of Object.entries(artifacts)) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.evaluate(name => {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(window.comparison[name]);
          link.download = name === 'png' ? 'frame.png' : 'report.html';
          link.click();
        }, key)
      ]);
      await copyFile(await download.path(), target, constants.COPYFILE_EXCL);
    }
    return { ...result, artifacts };
  } finally {
    await browser.close();
  }
}
