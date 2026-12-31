# Use TwinPeek from an agent

TwinPeek compares two local images or videos. Use **exact** to check every visible RGB pixel of every overlapping frame. The default preview is a faster search for likely changes. Both return JSON and can save a PNG or an offline HTML report. Files stay on the machine running TwinPeek.

## Setup

Use Node.js 22 or newer. The pinned release runs with an installed Chrome or Edge and needs no checkout.

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz twinpeek before.webm after.webm --exact --png change.png
```

For a persistent local installation, run the following in a checkout.

```sh
npm ci
npm run build
```

For a dedicated browser installation, run `npx playwright install chromium` once. TwinPeek can use an installed Chrome or Edge when the Playwright browser is unavailable. Keep the checkout and its dependencies available to the agent process. `npm run build` also produces the standalone browser app at `dist/index.html`.

## Verification

Pass `--exact` on the CLI or `exact: true` to MCP, Node or the browser. Supply two same-size stills or two supported SDR videos. For video, use a single video track with square pixels, matching constant frame rates, a zero start time and an offset of whole frames. MP4, MOV and WebM require a codec available in both the browser player and WebCodecs. A failed decode, unexpected timestamp or count mismatch is an error. There is no automatic downgrade to preview.

| Result | Interpretation |
| --- | --- |
| `coverage.strategy`, `complete`, `fullInputs` | Preview samples at 80 × 45 and always reports incomplete coverage. For exact results, complete means all overlapping frame pairs were measured. Only fullInputs also includes both files from beginning to end. |
| `coverage.startFrameA/B`, `totalFramesA/B`, `framesCompared`, `fps` | Frame ranges are zero-based. For a one-frame positive offset on two 120-frame videos, the ranges are A 0–118 and B 1–119. Stills have one frame and null fps. |
| `firstChangedFrame`, `firstChangedTime`, `changedFrames` | First frame on A above the threshold, its time in seconds, and the number of frames above the threshold. The first two are null when no frame exceeds it. |
| `peakFrame`, `peakTime`, `peakScore` | Earliest frame with the highest mean absolute RGB channel difference divided by 255. `changed` uses strict greater-than. |
| `peakChangedPixels`, `peakBounds` | Number and enclosing rectangle of all unequal RGB pixels on the peak frame, independent of threshold. Coordinates start at top left. The rectangle is null if no pixels differ. |
| `frameIndex`, `frameTime` | Frame rendered in the PNG and its nominal start on A. With `at`, the selected frame contains the requested time. HTML playback starts near its center. |
| `quality.psnrDb`, `quality.perfect`, `quality.ssim` | PSNR uses aggregate 8-bit RGB mean squared error. Zero error produces null dB and perfect=true. SSIM averages BT.709 luma similarity over non-overlapping 8 × 8 blocks, including partial edges, then over frames. It can be negative. |

For an identical visual comparison require exact, complete, fullInputs and quality.perfect. At a chosen tolerance, test changed instead of perfect. An offset or a shorter file can leave unmatched frames. Report those explicitly. The CLI combination `--exact --fail-on-change` exits 2 on partial input coverage. To inspect only the overlap, omit the gate. Timing suggestions use up to the first 480 overlapping frames and are never applied automatically.

Comparison uses decoded 8-bit browser RGB on a black background. It excludes audio, metadata and alpha-only changes invisible on black. Animated images count as stills. For quality scores use a correctly aligned reference. These scores measure fidelity to A and cannot determine whether an upscale created better details.

For an optional VMAF pass, install `ffprobe` and an FFmpeg build with `libvmaf` on PATH. Pass `--exact --vmaf` or `{ "exact": true, "vmaf": true }` in Node or MCP. The standalone browser app needs no FFmpeg and offers PSNR and SSIM. VMAF treats A as reference, B as candidate, trims the same frame ranges and returns `quality.vmaf` with mean, min and frames. A missing filter or an incomplete measurement fails the request.

## CLI

The following examples use the local checkout.

```sh
node bin/twinpeek.mjs before.png after.png
node bin/twinpeek.mjs compare before.webm after.webm --exact --mode diff --png ./comparison.png --report ./comparison.html
node bin/twinpeek.mjs reference.mp4 encoded.mp4 --exact --vmaf
```

The default comparison mode is `diff`. Without `--at`, TwinPeek renders the frame at the largest measured change. `--at SECONDS` selects the exported frame on A's timeline. It does not change the scan or its peak. `--offset SECONDS` shifts B relative to A, so a positive offset compares A at 2 seconds with a later B frame. `--mode` accepts `diff`, `side`, `wipe`, and `blend`. Use `--split 0..1` for the wipe position and `--blend 0..1` for B's opacity. `--threshold 0..1` sets the minimum difference for `changed`. Its default is `0`, so any measured difference counts as a change.

CLI output is one JSON object on stdout. `--png PATH` and `--report PATH` are optional. Each output path must name a **new** file in an existing parent directory. TwinPeek will not overwrite an existing file. The HTML report embeds both complete original files, including any audio, metadata, and identifying information they contain. Newly generated video reports also embed a still from each input at the selected export position. If a browser cannot decode a video, the report displays the saved stills and disables playback and timeline seeking. If either still is missing or unreadable, it displays an error. A still does not establish frame coverage. Use the JSON `coverage` fields to check what was measured, and inspect the originals before sharing the report.

An example CI check uses the exit status:

```sh
node bin/twinpeek.mjs compare snapshots/before.png snapshots/after.png --exact --threshold 0 --fail-on-change
```

Exit code `0` means the command completed without a change gate failure, `1` means `--fail-on-change` found `changed: true`, and `2` means an input or execution error. Errors are JSON on stderr. Without `--fail-on-change`, inspect `changed` in the JSON result. For an artifact in CI, make its parent directory first and supply a new `--png` path. Use `--full-resolution` only for same-sized still images. It measures native-resolution RGB after compositing transparency on black. TwinPeek rejects this flag on videos or mismatched sizes.

Useful result fields include `schemaVersion`, `sources`, `start`, `end`, `samples`, `peakTime`, `peakScore`, `frameTime`, `threshold`, `changed`, `suggestedOffset`, `confidence`, and `artifacts`. RGB difference scores are normalized from `0` to `1`. The field `peakTime` is the time of the largest measured difference and `frameTime` is the time of the exported frame. `suggestedOffset` can be `null` when there is no reliable timing suggestion. `artifacts` contains paths only for requested outputs.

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
  "exact": true,
  "mode": "diff",
  "png": "/absolute/path/to/comparison.png"
}
```

Example prompt for an agent:

> Compare these two local recordings with `twinpeek_compare` in exact mode. Report the checked ranges, first difference and peak score. Save a new difference PNG beside the inputs. If the tool suggests an offset, present it as a suggestion without changing the input files.

## JavaScript and browser app

In Node.js, import the same engine used by the CLI and MCP server:

```js
import { comparePaths } from './agent/engine.mjs';

const result = await comparePaths({
  a: '/absolute/path/to/before.png',
  b: '/absolute/path/to/after.png',
  exact: true,
  threshold: 0,
  png: '/absolute/path/to/comparison.png'
});
console.log(result.changed, result.peakScore, result.artifacts);
```

The built browser app exposes `window.TwinPeek.compare` for two browser `File` objects:

```js
const { result, png } = await window.TwinPeek.compare([fileA, fileB], {
  exact: true, png: true, onProgress: fraction => console.log(fraction)
});
console.log(result.peakTime, result.changed);
// png is a Blob when requested. The browser caller decides where to save it.
```

The browser method returns Blobs. Browser codec support determines which media formats can be read. Sampling may miss very short changes between frames, and an offset suggestion is only an estimate. A report is portable because it contains the originals, so its size grows with the files. The combined input limit for an HTML report is 100 MiB.

TwinPeek is source available under [MITNC-1.1](https://github.com/MadebyNight/twinpeek/blob/main/LICENSE). Read the license before reuse or redistribution.
