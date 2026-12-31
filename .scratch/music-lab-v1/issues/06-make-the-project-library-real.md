# 06 · Make the project library real

**What to build** — First visit opens Welcome. Returning users see their saved library and can continue, search, duplicate, rename or delete a project.

**Blocked by** — [03 Recover work after refresh](03-recover-work-after-refresh.md)

**Status** — Proposed for review

## Acceptance criteria

- [ ] Keep examples opt-in. Persist independent duplicates, previews and recent ordering. Make delete undoable.
- [ ] Test no projects, back/forward, stale links, reload, concurrent tabs and failure recovery without overwriting newer edits.
- [ ] Add a repeatable check of the delivered behavior and pass the production build.
