# Music Lab implementation plan

[Product spec](spec.md) · Proposed tickets for review

Start with 01. Then playback, storage, editing and loop length can proceed independently. Each later ticket can begin as soon as its own blockers pass. Prioritize hearing a loop and recovering it after reload. Keep one writer per shared integration point on main.

1. [Define what a note means](issues/01-define-what-a-note-means.md) — Draw a sustained note, two consecutive strikes and a drum pattern. **Blocked by** none
2. [Hear the first loop](issues/02-hear-the-first-loop.md) — Press Play and hear pitched notes and drum hits in sync with the playhead using simple reference sounds. **Blocked by** 01
3. [Recover work after refresh](issues/03-recover-work-after-refresh.md) — Create a project, edit it and reload into the same saved composition. **Blocked by** 01
4. [Finish note editing](issues/04-finish-note-editing.md) — Drag edges, split or rejoin notes and copy, paste or duplicate a selection. **Blocked by** 01
5. [Extend and shorten loops](issues/05-extend-and-shorten-loops.md) — Select up to 16 bars, shorten a loop and restore the hidden notes by extending it again. **Blocked by** 01
6. [Make the project library real](issues/06-make-the-project-library-real.md) — First visit opens Welcome. Returning users see their saved library and can continue, search, duplicate, rename or delete a project. **Blocked by** 03
7. [Back up and restore projects](issues/07-back-up-and-restore-projects.md) — Download an editable project and open it as a separate copy. **Blocked by** 03
8. [Mix layers and audition edits](issues/08-mix-layers-and-audition-edits.md) — Hear Layer or All, mute, solo, pan, volume and master level while playing. **Blocked by** 02
9. [Play the pitched instruments](issues/09-play-the-pitched-instruments.md) — Pick and audition distinct sounds for the nine melodic instruments. **Blocked by** 02
10. [Play the percussion instruments](issues/10-play-the-percussion-instruments.md) — Hear the kit, bongos and shakers with distinct sounds per row and preset. **Blocked by** 02
11. [Finish sound and timing controls](issues/11-finish-sound-and-timing-controls.md) — Hear preset changes, tone, attack, release and space. Enable metronome and count-in. **Blocked by** 08 09 10
12. [Download a finished WAV](issues/12-download-a-finished-wav.md) — Export the arrangement mix for 1, 2, 4 or 8 repetitions. **Blocked by** 11
13. [Verify a complete song workflow](issues/13-verify-a-complete-song-workflow.md) — Create a song, edit it, reload, back it up, restore it and export audio in Chromium, Firefox and Safari. **Blocked by** 04 05 06 07 12
