---
name: twinpeek
description: Compare videos, screenshots and Playwright recordings locally. Use frame-by-frame video comparison to locate a visual regression or check compression quality. Return JSON, a diff PNG or an offline interactive report.
---

# Compare two local files

Prefer the MCP tool `twinpeek_compare` when connected. Pass absolute paths in `a` (baseline) and `b` (candidate). Otherwise use a local `twinpeek` executable or run the CLI in a built TwinPeek checkout. With Node 22+ and Chrome or Edge installed, the pinned release also runs directly via npm:

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.0/twinpeek-1.2.0.tgz twinpeek before.webm after.webm --exact --png change.png
```

- For verification use `exact: true` or `--exact`. Expect matching dimensions and, for video, the same constant frame rate, SDR and a whole-frame offset. Report unsupported inputs. Do not quietly switch to preview.
- For separate recordings, align the same visible event and state which frames you compared. Check any proposed noise threshold against both clean runs and a known fault. The [Playwright example](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.0/TwinPeek-Playwright-QA.zip) uses a page-specific anchor and 60-frame windows.
- Check `coverage.strategy`, `coverage.complete`, `coverage.fullInputs`, compared frame counts and both input lengths. Exact checks only overlapping frames. Report any unmatched portions. Preview can miss brief or fine changes.
- Report the first changed frame, changed frame count, peak time and score, and `peakBounds`. Frame numbers start at zero. `at` selects a frame on A without changing the scan. B plays at A plus `offset` seconds. If timing differs, consider a second comparison with `suggestedOffset` as the absolute offset and label it as adjusted.
- For compression checks, use an aligned original as A. Return PSNR and SSIM. Request `vmaf: true` only with local ffprobe and FFmpeg libvmaf. These metrics measure similarity to A.
- Set `threshold` to the caller's tolerance. The default is zero. `changed` means the normalized mean absolute RGB difference exceeds it. CLI exit 1 with `--fail-on-change` is a detected difference. Exit 2 or MCP `isError` indicates an unsuccessful comparison.
- For evidence, use new output paths in an existing directory. Use `png` for the difference or `mode: "side"` for context. Only request `report` when needed. It embeds **both original files**, including names and metadata.
- Inspect the frame before diagnosing a cause. Only report identical decoded RGB when exact coverage includes both complete inputs and `quality.perfect` is true. Audio and differences invisible on black are outside this measurement.
