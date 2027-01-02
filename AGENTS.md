# TwinPeek

For comparing files, see [docs/agents.md](docs/agents.md) and the [Agent Skill](skills/twinpeek/SKILL.md). The CLI and MCP server must use the same measurement rules as the browser API. Keep JSON stdout clean and update the agent tests when changing the result schema.

For independently recorded clips, keep original frame indices and use the [event profile](docs/profiles.md). Calibrate against a separate normal recording. A selected window may be complete while `coverage.fullInputs` is false. Never present a window verdict as a whole-file verdict. Keep `profile` evidence in JSON and offline reports. [GitHub Actions guidance](docs/actions.md) describes artifact and exit-code behavior.

Keep the app usable from a single downloaded HTML file. No uploads, runtime CDN requests, tracking, or account requirements. The demo must work without local media.

- Edit the sources in `src/`. Run `npm ci` and `npm run build` with Node 22+. Never hand-edit generated HTML.
- Keep UI copy in English and Simplified Chinese. Maintain keyboard and pointer access.
- Use A's clock as the reference. A positive offset samples a later frame of B. Only use the interval where both tracks are present.
- For media or rendering changes, run `npm test` and `npm run test:e2e` after building. For CLI or MCP changes run `npm run test:agent` too. For workflow changes run `npm run test:workflow`. The browser tests need Chromium (`npx playwright install chromium`) or a local Chrome installation.
- Use generated media for fixtures. Keep real recordings, reports, and filenames out of patches.
- For exact comparison changes, run `npm run test:precision` after the build with FFmpeg and libvpx-vp9. Keep preview and exact coverage distinct. Never substitute sampled results after a failed exact decode.
