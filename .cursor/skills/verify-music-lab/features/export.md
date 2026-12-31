# WAV export

## Sub-features

Save and reload a multitrack song, download repeated audio and measure the stereo recording.

## How to get to it (user POV)

Start a four-bar project at 120 BPM. In bars one and three, draw Piano C4 then C5 and pan fully left. In bars two and four, draw the same pitches on a Square synth panned fully right. Start each note on the downbeat and hold it for six sixteenths. Mute a kick placed in the first rest. Turn on Metronome and Count in for one bar in Settings.

Wait for Saved in this browser and reload. Check layer counts, mute and monitoring preferences. Choose Export, keep WAV selected, choose 2× and confirm the 16-second stereo estimate. Download WAV.

## Driving it with Playwright

Run `npm test -- -c playwright.acceptance.config.ts -g 'save a stereo song'`. Keep the actual `Untitled.wav` and compare `wav.json` with the expected score.

- Two loops span 768,000 stereo frames at 48 kHz, within one frame. The file uses 16-bit samples.
- Every bar starts within 20 ms of the downbeat. The strongest frequency between 150 and 600 Hz should fall within 3 Hz of C4 or C5 as written.
- Each sounding channel exceeds 0.001 RMS, sustains into the sixth step and peaks below 0.99. The opposite channel and second half of each bar remain silent.

## Gotchas

Decode the browser download at its original sample rate. Measuring live playback alone misses export errors. The muted kick, count-in and metronome must stay out of the file. Alternate channels so swapped or collapsed stereo fails even when both channels contain audio.
