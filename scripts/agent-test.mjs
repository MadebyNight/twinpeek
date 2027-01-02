#!/usr/bin/env node
// End-to-end contract test for the installed CLI and its stdio MCP server.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'bin', 'twinpeek.mjs');
const temp = await mkdtemp(path.join(tmpdir(), 'twinpeek-agent-'));
let browser;
let client;

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: root, encoding: 'utf8', timeout: 120000
  });
  if (result.error) throw result.error;
  return result;
}

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

try {
  assert.ok(existsSync(path.join(root, 'dist', 'index.html')), 'Run npm run build before this test.');
  try {
    browser = await chromium.launch({ headless: true });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  }
  const page = await browser.newPage();
  const [firstPng, secondPng] = await page.evaluate(async () => {
    async function image(color) {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const context = canvas.getContext('2d');
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }
    return [await image('#ee6644'), await image('#3366dd')];
  });
  await browser.close();
  browser = undefined;

  const a = path.join(temp, 'before.png');
  const b = path.join(temp, 'after.png');
  const png = path.join(temp, 'comparison.png');
  const report = path.join(temp, 'comparison.html');
  await writeFile(a, Buffer.from(firstPng));
  await writeFile(b, Buffer.from(secondPng));

  const changed = run(a, b, '--full-resolution', '--png', png, '--report', report, '--fail-on-change');
  assert.equal(changed.status, 1, `Changed pair exit: ${changed.stderr}`);
  const result = JSON.parse(changed.stdout.trim());
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.changed, true);
  assert.equal(result.coverage.strategy, 'exact');
  assert.equal(result.coverage.fullInputs, true);
  assert.equal(result.peakChangedPixels, 160 * 90);
  assert.ok(result.peakScore > 0, 'Changed pair must have a positive difference score.');
  assert.equal(result.artifacts.png, png);
  assert.equal(result.artifacts.report, report);
  const pngBytes = await readFile(png);
  const reportBytes = await readFile(report);
  assert.deepEqual([...pngBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.match(reportBytes.toString('utf8'), /TwinPeek/i);

  const repeat = run(a, b, '--png', png, '--report', report);
  assert.equal(repeat.status, 2, `Existing outputs must be protected: ${repeat.stdout} ${repeat.stderr}`);
  assert.equal(hash(await readFile(png)), hash(pngBytes));
  assert.equal(hash(await readFile(report)), hash(reportBytes));

  const identical = run(a, a, '--fail-on-change');
  assert.equal(identical.status, 0, `Identical pair exit: ${identical.stderr}`);
  const sameResult = JSON.parse(identical.stdout.trim());
  assert.equal(sameResult.changed, false);
  assert.equal(sameResult.coverage.complete, false);

  client = new Client({ name: 'twinpeek-agent-test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [cli, 'mcp'], cwd: root, stderr: 'pipe'
  }));
  const tools = await client.listTools();
  const compareTool = tools.tools.find(tool => tool.name === 'twinpeek_compare');
  assert.ok(compareTool, 'MCP tools/list must expose twinpeek_compare.');
  assert.ok(compareTool.inputSchema?.properties?.a && compareTool.inputSchema?.properties?.b);
  assert.ok(compareTool.inputSchema.properties.exact && compareTool.inputSchema.properties.vmaf);
  assert.ok(compareTool.inputSchema.properties.profile, 'MCP profile input must be discoverable');
  const mcp = await client.callTool({ name: 'twinpeek_compare', arguments: { a, b, exact: true } });
  assert.ok(!mcp.isError, 'A valid pair must not be an MCP tool error.');
  assert.equal(mcp.structuredContent?.schemaVersion, 1);
  assert.equal(mcp.structuredContent?.changed, true);
  assert.deepEqual(mcp.structuredContent.quality, result.quality);
  assert.deepEqual(mcp.structuredContent.coverage, result.coverage);
  assert.deepEqual(JSON.parse(mcp.content[0].text), mcp.structuredContent);

  const sampleA = path.join(root, 'assets', 'one-frame', 'A-original.webm');
  const sampleB = path.join(root, 'assets', 'one-frame', 'B-checkout.webm');
  const normalControl = path.join(temp, 'normal-control.webm');
  const profilePath = path.join(temp, 'event.json');
  await copyFile(sampleA, normalControl);
  await writeFile(profilePath, JSON.stringify({ name: 'checkout-button', fps: 30,
    referenceFrame: 100, candidateFrame: 100, frames: 3,
    control: { path: 'normal-control.webm', frame: 100 }, thresholdMultiplier: 2 }));
  const profileMcp = await client.callTool({ name: 'twinpeek_compare', arguments: {
    a: sampleA, b: sampleB, profile: profilePath
  } });
  assert.ok(!profileMcp.isError, profileMcp.content?.[0]?.text);
  assert.equal(profileMcp.structuredContent?.coverage?.scope, 'window');
  assert.equal(profileMcp.structuredContent?.coverage?.framesCompared, 3);
  assert.equal(profileMcp.structuredContent?.profile?.name, 'checkout-button');
  assert.equal(profileMcp.structuredContent?.firstChangedFrame, 101);
  assert.equal(profileMcp.structuredContent?.changedFrames, 1);
  assert.deepEqual(profileMcp.structuredContent?.profile?.candidateRange,
    { startFrame: 100, endFrame: 103 });
  assert.equal(profileMcp.structuredContent?.threshold, 0);
  assert.deepEqual(profileMcp.structuredContent?.artifacts, {}, 'MCP profile needs no output path');
  assert.deepEqual(JSON.parse(profileMcp.content[0].text), profileMcp.structuredContent);

  const profileDiff = path.join(temp, 'profile-diff.png');
  const profileJson = path.join(temp, 'profile-result.json');
  const profileCli = run('ci', sampleA, sampleB, '--profile', profilePath,
    '--png', profileDiff, '--json', profileJson);
  assert.equal(profileCli.status, 1, profileCli.stderr);
  const profileCliResult = JSON.parse(profileCli.stdout.trim());
  for (const key of ['verdict', 'firstChangedFrame', 'changedFrames', 'threshold', 'profile', 'findings']) {
    assert.deepEqual(profileMcp.structuredContent[key], profileCliResult[key], `MCP/CLI ${key} parity`);
  }
  const conflictingProfile = await client.callTool({ name: 'twinpeek_compare', arguments: {
    a: sampleA, b: sampleB, profile: profilePath, threshold: .01
  } });
  assert.equal(conflictingProfile.isError, true, 'Profile rejects a contradictory threshold');
  assert.match(conflictingProfile.content[0].text, /profile.*conflict|profile.*threshold/i);
  const failed = await client.callTool({
    name: 'twinpeek_compare', arguments: { a: path.join(temp, 'missing.png'), b }
  });
  assert.equal(failed.isError, true, 'Missing input must be an MCP tool error.');
  assert.match(failed.content[0].text, /failed|missing|not found|ENOENT/i);

  console.log('CLI changed, identical, output protection, MCP profile calibration, and stdio contracts passed.');
} finally {
  await client?.close();
  await browser?.close();
  await rm(temp, { recursive: true, force: true });
}
