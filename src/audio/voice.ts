import type { Layer } from '../model'
import type { MusicalEvent } from '../notes'
import { playNote } from './pitched'
import { playHit } from './percussion'

/** All times are seconds on output.context (live or offline). */
export interface Strike<E extends MusicalEvent = MusicalEvent> {
  output: AudioNode
  layer: Layer
  event: E
  when: number
  end: number
}

export interface Voice {
  readonly ended: boolean
  /** Silence a queued or sounding voice, including any release tail. */
  cancel: () => void
  /** Move the note-off without a fresh attack. One-shot hits can omit this. */
  endAt?: (time: number, release: number) => void
}

export function playVoice(strike: Strike): Voice {
  const { event } = strike
  return event.kind === 'note' ? playNote({ ...strike, event }) : playHit({ ...strike, event })
}
