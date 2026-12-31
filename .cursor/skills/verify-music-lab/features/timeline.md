# Timeline

## Sub-features

Scrub the ruler, zoom and fit, shorten a loop and recover hidden notes.

## How to get to it (user POV)

Create a piano layer. Set Loop to eight bars, open Piano and draw C4 on the last step. Drag the playhead along the ruler. Change Loop and use Zoom in and Fit in both views.

## Driving it with Playwright

Run `npm test -- -g 'scrub a long layer'`. At eight, four and one bars the ruler and transport agree on the final sixteenth. The ending disappears in shorter loops and reappears at step 127 when extended.

## Gotchas

The playhead slider is zero-based. The transport shows one-based bar, beat and step. Keep the pointer down until the ruler acknowledges the target step. Add 16 bars and step 255 when the longer loop ships.
