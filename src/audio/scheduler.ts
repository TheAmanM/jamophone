import { STEPS_PER_BAR, type Project } from '../model'
import { musicalEvents, type MusicalEvent } from '../notes'
import type { Voice } from './voice'
import { oscillator } from './oscillator'
import { HEADROOM } from './effects'
import type { Mixer } from './mixer'

type OverdubSlot = Map<string, { event: MusicalEvent; first: number }>

interface Scheduled {
  event: MusicalEvent
  when: number
  end: number
  preset: string
  release: number
  voice: Voice
}

const rowKey = (event: MusicalEvent) => `${event.layerId}:${event.kind}:${event.kind === 'note' ? event.pitch : event.hit}`
const LOOKAHEAD = 0.15
// Leave time to construct the first voices before Chromium renders the attack.
export const START_LEAD = 0.015

/** The timer only fills the queue. Every boundary, including a wrap, is
 * calculated directly from the same audio-clock origin as the playhead. */
export class Scheduler {
  // Uncommitted strikes enter the ordinary lookahead queue on the next
  // pass. Keep their first eligible beat when the same key is played again.
  private overdubs = new Map<number, OverdubSlot>()

  overdub(event?: MusicalEvent, eligible = 0) {
    if (!event) return this.overdubs.clear()
    const row = rowKey(event)
    const slot: OverdubSlot = this.overdubs.get(event.start) ?? new Map()
    const first = slot.get(row)?.first ?? eligible
    slot.set(row, { event, first })
    this.overdubs.set(event.start, slot)
  }

  private starts: MusicalEvent[][] = []
  private voices = new Set<Scheduled>()
  private clicks = new Map<Voice, number>()
  private metronome = false
  private startStep = 0
  private origin = 0
  private offset = 0
  private startTime = 0
  private stepSeconds = 0
  private next = 0
  private timer?: number

  constructor(private context: AudioContext, private mixer: Mixer) {}

  // An edit under the playhead can already have its own scheduled attack.
  covers(event: MusicalEvent) {
    for (const queued of this.voices) {
      if (!queued.voice.ended && rowKey(queued.event) === rowKey(event) && queued.event.start === event.start) return true
    }
    return false
  }

  private position(now: number) {
    if (now < this.startTime) return this.startStep
    return ((now - this.origin) / this.stepSeconds) % this.starts.length
  }

  // Keep the recording clock continuous across wraps and pattern/tempo edits.
  get elapsed() {
    return this.offset + (Math.max(this.startTime, this.context.currentTime) - this.origin) / this.stepSeconds
  }
  get beatsLeft() { return Math.min(4, Math.max(0, Math.ceil((this.startTime - this.context.currentTime) / (4 * this.stepSeconds)))) }

  get waiting() { return this.context.currentTime < this.startTime }
  get step() { return this.position(this.context.currentTime) }

  // Only the live scheduler creates monitor clicks. They share the master
  // level and peak protection, but never pass through an instrument or room.
  private click(when: number, accent: boolean) {
    const { source, level, voice } = oscillator(this.mixer.bus, when)
    source.frequency.value = accent ? 1500 : 1000
    level.setValueAtTime(0, when)
    level.linearRampToValueAtTime(.12 / HEADROOM, when + .001)
    level.exponentialRampToValueAtTime(.00001, when + .045)
    source.start(when)
    source.stop(when + .046)
    this.clicks.set(voice, when)
  }

  start(project: Project, step: number, metronome: boolean, countIn: boolean) {
    this.stop()
    this.update(project, metronome, step, countIn)
    this.timer = window.setInterval(this.queue, 25)
  }

  stop() {
    if (this.timer !== undefined) this.mixer.clearRoom()
    window.clearInterval(this.timer)
    this.timer = undefined
    this.overdubs.clear()
    for (const voice of this.clicks.keys()) if (!voice.ended) voice.cancel()
    this.clicks.clear()
    for (const { voice } of this.voices) voice.cancel()
    this.voices.clear()
  }

  update(project: Project, metronome: boolean, seek?: number, countIn = false) {
    const starts: MusicalEvent[][] = Array.from({ length: project.bars * STEPS_PER_BAR }, () => [])
    const events = musicalEvents(project)
    for (const event of events) starts[event.start].push(event)

    const now = this.context.currentTime
    const step = (seek ?? this.position(now)) % starts.length
    this.offset = seek === undefined ? this.elapsed - step : 0
    const beat = 60 / project.bpm
    // Preserve fractional beats remaining on a tempo edit during the count.
    // Only explicit Play requests a new count, never a seek or loop wrap.
    if (seek !== undefined) this.startTime = now + START_LEAD + (countIn ? STEPS_PER_BAR * beat / 4 : 0)
    else if (now < this.startTime) this.startTime = now + (this.startTime - now) * beat / (4 * this.stepSeconds)
    this.startStep = step
    this.metronome = metronome
    for (const [voice, time] of this.clicks) {
      if (time <= now) continue
      voice.cancel()
      this.clicks.delete(voice)
    }
    for (let i = STEPS_PER_BAR; i > 0; i -= 4) {
      const when = this.startTime - i * beat / 4
      if (when > now) this.click(when, i === STEPS_PER_BAR)
    }
    const at = Math.max(this.startTime, now)
    this.starts = starts
    this.stepSeconds = beat / 4
    this.origin = at - step * this.stepSeconds
    this.next = Math.floor(step) + 1

    // Keep sounding pitches through edits and tempo changes. Discard lookahead
    // and rebuild it from the committed pattern, never replaying elapsed hits.
    const sustained = new Map<string, MusicalEvent>()
    for (const event of events) {
      if (event.kind === 'note' && event.start <= step && step < event.start + event.duration) {
        sustained.set(rowKey(event), event)
      }
    }
    for (const entry of this.voices) {
      const { event, voice, when } = entry
      if (voice.ended) { this.voices.delete(entry); continue }
      const sound = this.mixer.sound(event.layerId)
      if (when <= now && sound && entry.preset === sound.preset) {
        if ((event.kind === 'hit' || entry.end <= now) && starts[event.start]?.some(e => rowKey(e) === rowKey(event))) continue
        const note = sustained.get(rowKey(event))
        if (note && entry.end > now) {
          const end = this.origin + (note.start + note.duration) * this.stepSeconds
          if (entry.release !== sound.release || Math.abs(end - entry.end) > 1 / this.context.sampleRate) {
            voice.endAt?.(end, sound.release)
            entry.release = sound.release
          }
          entry.event = note
          entry.end = end
          sustained.delete(rowKey(event))
          continue
        }
      }
      voice.cancel()
      this.voices.delete(entry)
    }
    for (const note of sustained.values()) {
      const when = Math.max(at, now + START_LEAD)
      if (when < this.origin + (note.start + note.duration) * this.stepSeconds) this.strike(note, note.start, when)
    }
    if (at > now && Number.isInteger(step)) {
      if (metronome && step % 4 === 0) this.click(at, step % STEPS_PER_BAR === 0)
      for (const event of starts[step]) if (event.kind === 'hit') this.strike(event, step, at)
    }
    this.queue()
  }

  private strike(event: MusicalEvent, index: number, when: number) {
    const end = this.origin + (index + event.duration) * this.stepSeconds
    const voice = this.mixer.play(event, when, end)
    const { preset, release } = this.mixer.sound(event.layerId)!
    this.voices.add({ event, when, end, voice, preset, release })
  }

  private queue = () => {
    for (const voice of this.clicks.keys()) if (voice.ended) this.clicks.delete(voice)
    for (const entry of this.voices) if (entry.voice.ended) this.voices.delete(entry)
    const now = this.context.currentTime
    // After a throttled tab wakes, skip expired steps instead of firing a burst.
    this.next = Math.max(this.next, Math.floor((now - this.origin) / this.stepSeconds))
    while (this.origin + this.next * this.stepSeconds < now + LOOKAHEAD) {
      const when = Math.max(now, this.origin + this.next * this.stepSeconds)
      if (this.metronome && this.next % 4 === 0) this.click(when, this.next % STEPS_PER_BAR === 0)
      const step = this.next % this.starts.length
      const pattern = this.starts[step]
      for (const event of pattern) this.strike(event, this.next, when)
      const extra = this.overdubs.get(step)
      if (extra) for (const [row, { event, first }] of extra) {
        if (this.offset + this.next >= first && !pattern.some(e => rowKey(e) === row)) this.strike(event, this.next, when)
      }
      this.next++
    }
  }
}
