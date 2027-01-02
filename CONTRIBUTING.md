# Contributing to TwinPeek

TwinPeek is a browser-based tool for comparing two local images or videos.
The production app is a single HTML file. Keep media processing on the user's device.

Current source is distributed under [MITNC-1.1](LICENSE). Preserve upstream notices in redistributed bundles.

## Run it locally

Use a recent Node.js version with npm.

```sh
npm ci
npm run dev
```

The dev command builds once and serves `http://127.0.0.1:4173/`.
After changing source files, run `npm run build` and refresh the page.
There is no live reload.

## Check a change

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:agent
npm run test:precision
npm run test:workflow
```

The browser test opens `dist/index.html` and an exported report offline.
It generates synthetic images and videos inside the browser.
If the Playwright Chromium binary is unavailable, the script tries local Chrome.
The precision suite needs FFmpeg with libvpx-vp9 to generate lossless videos.
It checks a single-frame flash, a one-pixel 4K edit, inverse fine stripes,
timestamp gaps, whole-frame offsets and parity across browser, CLI and MCP.
The optional VMAF unit test uses ffprobe and FFmpeg with libvmaf.
The workflow tests cover file import, event alignment, exact measurement,
the measured score map, profile export and the offline report. See
[docs/profiles.md](docs/profiles.md) for the frame anchors and normal-control
calibration contract. The [GitHub Actions guide](docs/actions.md) documents the
CI gate and artifact behavior.

## Source map

- `src/index.html`, `src/style.css`, and `src/app.js` define the interface and controls.
- `src/media.js` loads files and seeks. `src/render.js` draws comparison modes.
- `src/analysis.js` samples frames. `src/export.js` and `src/viewer.js` create and run exports.
- `src/exact.js` pairs and counts decoded frames. `src/precision-metrics.js` scores full rasters.
- `src/evidence.js` groups contiguous changed frames. `src/preflight-ui.js` plans the visible frame window.
- `agent/vmaf.mjs` runs the optional local VMAF comparison for Node, CLI and MCP.
- `agent/profile.mjs` validates event anchors and calibration. `agent/ci.mjs` runs exact CI gates.
- `src/demo.js` and `src/glitch.js` draw the built-in examples.
- `src/compare.js` exposes the browser API. `agent/engine.mjs` drives it for the CLI and MCP.
- `scripts/build.mjs` bundles the app into `dist/index.html`.

The demo drawings use a 1280 × 720 canvas. Media time is in seconds.
Time `t` is measured on source A. Source B is displayed at `t + offset`.
The two sources can be compared only over their overlapping time range.
Built-in examples run for eight seconds and support seeking to any time.

For bugs, include browser and version, steps to reproduce, expected and observed
results, and a small synthetic pair of files when possible. Include the source
times and B offset for timing issues. Please avoid sharing private recordings.

Before proposing a change, run the relevant tests and build, then verify the
affected import, playback, comparison, or export flow in a browser.
