# 07 · Back up and restore projects

**What to build** — Download an editable project and open it as a separate copy.

**Blocked by** — [03 Recover work after refresh](03-recover-work-after-refresh.md)

**Status** — Proposed for review

## Acceptance criteria

- [ ] Use the same versioned format as storage. Include all musical state, exclude device preferences and transient UI.
- [ ] Round-trip an empty and a populated project. Reject corrupt, oversized or unsupported files without mutating the library.
- [ ] Add a repeatable check of the delivered behavior and pass the production build.
