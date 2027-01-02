# Event anchored visual regression

Use this when independent Playwright recordings begin at different moments. Pick the same visible event in a reference recording, a second normal recording, and the candidate. Frame numbers start at zero in each **original** file. TwinPeek compares an equal-length window beginning at these anchors. It does not automatically identify UI events or correct different playback speeds.

Create `event.json` beside the normal recording.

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

`fps` is the constant recording frame rate. `referenceFrame` is the event in A. `candidateFrame` is the same event in B. `control.frame` is the event in a separate normal recording. `frames` is the number of frames to inspect after the event. The ending frame is excluded. The normal recording path resolves relative to the JSON file. Keep the normal recording separate from A and B. The default multiplier is 2.

The browser's **Save CI profile** downloads `profile.json` after you select a normal control and finish an exact check. Place that JSON beside the normal recording before using the CLI, or edit `control.path` to a path relative to the JSON file. The browser does not copy recordings into the profile.

Build TwinPeek, then run a comparison directly on the untrimmed recordings.

```sh
npm ci
npm run build
node bin/twinpeek.mjs ci A-reference.webm B-candidate.webm --profile event.json --png diff.png --json result.json --report report.html
```

TwinPeek first compares A with the normal control over the selected window at zero threshold. It multiplies that peak mean RGB difference by `thresholdMultiplier` and uses the result as the candidate threshold. A threshold that reaches 1 is rejected, since it would let every possible difference pass. The measured recording frame rate must match `fps`. The candidate run uses A's frame numbers, the frame offset derived from the two event anchors, and the same window. JSON, the offline report, and the CI summary include the event, control peak, threshold, and original B frame range. If the threshold is too high, a small real change can be missed. Review the normal control and candidate evidence for each new page or recording setup.

Exit codes are 0 for no change above the calibrated threshold, 1 for change, 2 for incompatible media, 3 for incomplete coverage, and 4 for invalid configuration or output paths. The verdict applies only to the selected window. Recording dimensions and constant frame rates must match. The browser must decode the recording format. A completed window does not certify any frames outside it.

In the included Playwright checkout experiment, A's event occurs at frame 6 and B's at frame 0. The 60-frame comparison spans A frames `[6,66)` and B frames `[0,60)`. A finding at A frame 34 therefore refers to original B frame 28. The normal A/C peak was `0.002638191`, yielding threshold `0.005276382` at multiplier 2. The anomalous B recording changed for four frames, beginning at B frame 28. Two other normal recordings stayed within tolerance. These values are evidence for that recording setup, not a universal threshold.
