# TwinPeek

**Find the 400 ms glitch in two almost identical screen recordings.** Compare videos or images in your browser, then send someone a single HTML file they can scrub and drag offline.

[**Open TwinPeek**](https://madebynight.github.io/twinpeek/) · [**Try the 400 ms demo**](https://madebynight.github.io/twinpeek/#glitch) · [Download the offline app](https://github.com/MadebyNight/twinpeek/releases/latest/download/TwinPeek.html) · [简体中文](README.zh-CN.md)

[![TwinPeek recording showing a draggable sunset-to-moonlight wipe and a short checkout error isolated on a difference timeline](assets/tour.gif)](https://madebynight.github.io/twinpeek/#glitch)

## Try it in 20 seconds

1. Open [Find a glitch](https://madebynight.github.io/twinpeek/#glitch). Both eight-second checkout demos look the same until a coral error covers the purchase button in B for 0.4 seconds.
2. The scan lands on the spike. Drag the divider across the phone, then press **4** to isolate the changed pixels. Press **1** to go back.
3. Drop in your own pair or paste a screenshot. Use **Scan differences** and select a bar to see that moment. Choose **Export** to keep the result.

Everything runs locally. No account, install, watermark, or API key.

## Run it from an agent

[Agent instructions](https://madebynight.github.io/twinpeek/llms.txt) · [MCP config](https://madebynight.github.io/twinpeek/mcp.json) · [SKILL.md](https://madebynight.github.io/twinpeek/SKILL.md)

With Node.js 22+ and a local Chrome or Edge installation, try a pair of recordings from a terminal. The first run downloads the pinned package and its dependencies.

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.1.0/twinpeek-1.1.0.tgz twinpeek before.webm after.webm --png change.png
```

The command prints JSON with the largest sampled change and saves the corresponding frame. For same-sized screenshots, add `--full-resolution --fail-on-change` to catch individual RGB changes in CI. Use new file names for outputs.

The [agent guide](docs/agents.md) includes the **MCP** tool `twinpeek_compare`, Node.js and browser APIs. Copy [the TwinPeek skill folder](skills/twinpeek) into a compatible agent's skills directory to give it comparison instructions.

## What you can do

| Task | How |
| --- | --- |
| Compare two cuts, renders or encodes | Play in sync, step at a selected rate, loop, zoom up to 8× and drag to pan both views. Playback is muted. |
| Line up two recordings | Enter a B offset in seconds or nudge it with `[` and `]`. A positive value shows a later frame of B. A scan may suggest an adjustment when the match is clear. |
| Inspect tiny changes | Switch between wipe, side by side, opacity blend and absolute RGB difference. Matching pixels appear black in difference mode. |
| Share a bug or a fix | Save a still PNG, a looping GIF from the playhead (up to 6 seconds), or an interactive offline HTML comparison of two local files. |

**The HTML report embeds both full original files and their names**, including any audio and metadata in them. The combined input limit for a report is 100 MiB. Base64 adds about a third to its size. Send a PNG or GIF when only the visible result should be shared. Reports reopen with the time, offset and comparison mode. Zoom and pan belong to the editor.

## How the scan works

TwinPeek samples 60–100 equally spaced times in the overlapping part of both tracks. It scales each frame into an 80 × 45 canvas and averages the absolute RGB differences. The tallest bar is the largest **sampled** change. Click any bar to seek there. On moving footage it also compares small grayscale grids across nearby times to look for a consistent delay of up to 3 seconds. You decide whether to apply it.

Brief events between samples can be missed, especially in long recordings. The scan is a navigation aid. Step sizes use the chosen fps, so they may differ from the encoded frame timestamps of variable-rate video. File support depends on your browser's decoders. Start with PNG, JPEG, WebP, MP4 or WebM. Animated image inputs are treated as stills.

## Local processing

[File loading](src/media.js) uses browser object URLs. [Drawing](src/render.js), [analysis](src/analysis.js) and [export](src/export.js) run on the device. The built app bundles its code, icons, font and demos into one file. Opening the hosted version fetches the page from GitHub Pages. You can also open the downloaded HTML directly with the network disabled. Only the language choice is saved in browser storage.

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

Built with [gifenc](https://github.com/mattdesl/gifenc), [Inter](https://rsms.me/inter/) and [Lucide](https://lucide.dev/).
