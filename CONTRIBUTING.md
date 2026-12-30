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
```

The browser test opens `dist/index.html` and an exported report offline.
It generates synthetic images and videos inside the browser.
If the Playwright Chromium binary is unavailable, the script tries local Chrome.

## Source map

- `src/index.html`, `src/style.css`, and `src/app.js` define the interface and controls.
- `src/media.js` loads files and seeks. `src/render.js` draws comparison modes.
- `src/analysis.js` samples frames. `src/export.js` and `src/viewer.js` create and run exports.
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
