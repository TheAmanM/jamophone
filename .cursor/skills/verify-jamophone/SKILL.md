---
name: verify-jamophone
description: Drive Jamophone's production UI in isolated Playwright browsers when changing the editor, library, timeline, playback or export. Collect Playwright evidence and distinguish covered journeys from remaining acceptance work.
---

## Launch

From the repo root, use Node 24. In a fresh checkout run `npm ci` and `npx playwright install chromium --only-shell`. Use existing dependencies in a shared checkout. Run **`npm test -- -c playwright.acceptance.config.ts`** for the ten song journeys in Chromium. The default `npm test` includes all ten plus individual feature specs. No sign-in, seed files or running dev server required.

The Playwright setup runs `npm run build` with an isolated temporary output directory, starts Vite preview on an OS-assigned loopback port, and prints the URL and evidence directory. Each test gets a new browser context. Leave PLAYWRIGHT_PORT unset for concurrent runs. An explicitly selected port must be free. If Vite reports another build for this project, wait for that build to finish and rerun the command.

## Doctor

Run `npm test -- -c playwright.acceptance.config.ts --list` to check discovery. Each workflow first requests the root of the new preview, checks the HTTP response and waits for the Jamophone heading and enabled New project button. This read-only check runs before editing anything. A build failure, missing browser or broken Welcome screen blocks verification. After a failure rerun the affected journey in a fresh invocation.

## Drive

Use the [feature map](features/README.md) to select a journey. Run `npm test -- -c playwright.acceptance.config.ts --repeat-each=2` to check repeatability.

For cross-browser coverage, install the additional engines with `npx playwright install firefox webkit`. Run the journeys separately in each engine. Some individual feature specs outside this directory require Chromium's DevTools Protocol.

```sh
npm test -- -c playwright.acceptance.config.ts --browser=firefox --timeout=60000
npm test -- -c playwright.acceptance.config.ts --browser=webkit --timeout=60000
```

The fixture and UI helpers live in `tests/workflow/editor.ts`. Use roles and accessible names. For canvas-like controls use the displayed grid, key and ruler geometry. Wait for observable changes in the UI, files or signal. Never mutate project state in page scripts or use sleep-based assertions.

## Evidence

Playwright saves each journey's trace and final screenshot under the printed `test-results/<run-id>/`. The trace contains the actions and intermediate DOM snapshots. Audio journeys retain per-channel measurements in `signal.json`. The restore journey keeps the actual `Untitled.jamophone.json` download. The export journey keeps the downloaded `Untitled.wav` and its decoded measurements in `wav.json`. Open a saved trace with `npx playwright show-trace path/to/trace.zip`. Report the exact command, run directory, test counts and unverified work. UI state alone cannot prove persistence or sound.

## Cleanup

The runner closes its browser contexts and preview and removes its temporary build on success or failure. It keeps evidence, including failed attempts. Verify the named run directory still contains the traces. Never stop unrelated Vite or Chromium processes. Avoid changing the shared app, dependencies or index during a verification pass.

## Coverage and maintenance

The [playback journeys](features/playback.md) measure live Web Audio output. The [recording journey](features/export.md) decodes the downloaded stereo file independently. These checks measure the signal before physical output. They cannot certify speakers, headphones or subjective listening quality. Playwright WebKit does not certify Safari.

For browser storage quota failure and suspended audio recovery, run `npm test -- -g 'a real quota failure|recover after the browser suspends audio'` in Chromium. These separate feature specs exercise retry and resume. A quota limit does not cover every way a browser can deny storage.

Use `/maintain-verification-skill` when available. Review the map against the UI source and run each mapped feature, even when labels look unchanged. Keep failures visible, distinguish product regressions from obsolete selectors and rerun every correction against a fresh build.
