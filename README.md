# [Jamophone](https://jamophone.vercel.app)

[![Jamophone surrounded by colorful notes on a piano roll](public/og.png)](https://jamophone.vercel.app)

**Draw a beat. Play a riff. Catch the one you almost lost.**

Jamophone is a browser-based music sequencer. Draw notes on a grid, tap out a rhythm on the pads, or play a melody on your computer keyboard. If you stumble onto something good before you hit Record, press **Capture** to add what you just played to the loop.

## Edit and export your first loop

1. [Open Jamophone](https://jamophone.vercel.app) and choose **Open sample project** to load *Sunday loop*, a four-bar song at 92 BPM.
2. Press **Space** to play. Mute the marimba for one pass, then bring it back to hear how it fits with the other instruments.
3. Open the marimba layer and draw a new melody in the last bar. Listen for how it leads back into the first.
4. Choose **Export** and select **WAV** to share the audio or **Project** to save an editable `.jamophone.json` file.

Jamophone saves your work in this browser. Before clearing site data or switching browsers, download a project file. Choose **Import from file** to continue editing it later.

## Run locally

Jamophone uses React, TypeScript, Vite, and the Web Audio API. With Node.js 22.12+ and npm installed, run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. No account or API keys required.

### Build and test

```sh
npm run build
npx playwright install chromium
npm test
```

The build runs `npm run lint` on the application and Vite config, then `npm run typecheck` on both the application and the Playwright suite. Run either command separately for faster feedback. The test suite builds the app before launching Chromium.

## Source layout

- `src/views/` contains the welcome screen, project library, and editor. Editor-only UI stays in `views/editor/`.
- `src/components/` holds shared controls and artwork. Modal flows live in `src/dialogs/`.
- `src/hooks/` holds keyboard shortcuts, timeline behavior, recording sessions, and persistence.
- `src/shortcuts.ts` defines every keyboard shortcut once, for the handlers, button hints, tooltips and help.
- `src/audio/` contains playback, synthesis, mixing, device routing, and export.
