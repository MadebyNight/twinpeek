---
name: twinpeek
description: Compare two local screenshots or screen recordings, locate a sampled visual regression, and return measurable evidence as JSON, a difference PNG, or an offline interactive report. Use for before-and-after UI checks, rendering changes, and video alignment.
---

# Compare two local files

Prefer the MCP tool `twinpeek_compare` when connected. Pass absolute paths in `a` (baseline) and `b` (candidate). Otherwise use a local `twinpeek` executable or run the CLI in a built TwinPeek checkout. With Node 22+ and Chrome or Edge installed, the pinned release also runs directly via npm:

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.1.0/twinpeek-1.1.0.tgz twinpeek before.webm after.webm --png change.png
```

- For exact same-size screenshot checks use `fullResolution: true` or `--full-resolution`. This compares RGB composited on black. Resize mismatches require a regular sampled comparison and explicit mention of the size change.
- For recordings, use `peakTime` to inspect the largest sampled change. `at` selects the exported instant on A without changing the scan. B plays at A plus `offset` seconds. If timing differs, consider a second comparison with `suggestedOffset` as the absolute offset, and label it as adjusted.
- Set `threshold` to the caller's tolerance. The default is zero. `changed` means the normalized mean absolute RGB difference exceeds it. CLI exit 1 with `--fail-on-change` is a detected difference. Exit 2 or MCP `isError` indicates an unsuccessful comparison.
- For evidence, use new output paths in an existing directory. Use `png` for the difference or `mode: "side"` for context. Only request `report` when needed. It embeds **both original files**, including names and metadata.
- Report the score, sampled time, offset, and paths. Inspect the exported frame before diagnosing a cause. A clean sample can miss a brief event between samples. Do not claim every frame matched.
