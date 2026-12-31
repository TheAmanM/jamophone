# Projects

## Sub-features

Create a blank song, rename it, filter the library and resume editing.

## How to get to it (user POV)

Choose New project on Welcome. Add a piano, open its strip and press Enter to draw middle C. Press Escape and use the project menu to rename the song. Select All projects.

## Driving it with Playwright

Run `npm test -- -g 'create, rename'`. The Morning song tile disappears for “night” and returns for “MORNING”. Opening it and choosing Piano reveals C4 at step zero.

## Gotchas

This journey stays in the same tab. It proves navigation within one session. A persistence check must wait for a committed save and reload before verifying the notes.
