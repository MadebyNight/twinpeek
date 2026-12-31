# TwinPeek

**Compare two videos frame by frame in your browser.** TwinPeek finds the first changed frame and highlights the largest difference. Try it on two eight-second recordings where an error hides “Add to bag” for just one frame.

[**Try the one-frame test in your browser**](https://madebynight.github.io/twinpeek/one-frame/) · [Open TwinPeek](https://madebynight.github.io/twinpeek/) · [Try the separate 400 ms demo](https://madebynight.github.io/twinpeek/#glitch) · [Download the offline app](https://github.com/MadebyNight/twinpeek/releases/latest/download/TwinPeek.html) · [简体中文](README.zh-CN.md)

[![One changed frame at the Add to bag button, located by TwinPeek's exact comparison](assets/one-frame.png)](https://madebynight.github.io/twinpeek/one-frame/)

## Try the one-frame test

1. Open the [browser test](https://madebynight.github.io/twinpeek/one-frame/). It uses two synthetic 960 × 540 WebM clips, each eight seconds at 30 fps.
2. Press **Check all 240 frames**. The exact comparison finds the only change at frame **#101**, **3.367 s** in. Step one frame in either direction to see the button return.
3. To use the full editor, unzip the [sample clips](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-one-frame.zip) and drop both files into [TwinPeek](https://madebynight.github.io/twinpeek/). **Quick scan** misses this glitch in 72 samples. Choose **Compare every frame** and then **Locate peak difference** to see its bounds.

Everything runs locally. No account, install, watermark, or API key.

## Why did two clean Playwright runs differ on every frame?

The recordings started at different points in the page load. All 96 overlapping frames differed. A script aligned seven recordings of a synthetic checkout page on the first appearance of a gold lamp and used two clean runs to set a threshold. In 60-frame windows, TwinPeek flagged four frames in each of three runs with an error and none in two other clean runs.

[Download the seven recordings and open `peak.png`](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-Playwright-QA.zip) or [reproduce the test](docs/playwright.md). The script handles alignment specifically for this page.

## Run it from an agent

[Agent instructions](https://madebynight.github.io/twinpeek/llms.txt) · [MCP config](https://madebynight.github.io/twinpeek/mcp.json) · [SKILL.md](https://madebynight.github.io/twinpeek/SKILL.md)

With Node.js 22+ and a local Chrome or Edge installation, try a pair of recordings from a terminal. The first run downloads the pinned package and its dependencies.

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz twinpeek before.webm after.webm --exact --png change.png
```

The command prints JSON with the first changed frame, peak difference, PSNR, SSIM and coverage, then saves a native-resolution difference PNG. Leave off `--exact` for a quicker preview. For same-sized screenshots, `--full-resolution --fail-on-change` catches individual RGB changes in CI. Output paths must be new files in existing directories.

Give a compatible agent the [TwinPeek skill](skills/twinpeek) with `npx skills add MadebyNight/twinpeek --skill twinpeek`. The [agent guide](docs/agents.md) covers the **MCP** tool `twinpeek_compare`, Node.js and browser APIs. For a local CI check without uploading media, use the pinned v1.2.1 package with `--exact --fail-on-change`.

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz twinpeek before.webm after.webm --exact --fail-on-change
```

**Comparing separate Playwright runs?** Start both clips at the same visible event and trim them to the same frame count before using this CI check. Startup frames, animation timing and compression can differ even on two clean runs. Inspect a clean pair first. If you allow noise, validate `--threshold` on a known failure too. It applies to the mean RGB difference across each frame, so it can hide small changes.

## What you can do

| Task | How |
| --- | --- |
| Compare two cuts, renders or encodes | Play in sync, step at a selected rate, loop, zoom up to 8× and drag to pan both views. Playback is muted. |
| Line up two recordings | Enter a B offset in seconds or nudge it with `[` and `]`. A positive value shows a later frame of B. A scan may suggest an adjustment when the match is clear. |
| Inspect tiny changes | Switch between wipe, side by side, opacity blend and absolute RGB difference. After an exact comparison, select **Locate peak difference** to show its changed area on the difference view. |
| Share a bug or a fix | Save a still PNG, a looping GIF from the playhead (up to 6 seconds), or an interactive offline HTML comparison of two local files. |

**The HTML report embeds both full original files and their names**, which may contain audio, metadata or personal information. Newly exported video reports also embed one still from each video at the export position. If another browser cannot decode a video, the report shows the saved pair of stills and disables playback and timeline seeking. The comparison modes remain available for the stills. If a still is missing or unreadable, the report says the comparison cannot be shown. The saved stills show one moment and do not prove that every frame was checked.

The combined input limit for a report is 100 MiB. Base64 adds about a third to the originals' size, plus the stills. Send a PNG or GIF when only the visible result should be shared. Reports reopen with the time, offset and comparison mode. Zoom and pan belong to the editor.

## Preview, then verify

**Quick scan** samples 60–100 times in the overlapping footage at 80 × 45 resolution. It is useful for navigating two cuts or encodes. Its tallest bar is the largest **sampled** difference. A brief flash may fall between samples.

**Compare every frame** measures native RGB differences across the complete overlap, or every pixel of two same-sized images. It reports the first changed frame, peak frame, changed-frame count, a peak bounding box, PSNR, SSIM and coverage. In a generated 4-second, 30 fps test, it found a one-frame white flash at frame **#37** and exported a native 320 × 180 difference PNG. A separate one-minute test found a 12-frame flash starting at **#165**. See the [repeatable test](scripts/precision-test.mjs). For a visible box in the editor, choose **Locate peak difference** after the comparison.

For compression checks, compare a source against an encode with `--exact`. PSNR and SSIM describe similarity to the source. Add `--vmaf` on the CLI or `"vmaf": true` in MCP when local `ffmpeg` and `ffprobe` are available and FFmpeg includes `libvmaf`. Use a suitable **reference** as A. VMAF needs that reference and cannot decide whether an upscaled image is inherently better. For a code or design regression, use `--fail-on-change` in a terminal check.

Exact video comparison requires matching dimensions, constant matching frame rates, SDR, supported decoding and a whole-frame B offset. It checks the **overlapping** frames. Inspect `coverage.fullInputs` when an offset excludes the start or end of either file. Long or high-resolution clips take more time and memory. Results measure decoded RGB after compositing transparency on black. Audio is outside the comparison. Browser codec support still varies. Start with PNG, JPEG, WebP, MP4 or WebM. Animated image inputs are treated as stills.

## Local processing

[File loading](src/media.js) uses browser object URLs. [Drawing](src/render.js), [preview analysis](src/analysis.js), [exact comparison](src/exact.js) and [export](src/export.js) run on the device. The built app bundles its code, icons, font and demos into one file. Opening the hosted version fetches the page from GitHub Pages. You can also open the downloaded HTML directly with the network disabled. Only the language choice is saved in browser storage.

## Run from source

Use Node.js 22 or newer and npm.

```sh
git clone https://github.com/MadebyNight/twinpeek.git
cd twinpeek
npm ci
npm run dev
```

Open [localhost](http://127.0.0.1:4173/). `npm run build` writes the portable app to `dist/index.html`. See [Contributing](CONTRIBUTING.md) for the test suite and code map.

Found a pair that drifts out of sync? [Open an issue](https://github.com/MadebyNight/twinpeek/issues/new) with your browser, the two formats, offset and steps. Synthetic examples are welcome.

## License

From v1.1.0, TwinPeek is source-available under [MIT + No Capture 1.1](LICENSE) ([upstream terms](https://github.com/the-shop/mitnc/tree/v1.1)). Commercial use is permitted for non-excluded parties under those terms. This license restricts certain parties and falls outside the OSI Open Source Definition. [v1.0.0](https://github.com/MadebyNight/twinpeek/blob/v1.0.0/LICENSE) was published under MIT. Dependencies retain their respective licenses.

Built with [Mediabunny](https://github.com/Vanilagy/mediabunny) for video frame access, [gifenc](https://github.com/mattdesl/gifenc), [Inter](https://rsms.me/inter/) and [Lucide](https://lucide.dev/).
