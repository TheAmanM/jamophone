# Music Lab · From drawing notes to a finished loop

Proposed scope for review. [Ticket index](roadmap.md)

## Problem statement

A musician can already draw, move and merge notes, arrange layers and scrub the timeline. They cannot hear a composition, trust it to survive closing the tab or take a recording away. The editor currently treats adjacent pitched cells as one note, so repeated strikes need an explicit distinction before saved files and playback rely on that representation.

## Solution

Keep the white, color-coded arrangement and dedicated layer views. Let a beginner hear edits immediately, return to a saved project, and share a WAV without setting up an account or learning a production suite.

## User stories

1. As a musician, I want to hear a first note on a click so I know what I drew.
2. As a musician, I want to stack notes so I can build chords.
3. As a musician, I want to join adjacent notes so I can sustain a sound.
4. As a musician, I want to split one pitch into two strikes so I can repeat it without silence.
5. As a musician, I want to draw successive drum hits so I can build a beat.
6. As a musician, I want to copy a phrase so I can vary it.
7. As a musician, I want to undo a gesture so I can experiment safely.
8. As a musician, I want to shorten a loop without losing its ending so I can focus on a phrase.
9. As a musician, I want to hear changes during playback so I can refine timing.
10. As a musician, I want to seek without breaking the beat so I can replay a passage.
11. As a musician, I want to isolate a layer so I can hear mistakes.
12. As a musician, I want to return to the full mix so I can check the harmony.
13. As a musician, I want to audition presets so I can choose a sound.
14. As a musician, I want to adjust levels and tone so parts sit together.
15. As a musician, I want to count in so I can follow the beat.
16. As a musician, I want to reopen my last saved song so I can keep working.
17. As a musician, I want to see failures so I can recover unsaved work.
18. As a musician, I want to duplicate a song so I can try alternatives.
19. As a musician, I want to back up and restore editable files so I can change browsers.
20. As a musician, I want to download a repeating WAV so I can use the loop elsewhere.
21. As a musician, I want to operate controls by keyboard so I can work without a mouse.

## Implementation decisions

- Use the existing sixteenth-note grid and one color per layer. Number bars without assuming chord names. Keep the current single-click navigation.
- Agree on stable IDs, explicit retriggers, discrete percussion hits and a shared interpretation of playable events before parallel work. Keep inactive steps when changing loop length.
- Use Web Audio time for scheduling and derive the visual position from it. Reuse the same instrument and mix behavior for offline WAV rendering. Live preview and count-in are monitoring aids.
- Store versioned project data in IndexedDB. Serialize sets explicitly. Persist lightweight settings locally. A downloaded project is portable across origins. Browser storage alone is not a backup.
- Prefer small synthesized voices or locally bundled sounds with clear usage rights. Do not expose unsupported controls as successful actions.

## Testing decisions

Test through two observable boundaries. Drive the app as a musician would, including navigation and reload, then inspect the resulting editable file and decoded WAV. Use a deterministic musical fixture for timing, joins, retriggers, muted tracks and repeats. Add focused timing and serialization checks where browser assertions cannot isolate a failure. Listen to each instrument. Existing checks are manual and the production build currently includes type checking. Add repeatable checks with the relevant tickets.

## Out of scope

Cloud sync, accounts, collaboration, recording, plug-ins, full MIDI editing and deployment. Proposed deferrals include MP3, MIDI export, stems, scale assistance and offline app installation. Revisit after the core loop works.

## Further notes

Work directly on main. Dependencies indicate what can proceed independently, not permission to launch parallel agents. Give shared editor state, transport and dialog changes explicit owners before concurrent implementation.
