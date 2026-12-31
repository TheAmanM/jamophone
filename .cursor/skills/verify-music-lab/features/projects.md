# Projects

## Sub-features

Create a blank song, rename it, filter the library and resume editing.

## How to get to it (user POV)

Choose New project on Welcome. Add a piano, open its strip and press Enter to draw middle C. Press Escape and use the project menu to rename the song. Revisit the root URL after the save completes. Projects should show only Morning song and offer Continue.

## Driving it with Playwright

Run `npm test -- -g 'create, rename'`. The Morning song tile disappears for “night” and returns for “MORNING”. Opening it and choosing Piano reveals C4 at step zero.

## Gotchas

For persistence, run `npm test -- -c playwright.acceptance.config.ts -g 'reload a shortened'`. Draw C4 on step 255 and C5 on step 2. Shorten to one bar, wait for Saved in this browser and reload the same URL. Only C5 should be active.

From the arrangement choose Export, Project and Download project. The version 2 JSON must include both notes. From All projects use Open a file to restore the exact download. Extend Untitled copy to 16 bars and verify C4 returns. Add a third note, revisit the root and choose Continue. The copy must retain three notes while the original still opens at one bar with just the two original notes when extended.
