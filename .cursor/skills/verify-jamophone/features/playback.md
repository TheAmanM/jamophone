# Playback

## Sub-features

Hear changes to a repeating phrase and isolate instruments in a live stereo mix.

## How to get to it (user POV)

Start a one-bar project at 120 BPM.

- For the phrase, draw six steps of Piano C4 at the start, play through a repeat, pause and return to the start. Undo the stroke, draw C5 in its place and reduce Volume from 80 to 20 in Sound.
- For the mix, sustain Piano C4 and Synth C5 for a bar. Choose the Square synth preset for a stable fundamental. Pan the piano fully left and the synth fully right. In the arrangement play both, mute each and both, unmute them, solo the synth and restore the full mix.

## Driving it with Playwright

Run `npm test -- -c playwright.acceptance.config.ts -g 'hear a repeating|stereo mix'`. Inspect each `signal.json` beside its trace.

- The first note and its repeat should peak near 262 Hz. The rest should have less than 1% of the first note's RMS. The quieter edit should peak near 523 Hz at less than half the original RMS.
- An audible channel must exceed 0.001 RMS and retain its expected pitch. A muted or excluded channel must fall below 0.00001 RMS. Both channels must return after solo.

## Gotchas

The observer forwards the native destination connection unchanged and sends a second branch to two analysers with no downstream output. Each reading waits for a fresh 8192-sample window on the audio clock and checks the playhead in the same browser evaluation. Mix changes happen without stopping or seeking. Pitch precision is limited by the FFT bin width. The loop check allows for the position within a sixteenth. Use the playback-timing suite's sample-level checks for precise onset timing.
