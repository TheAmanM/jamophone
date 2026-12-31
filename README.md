# [Jamophone](https://jamophone.vercel.app)

[![Jamophone surrounded by colorful notes on a piano roll](public/og.png)](https://jamophone.vercel.app)

**Draw a beat. Play a riff. Catch the one you almost lost.**

Jamophone is a browser-based music sequencer. Draw notes on a grid, tap out a rhythm on the pads, or play a melody on your computer keyboard. If you stumble onto something good before you hit Record, press **Capture** to add what you just played to the loop.

## Edit and export your first loop

1. [Open Jamophone](https://jamophone.vercel.app) and choose **Play with an example** to load *Sunday loop*, a four-bar song at 92 BPM.
2. Press **Space** to play. Mute the marimba for one pass, then bring it back to hear how it fits with the other instruments.
3. Open the marimba layer and draw a new melody in the last bar. Listen for how it leads back into the first.
4. Choose **Export** and select **WAV** to share the audio or **Project** to save an editable `.jamophone.json` file.

Jamophone saves your work in this browser. Before clearing site data or switching browsers, download a project file. Choose **Open a file** to continue editing it later.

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
