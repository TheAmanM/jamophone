# Navigation

## Sub-features

Enter a layer by keyboard, open shortcuts, switch instruments and use browser history with reduced motion.

## How to get to it (user POV)

Choose Play with an example. Press Enter on Piano, then ? to see shortcuts. Press Escape and choose Switch to Bass. Use browser Back and Forward.

## Driving it with Playwright

Run `npm test -- -g 'navigate the example'`. The piano grid gains focus without an opening animation. The shortcuts heading gains focus. Back shows the arrangement and Forward opens the focused Bass grid.

## Gotchas

The example must be opened explicitly. Focus restoration after dismissing shortcuts or returning to the arrangement was missing in the initial Chromium run. Check both paths again during final acceptance.
