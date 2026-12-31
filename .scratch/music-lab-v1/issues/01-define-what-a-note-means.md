# 01 · Define what a note means

**What to build** — Draw a sustained note, two consecutive strikes and a drum pattern.

**Blocked by** — None

**Status** — Proposed for review

## Acceptance criteria

- [ ] Preserve existing merged cells and independent drum hits. Add an explicit pitched retrigger boundary that survives undo and redo.
- [ ] Expose one ordered musical event stream with pitch or hit, start and duration for playback and render. Test a chord, silence and a boundary crossing the loop end.
- [ ] Add a repeatable check of the delivered behavior and pass the production build.
