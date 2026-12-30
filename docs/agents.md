# Use TwinPeek from an agent

TwinPeek compares two local images or videos and identifies the largest **sampled** visual change. It can return JSON, save a comparison PNG, or create a playable HTML report. The CLI and MCP server use a local browser to decode media. Files are processed on the machine running TwinPeek.

## Setup

Use Node.js 22 or newer. The pinned release runs with an installed Chrome or Edge and needs no checkout.

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.1.0/twinpeek-1.1.0.tgz twinpeek before.webm after.webm --png change.png
```

For a persistent local installation, run the following in a checkout.

```sh
npm ci
npm run build
```

For a dedicated browser installation, run `npx playwright install chromium` once. TwinPeek can use an installed Chrome or Edge when the Playwright browser is unavailable. Keep the checkout and its dependencies available to the agent process. `npm run build` also produces the standalone browser app at `dist/index.html`.

## CLI

The following examples use the local checkout.

```sh
node bin/twinpeek.mjs before.png after.png
node bin/twinpeek.mjs compare before.webm after.webm --mode diff --png ./comparison.png --report ./comparison.html
```

The default comparison mode is `diff`. Without `--at`, TwinPeek renders the frame at the largest sampled change. `--at SECONDS` selects the exported frame on A's timeline. It does not change the scan or its peak. `--offset SECONDS` shifts B relative to A, so a positive offset compares A at 2 seconds with a later B frame. `--mode` accepts `diff`, `side`, `wipe`, and `blend`. Use `--split 0..1` for the wipe position and `--blend 0..1` for B's opacity. `--threshold 0..1` sets the minimum difference for `changed`. Its default is `0`, so any measured difference counts as a change.

CLI output is one JSON object on stdout. `--png PATH` and `--report PATH` are optional. Each output path must name a **new** file in an existing parent directory. TwinPeek will not overwrite an existing file. The HTML report embeds both complete original files, including any audio, metadata, and identifying information they contain. Check them before sharing the report.

An example CI check uses the exit status:

```sh
node bin/twinpeek.mjs compare snapshots/before.png snapshots/after.png --threshold 0 --fail-on-change
```

Exit code `0` means the command completed without a change gate failure, `1` means `--fail-on-change` found `changed: true`, and `2` means an input or execution error. Errors are JSON on stderr. Without `--fail-on-change`, inspect `changed` in the JSON result. For an artifact in CI, make its parent directory first and supply a new `--png` path. Use `--full-resolution` only for same-sized still images. It measures native-resolution RGB after compositing transparency on black. TwinPeek rejects this flag on videos or mismatched sizes.

Useful result fields include `schemaVersion`, `sources`, `start`, `end`, `samples`, `peakTime`, `peakScore`, `frameTime`, `threshold`, `changed`, `suggestedOffset`, `confidence`, and `artifacts`. Scores are normalized from `0` to `1`. The field `peakTime` is the time of the largest sampled difference and `frameTime` is the time of the exported frame. `suggestedOffset` can be `null` when there is no reliable timing suggestion. `artifacts` contains paths only for requested outputs.

## MCP

Use the [ready-to-copy npx configuration](https://madebynight.github.io/twinpeek/mcp.json) to launch the pinned release. Alternatively, use a local checkout with the following configuration. Replace the path with the absolute path to the CLI.

```json
{
  "mcpServers": {
    "twinpeek": {
      "command": "node",
      "args": ["/absolute/path/to/twinpeek/bin/twinpeek.mjs", "mcp"]
    }
  }
}
```

Call `twinpeek_compare` with absolute local paths. The result is available in `structuredContent` as the same JSON object returned by the CLI. Optional `png` and `report` must also be absolute paths to new files in existing parent directories.

```json
{
  "a": "/absolute/path/to/before.webm",
  "b": "/absolute/path/to/after.webm",
  "mode": "diff",
  "png": "/absolute/path/to/comparison.png"
}
```

Example prompt for an agent:

> Compare these two local recordings with `twinpeek_compare`. Find the largest sampled change, tell me the timestamp and score, and save a PNG beside the inputs. Use absolute paths and choose a new output filename. If the tool suggests an offset, present it as a suggestion without changing the input files.

## JavaScript and browser app

In Node.js, import the same engine used by the CLI and MCP server:

```js
import { comparePaths } from './agent/engine.mjs';

const result = await comparePaths({
  a: '/absolute/path/to/before.png',
  b: '/absolute/path/to/after.png',
  threshold: 0,
  png: '/absolute/path/to/comparison.png'
});
console.log(result.changed, result.peakScore, result.artifacts);
```

The built browser app exposes `window.TwinPeek.compare` for two browser `File` objects:

```js
const { result, png } = await window.TwinPeek.compare([fileA, fileB], { png: true });
console.log(result.peakTime, result.changed);
// png is a Blob when requested; the browser caller decides where to save it.
```

The browser method returns Blobs. Browser codec support determines which media formats can be read. Sampling may miss very short changes between frames, and an offset suggestion is only an estimate. A report is portable because it contains the originals, so its size grows with the files. The combined input limit for an HTML report is 100 MiB.

TwinPeek is source available under [MITNC-1.1](https://github.com/MadebyNight/twinpeek/blob/main/LICENSE). Read the license before reuse or redistribution.
