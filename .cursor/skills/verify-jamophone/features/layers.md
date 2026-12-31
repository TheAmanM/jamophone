# Layers

## Sub-features

Draw sustained notes and separate drum hits, move a selection, reorder instruments and undo edits.

## How to get to it (user POV)

Start a new project. Choose Add instrument, select the instrument card and confirm. Open its strip to draw. Escape returns to the arrangement.

## Driving it with Playwright

Run `npm test -- -g 'draw two notes|reorder layers'`. The two notes move one step right and one semitone up. Each undo reverses one gesture. Duplicate the pair and transpose the new notes. Undo both edits and reload. Check the original pitches, starts and four-step lengths survived. Four adjacent kicks stay separate after moving the drum layer up, removing it and undoing removal.

## Gotchas

The strip and grid both render notes. Count only owned notes inside the active grid, excluding hover previews and ghost layers. Select the instrument's enclosing label because its artwork overlays the radio.
