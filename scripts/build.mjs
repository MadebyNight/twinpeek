import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';

const read = path => readFile(path, 'utf8');
const notice = JSON.stringify(await read('LICENSE'));
const bundle = entry => build({
  define: { __TWINPEEK_NOTICE__: notice },
  entryPoints: [entry], bundle: true, write: false, minify: true,
  mainFields: ['module', 'main'], format: 'iife', target: ['chrome100', 'firefox110', 'safari16'], legalComments: 'none'
});
const [js, demo] = await Promise.all([bundle('src/app.js'), bundle('src/one-frame.js')]);
const font = await readFile('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
const css = (await read('src/style.css')).replace('INTER_FONT', font.toString('base64'));
const licenses = await Promise.all(['LICENSE', 'node_modules/gifenc/LICENSE.md', 'node_modules/lucide/LICENSE', 'node_modules/@fontsource-variable/inter/LICENSE'].map(read));
const bunny = JSON.parse(await read('node_modules/mediabunny/package.json'));
licenses.push(`Mediabunny ${bunny.version} (MPL-2.0). Unmodified source including notices:
https://registry.npmjs.org/mediabunny/-/mediabunny-${bunny.version}.tgz\n` +
  await read('node_modules/mediabunny/LICENSE'));
const notices = '<!--\n' + licenses.join('\n\n').replaceAll('--', '–') + '\n-->';
const page = (await read('src/index.html'))
  .replace('/* STYLES */', () => css)
  .replace('/* SCRIPT */', () => js.outputFiles[0].text)
  .replace('<!-- NOTICES -->', () => notices);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', page);
// Keep the sample clips on the optional demo page, outside the offline editor.
const clips = await Promise.all(['A-original.webm', 'B-checkout.webm'].map(async name => ({
  name, base64: (await readFile('assets/one-frame/' + name)).toString('base64')
})));
const demoCss = (await read('src/one-frame.css')).replace('INTER_FONT', font.toString('base64'));
const example = (await read('src/one-frame.html'))
  .replace('/* STYLES */', () => demoCss)
  .replace('CLIP_DATA', () => JSON.stringify(clips))
  .replace('/* SCRIPT */', () => demo.outputFiles[0].text)
  .replace('<!-- NOTICES -->', () => notices);
await mkdir('dist/one-frame', {recursive:true});
await writeFile('dist/one-frame/index.html', example);
await copyFile('assets/one-frame.png', 'dist/one-frame.png');
await writeFile('dist/.nojekyll', '');
for (const [from, to] of [
  ['docs/llms.txt', 'llms.txt'], ['docs/mcp.json', 'mcp.json'],
  ['skills/twinpeek/SKILL.md', 'SKILL.md'], ['docs/agents.md', 'agents.md'],
  ['LICENSE', 'LICENSE.txt']
]) await copyFile(from, 'dist/' + to);
console.log('Built standalone dist/index.html (' + Math.round(Buffer.byteLength(page)/1024) + ' KiB)');
