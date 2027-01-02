# A four-frame checkout error in a Playwright recording

Two recordings of the same clean page differed on all 96 overlapping frames. When a checkout error appeared in a third recording, the largest difference was still at frame zero. What would it take to find the error?

[Download the seven recordings, script and report](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-Playwright-QA.zip). Extract the ZIP and open `peak.png`. On the right, the error covers the product details at frame 29 of the aligned clips. Frame numbers start at zero.

![Aligned frame 29. The left side shows the product and price. The right side shows CHECKOUT ERROR.](../assets/playwright-checkout.png)

Open `comparison.html` to scrub through the aligned clips in a browser that supports VP9. We saw accelerated playback fail in headless Chrome and Edge on one Windows machine. With the v1.2.1 report, a decoder error brings both sides back to the saved images at frame 29 (1.160 s). You can still switch views to inspect the error. Use the JSON to check which frames were measured.

## Check the original recordings with the current source

The published ZIP and v1.2.1 script below keep the original experiment reproducible. The current source checkout adds an event profile, so the CLI can measure the original recordings directly. It does not need the page-specific FFmpeg trimming step. Create `event.json` in the extracted recording folder:

```json
{
  "name": "checkout-ready",
  "fps": 25,
  "referenceFrame": 6,
  "candidateFrame": 0,
  "frames": 60,
  "control": { "path": "C-control.webm", "frame": 0 },
  "thresholdMultiplier": 2
}
```

From a built source checkout, pass paths to the extracted recordings and use new output filenames:

```sh
node bin/twinpeek.mjs ci /path/to/A-reference.webm /path/to/B-glitch.webm \
  --profile /path/to/event.json --png B-diff.png --json B-result.json --report B-report.html
```

The normal A/C comparison yielded peak `0.002638191` and calibrated threshold `0.005276382` in the source checkout test. A frames `[6,66)` correspond to B frames `[0,60)`. Four frames changed, starting at A frame 34 and original B frame 28. Replacing B with E-early or F-late found four frames beginning at original B frames 15 and 45. D-clean and G-clean stayed within tolerance with zero flagged frames. D's event is at original frame 1, so set `candidateFrame` to 1 for that run. The report and JSON include the selected window, calibration and original frame ranges. The source browser app also lets you mark both anchors with **Align by a shared event**, inspect the `#score-map`, and **Save CI profile** after an exact check. See [profile format](profiles.md) and [GitHub Actions setup](actions.md).

## What the recording captured

A [brief loading flash in Synapse](https://github.com/aellington89/synapse/issues/89) prompted a request to step through a recording. [HykuUp's deployment test](https://github.com/notch8/hykuup_knapsack/issues/718) asks how to separate a genuine visual regression from rendering noise. These are examples of the questions behind this experiment. The recordings below use a synthetic product page.

Each Playwright `recordVideo` run produced a 640 × 360 VP9 file at 25 fps. A frame spans 40 ms. The page displayed an error for about 170 ms in three runs. Four frames captured it each time. A flash that falls between captured frames can be missing from the file altogether.

## Reproduce the comparison

Use Node.js 22+, Chrome or Edge, and FFmpeg with the `libvpx-vp9` encoder. In the extracted folder, run the following commands.

```sh
npm install --no-save --no-package-lock https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz
node verify.mjs node_modules/twinpeek/bin/twinpeek.mjs
```

The script writes a new `measurement-*` folder. Check `evidence.json`, `peak.png` and `comparison.html` there. Keep the original files for comparison.

1. **Keep a clean pair.** Run A contained 96 frames. B and C each contained 97. At zero tolerance, both A versus C (clean) and A versus B (fault) differed on all 96 overlapping frames. The scan completed, but `coverage.fullInputs` was false because one frame lay outside the overlap.
2. **Align a visible event.** The script scales each frame to 64 × 36 for a color check at pixel (32, 11). Gold first appears on the lamp at frame 6 in A, frame 1 in D and frame 0 in the other clips. FFmpeg takes 60 frames from each starting point at the original resolution and encodes them losslessly. This landmark is specific to the sample page.
3. **Set a threshold before testing.** TwinPeek measures the mean absolute RGB difference per frame, divided by 255. The script doubles the highest score from aligned A versus C. That gave about `0.00527638` on our run. The script recomputes it on your machine.
4. **Check five more runs.** With A as the reference, compare each 60-frame clip in exact mode. Independently, FFmpeg checks the original recordings for the alert color at pixel (17, 25) of the scaled frames. This second check supplies the expected frames and plays no part in choosing the threshold.

| Candidate | Alert frames in original video | First change on original timeline | Frames above threshold |
| --- | --- | --- | --- |
| B-glitch | 28–31 | 28 | 4 |
| D-clean | None | None | 0 |
| E-early | 15–18 | 15 | 4 |
| F-late | 45–48 | 45 | 4 |
| G-clean | None | None | 0 |

For each candidate the script checks coverage and compares the first changed frame, number of changes and location of the peak against the alert check. A mismatch sets a nonzero exit code. To map a change back to the original candidate, add its entry in `starts` to `firstChangedFrame` if that field is non-null.

## Use the result in CI

For the current source profile, require `coverage.complete`, `coverage.scope === "window"`, `coverage.framesCompared === 60`, and the expected anchor frames. `coverage.fullInputs` is false because the originals have frames outside this selected 2.4-second window. The earlier script checks complete trimmed clips instead. For another page, choose a new landmark and validate the threshold with a known failure and separate clean runs. A small change can be diluted by averaging over a whole frame. Inspect the saved image before deciding what caused a difference.

For a paired example without timing variation, [run the one-frame browser test](https://madebynight.github.io/twinpeek/one-frame/). For programmatic use, see the [CLI and MCP guide](agents.md).
