# Playback

## Sub-features

Hear a repeating note, check the intervening rest and hear an edit one octave higher.

## How to get to it (user POV)

Create a one-bar project at 120 BPM. Add Piano, draw C4 over six steps starting at the first step and press Play. After a repeat, pause, return to the start, undo and draw C5 over the same steps. Press Play again.

## Driving it with Playwright

Run `npm test -- -c playwright.acceptance.config.ts -g 'hear a repeating'`. Inspect `signal.json` beside the trace. The first two sounding windows should peak near 262 Hz and the last near 523 Hz. The RMS during the rest must be below 1% of the first note.

## Gotchas

The observer forwards the original native Web Audio connection and fans the destination-bound signal out to an analyser with no downstream connection. The test reads the playhead and analyser in one browser evaluation. The 8192-sample FFT rounds pitches to frequency bins. The audio clock comparison allows for the sampling windows within a step range. It checks for a repeat, while precise onset timing requires sample-level evidence.
