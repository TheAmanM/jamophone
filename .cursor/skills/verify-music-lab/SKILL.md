---
name: verify-music-lab
description: Drive Music Lab's production UI in isolated Chromium when changing the editor, library, timeline or playback. Collect Playwright evidence and distinguish covered journeys from remaining acceptance work.
---

## Launch

From the repo root, use Node 24. In a fresh checkout run `npm ci` and `npx playwright install chromium --only-shell`. Use existing dependencies in a shared checkout. Run **`npm test -- -c playwright.acceptance.config.ts`** for all eight song journeys. This includes playback, focus restoration and reload, which require tickets 02–05 in the build. During integration, `npm test` runs the default specs including five editor journeys. A green default run alone does not establish song acceptance. No sign-in, seed files or running dev server required.

The Playwright setup runs `npm run build` with an isolated temporary output directory, starts Vite preview on an OS-assigned loopback port, and prints the URL and evidence directory. Each test gets a new browser context. Leave PLAYWRIGHT_PORT unset for concurrent runs. An explicitly selected port must be free.

## Doctor

Run `npm test -- -c playwright.acceptance.config.ts --list` to check discovery. Each workflow first requests the root of the new preview, checks the HTTP response and waits for the Music Lab heading and enabled New project button. This read-only check runs before editing anything. A build failure, missing browser or broken Welcome screen blocks verification. After a failure rerun the affected journey in a fresh invocation.

## Drive

Use the [feature map](features/README.md) to select a journey. Run `npm test -- -c playwright.acceptance.config.ts --repeat-each=2` to check repeatability. The fixture and UI helpers live in `tests/workflow/editor.ts`. Use roles and accessible names. For canvas-like controls use the displayed grid, key and ruler geometry. Wait for observable changes in the UI, files or signal. Never mutate project state in page scripts or use sleep-based assertions.

## Evidence

Playwright saves each journey's trace and final screenshot under the printed `test-results/<run-id>/`. The trace contains the actions and intermediate DOM snapshots. Open a saved trace with `npx playwright show-trace path/to/trace.zip`. Report the exact command, run directory, test counts and unverified work. UI state alone cannot prove persistence or sound.

## Cleanup

The runner closes its browser contexts and preview and removes its temporary build on success or failure. It keeps evidence, including failed attempts. Verify the named run directory still contains the traces. Never stop unrelated Vite or Chromium processes. Avoid changing the shared app, dependencies or index during a verification pass.

## Coverage and maintenance

The song journeys cover Chromium editing, navigation, reload, 16 bars and the first audible loop. Storage denial, portable backups, interrupted audio, mix isolation and WAV delivery remain outside this initial suite. Firefox and Safari remain unverified. Playwright WebKit alone cannot certify Safari. No physical speaker or subjective listening checks have been performed.

The [playback journey](features/playback.md) measures output before and after an edit. Extend it with mute, solo and channel levels once mixing lands. Decode the downloaded WAV at its native rate. Check both channels, note placement, rests and duration within one sample frame. Four bars at 120 BPM played twice should span 16 seconds.

Use `/maintain-verification-skill` when available. Review the map against the UI source and run each mapped feature, even when labels look unchanged. Keep failures visible, distinguish product regressions from obsolete selectors and rerun every correction against a fresh build.
