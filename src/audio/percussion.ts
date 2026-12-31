import { oscillator } from './oscillator'
import type { MusicalEvent } from '../notes'
import type { Strike, Voice } from './voice'

type Hit = Extract<MusicalEvent, { kind: 'hit' }>

export function playHit({ output, event, when }: Strike<Hit>): Voice {
  const { source, level, voice } = oscillator(output, when)
  const low = 60 * 1.65 ** event.hit
  source.frequency.setValueAtTime(low * 3, when)
  source.frequency.exponentialRampToValueAtTime(low, when + 0.035)
  level.setValueAtTime(0, when)
  level.linearRampToValueAtTime(0.22, when + 0.001)
  level.exponentialRampToValueAtTime(0.0001, when + 0.11)
  source.start(when)
  source.stop(when + 0.11)
  return voice
}
