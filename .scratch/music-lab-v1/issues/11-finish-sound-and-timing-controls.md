# 11 · Finish sound and timing controls

**What to build** — Hear preset changes, tone, attack, release and space. Enable metronome and count-in.

**Blocked by** — [08 Mix layers and audition edits](08-mix-layers-and-audition-edits.md), [09 Play the pitched instruments](09-play-the-pitched-instruments.md), [10 Play the percussion instruments](10-play-the-percussion-instruments.md)

**Status** — Proposed for review

## Acceptance criteria

- [ ] Avoid clicks on live adjustments. Count in once and keep clicks out of the exported mix. Expose only supported output device choices.
- [ ] Verify settings after transport changes and fallback to default output on unsupported browsers. Test extremes without clipping.
- [ ] Add a repeatable check of the delivered behavior and pass the production build.
