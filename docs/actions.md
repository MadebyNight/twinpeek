# TwinPeek in GitHub Actions

Use the repository's composite action when Playwright or another test already writes two local recordings. It checks every frame in the selected range at source resolution and adds a short result to the job summary. It produces `diff.png` and `result.json` in a new evidence directory. A changed comparison fails the job after evidence upload.

```yaml
name: Visual regression
on: [pull_request]
permissions:
  contents: read
jobs:
  compare:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: '24'
      - name: Record the reference and candidate clips
        run: node scripts/record-example.mjs
      - name: Check the product event
        uses: MadebyNight/twinpeek@main
        with:
          a: recordings/reference.webm
          b: recordings/candidate.webm
          window: '60:120'
          threshold: '0.01'
          artifact-name: twinpeek-checkout-${{ github.run_id }}-${{ github.run_attempt }}
```

Replace the recording step with your own test. Both files must exist in the caller's workspace before this action starts. For a stable workflow, pin `MadebyNight/twinpeek` to a reviewed release tag or commit after this action is published. The composite action runs `npm ci`, builds the standalone app, and installs Chromium on the runner. It is intended for `ubuntu-latest` with Node 22 or newer. The caller does not need to install TwinPeek as a package. Any relative input or output path is interpreted from the caller's workspace. The action uses the checked-out TwinPeek repository at `github.action_path`, independent of the caller's package dependencies.

The optional `window` is a zero-based range on A's original timeline. Its start is included and its end is excluded. For separately recorded clips, use a profile to mark the same event in all recordings and calibrate against a normal control. Save a JSON file like this in your repository.

```json
{
  "name": "checkout-ready",
  "fps": 25,
  "referenceFrame": 6,
  "candidateFrame": 0,
  "control": { "path": "recordings/control.webm", "frame": 0 },
  "frames": 60,
  "thresholdMultiplier": 2
}
```

The normal control path is relative to the profile JSON file. `fps` is the recording's frame rate. The control and candidate should depict the same intended page state. The profile records the chosen anchors and calibration in `result.json` and the optional HTML report. See [profiles.md](profiles.md) for the exact profile contract.

```yaml
      - name: Check independently recorded clips
        uses: MadebyNight/twinpeek@main
        with:
          a: recordings/reference.webm
          b: recordings/candidate.webm
          profile: visual-profile.json
          artifact-name: twinpeek-event-${{ github.run_id }}-${{ github.run_attempt }}
```

`profile` cannot be combined with `window` or `threshold`. An unselected shortened clip produces exit code 3 for incomplete coverage. A selected window can pass or fail on its own and `result.json` still reports whether it covered both complete inputs. Exit codes are 0 for pass, 1 for detected change, 2 for incompatible input or comparison failure, 3 for incomplete coverage, and 4 for invocation or output failure. The action output `exit-code` carries that value, while the final action step preserves the failure status for normal CI gating.

By default the action uploads only `diff.png` and `result.json`, including when the comparison fails. It never uploads the source files. Set `upload-artifact: 'false'` to keep even those files on the runner. Set `report: 'true'` to create an offline `report.html`. This report embeds both original files so it is excluded from uploads. Set `upload-report: 'true'` only when you intend to send those embedded clips to GitHub Actions artifacts. An HTML report can only include a combined source size of up to 100 MiB. Give `artifact-name` a unique value for each action invocation within a job or matrix. Output files must be new because TwinPeek refuses to overwrite existing evidence.
