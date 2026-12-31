# 05 · Extend and shorten loops

**What to build** — Select up to 16 bars, shorten a loop and restore the hidden notes by extending it again.

**Blocked by** — [01 Define what a note means](01-define-what-a-note-means.md)

**Status** — Proposed for review

## Acceptance criteria

- [ ] Keep existing bar lengths valid. Clip rendered events at the active boundary and wrap an out-of-range playhead.
- [ ] Check both views, scrubbing and zoom at 1, 4, 8 and 16 bars. Verify no note loss.
- [ ] Add a repeatable check of the delivered behavior and pass the production build.
