import { oscillator } from './oscillator'
import type { MusicalEvent } from '../notes'
import type { Strike, Voice } from './voice'

type Note = Extract<MusicalEvent, { kind: 'note' }>

export function playNote({ output, event, when, end }: Strike<Note>): Voice {
  const { source, level, voice } = oscillator(output, when)
  source.type = 'triangle'
  source.frequency.value = 440 * 2 ** ((event.pitch - 69) / 12)
  const attack = when + Math.min(0.005, (end - when) / 2)
  level.setValueAtTime(0, when)
  source.start(when)

  function endAt(time: number) {
    level.cancelScheduledValues(attack)
    level.linearRampToValueAtTime(0.09, attack)
    level.setValueAtTime(0.09, Math.max(attack, time - 0.012))
    level.linearRampToValueAtTime(0, Math.max(attack, time))
    source.stop(time)
  }
  endAt(end)
  voice.endAt = endAt
  return voice
}
