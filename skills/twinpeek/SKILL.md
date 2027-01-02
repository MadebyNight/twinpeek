---
name: twinpeek
description: Compare videos, screenshots and Playwright recordings locally. Use frame-by-frame video comparison to locate a visual regression or check compression quality. Return JSON, a diff PNG or an offline interactive report.
---

# Compare two local files

Prefer the MCP tool `twinpeek_compare` when connected. Pass absolute paths in `a` (baseline) and `b` (candidate). Otherwise use a local `twinpeek` executable or run the CLI in a built TwinPeek checkout. With Node 22+ and Chrome or Edge installed, the pinned release also runs directly via npm:

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz twinpeek before.webm after.webm --exact --png change.png
```

The `ci` command and event profile below are available in a built source checkout of this version, not in the pinned v1.2.1 release package above.

## CI comparison

Run `npm ci && npm run build` in the checkout first. Create an output directory, then use new filenames for each run:

```sh
mkdir -p twinpeek-evidence
node bin/twinpeek.mjs ci baseline.webm candidate.webm --threshold 0.01 \
  --png twinpeek-evidence/diff.png --json twinpeek-evidence/result.json
```

`ci` uses exact native RGB comparison and writes a diff PNG and JSON for a measured result; `--report new-report.html` also writes an offline HTML report. `GITHUB_STEP_SUMMARY` gets a concise Markdown summary. Exit `0` means complete within tolerance, `1` complete changed, `2` incompatible media or measurement failure, `3` incomplete or implicit overlap-only coverage, `4` invalid invocation or output path. An overlap result with exit `3` may still have `changed: true`; read its saved JSON. A failed decode emits a stderr error and cannot produce a diff. No output file is overwritten.

For a deliberate video segment, add `--window START:END` using absolute A frame numbers, inclusive start and exclusive end. The range must fit within the natural overlap. A fully measured explicit window can pass, but `coverage.scope` is `window` and `coverage.fullInputs` is false. Without a window, unequal lengths or a nonzero offset yield `coverage.scope: "overlap"` and exit `3`. The regular CLI and MCP accept `startFrame` and `endFrame` in exact mode. Always report the scope and `coverage.unmatchedA/B` ranges.

For independently recorded Playwright clips, select the same visible event in A, B and a separate normal control. The source browser app offers **Align by a shared event** and **Save CI profile**. Its built-in one-frame sample works offline. A saved profile supplies absolute original frame numbers and a fixed A-frame window. Run the current checkout on the untrimmed clips:

```sh
node bin/twinpeek.mjs ci A-reference.webm B-candidate.webm --profile event.json \
  --png new-diff.png --json new-result.json --report new-report.html
```

The normal comparison sets the threshold before B is checked. Read `result.profile` for the anchor frames, normal peak, threshold and B's original frame range. Check a known fault before relying on the threshold. See [profile format](../../docs/profiles.md) and [GitHub Actions setup](../../docs/actions.md). The browser's `#score-map` and offline report show measured findings and coverage.

The current source MCP tool `twinpeek_compare` also accepts an absolute `profile` path with absolute `a` and `b`. It automatically performs the same exact normal-control calibration and returns `structuredContent` without an output path. Do not pass a separate threshold, offset, frame window, VMAF or `exact: false` with a profile. Read `structuredContent.profile` and `coverage` before describing the result. The pinned v1.2.1 MCP package above does not include profiles.

- For verification use `exact: true` or `--exact`. Expect matching dimensions and, for video, the same constant frame rate, SDR and a whole-frame offset. Report unsupported inputs. Do not quietly switch to preview.
- For separate recordings, align the same visible event and state which frames you compared. Check any proposed noise threshold against both clean runs and a known fault. The [Playwright example](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-Playwright-QA.zip) contains seven original recordings and an earlier page-specific verification script. The current source profile workflow can compare the original files directly.
- Check `verdict`, `findings`, `coverage.strategy`, `coverage.scope`, `coverage.complete`, `coverage.fullInputs`, compared frame counts and both input lengths. Findings contain contiguous changed intervals with exclusive end frames. Report `coverage.unmatchedA/B`. Preview can miss brief or fine changes.
- Report the first changed frame, changed frame count, peak time and score, and `peakBounds`. Frame numbers start at zero. `at` selects a frame on A without changing the scan. B plays at A plus `offset` seconds. If timing differs, consider a second comparison with `suggestedOffset` as the absolute offset and label it as adjusted.
- For compression checks, use an aligned original as A. Return PSNR and SSIM. Request `vmaf: true` only with local ffprobe and FFmpeg libvmaf. These metrics measure similarity to A.
- Set `threshold` to the caller's tolerance. The default is zero. `changed` means the normalized mean absolute RGB difference exceeds it. CLI exit 1 with `--fail-on-change` is a detected difference. Exit 2 or MCP `isError` indicates an unsuccessful comparison.
- For evidence, use new output paths in an existing directory. Use `png` for the difference or `mode: "side"` for context. Only request `report` when needed. It embeds **both original files**, including names and metadata.
- Inspect the frame before diagnosing a cause. Only report identical decoded RGB when exact coverage includes both complete inputs and `quality.perfect` is true. Audio and differences invisible on black are outside this measurement.
