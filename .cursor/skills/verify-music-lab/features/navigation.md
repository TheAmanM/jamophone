# Navigation

## Sub-features

Enter a layer by keyboard, open shortcuts, switch instruments and use browser history with reduced motion.

## How to get to it (user POV)

Choose See all projects, verify the empty library and choose Play with an example. Press Enter on Piano, then ? to see shortcuts. Press Escape and choose Switch to Bass. Use browser Back and Forward.

## Driving it with Playwright

Run `npm test -- -g 'navigate the example'`. The piano grid gains focus without an opening animation. The shortcuts heading gains focus. Back shows the arrangement and Forward opens the focused Bass grid.

## Gotchas

The example must be opened explicitly. Run `npm test -- -c playwright.acceptance.config.ts -g 'return focus'` to check keyboard continuity. Closing shortcuts should return focus to the grid. Escape, the Back button and browser Back should each restore focus to the layer strip. Once its transitions finish, pressing Enter without clicking or refocusing must reopen the grid.
