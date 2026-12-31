import type { Layer } from '../model'
import type { MusicalEvent } from '../notes'
import { playNote } from './pitched'
import { playHit } from './percussion'

export interface Strike<E extends MusicalEvent = MusicalEvent> {
  output: AudioNode
  layer: Layer
  event: E
  when: number
  end: number
}

export interface Voice {
  readonly ended: boolean
  cancel: () => void
  endAt?: (time: number, release: number) => void
}

export function playVoice(strike: Strike): Voice {
  const { event } = strike
  return event.kind === 'note' ? playNote({ ...strike, event }) : playHit({ ...strike, event })
}
