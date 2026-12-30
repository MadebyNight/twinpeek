# TwinPeek

Keep the app usable from a single downloaded HTML file. No uploads, runtime CDN requests, tracking, or account requirements. The demo must work without local media.

- Edit the sources in `src/`. Run `npm ci` and `npm run build` with Node 22+. Never hand-edit generated HTML.
- Keep UI copy in English and Simplified Chinese. Maintain keyboard and pointer access.
- Use A's clock as the reference. A positive offset samples a later frame of B. Only use the interval where both tracks are present.
- For media or rendering changes, run `npm test` and `npm run test:e2e` after building. The browser test needs Chromium (`npx playwright install chromium`) or a local Chrome installation.
- Use generated media for fixtures. Keep real recordings, reports, and filenames out of patches.
