# 03 · Recover work after refresh

**What to build** — Create a project, edit it and reload into the same saved composition.

**Blocked by** — [01 Define what a note means](01-define-what-a-note-means.md)

**Status** — Proposed for review

## Acceptance criteria

- [ ] Store versioned projects in IndexedDB, including retriggers, muted layers, sounds, hidden steps and order. Keep preferences separately in localStorage.
- [ ] Only acknowledge committed writes. Test rapid edits, immediate project switches, failed writes and a readable older version. Offer retry without dropping edits.
- [ ] Add a repeatable check of the delivered behavior and pass the production build.
