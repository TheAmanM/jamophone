import { STEPS_PER_BAR, type Project } from '../model'
import { musicalEvents, type MusicalEvent } from '../notes'
import type { Voice } from './voice'
import type { Mixer } from './mixer'

interface Scheduled {
  event: MusicalEvent
  when: number
  end: number
  voice: Voice
}

const rowKey = (event: MusicalEvent) => `${event.layerId}:${event.kind}:${event.kind === 'note' ? event.pitch : event.hit}`
const LOOKAHEAD = 0.15
// Leave time to construct the first voices before Chromium renders the attack.
export const START_LEAD = 0.015

/** The timer only fills the queue. Every boundary, including a wrap, is
 * calculated directly from the same audio-clock origin as the playhead. */
export class Scheduler {
  private starts: MusicalEvent[][] = []
  private voices = new Set<Scheduled>()
  private origin = 0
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
    return ((now - this.origin) / this.stepSeconds) % this.starts.length
  }

  get step() { return this.position(Math.max(this.startTime, this.context.currentTime)) }

  start(project: Project, step: number) {
    this.stop()
    this.update(project, step)
    this.timer = window.setInterval(this.queue, 25)
  }

  stop() {
    window.clearInterval(this.timer)
    for (const { voice } of this.voices) voice.cancel()
    this.voices.clear()
  }

  update(project: Project, seek?: number) {
    const starts: MusicalEvent[][] = Array.from({ length: project.bars * STEPS_PER_BAR }, () => [])
    const events = musicalEvents(project)
    for (const event of events) starts[event.start].push(event)

    const now = this.context.currentTime
    if (seek !== undefined) this.startTime = now + START_LEAD
    const at = Math.max(this.startTime, now)
    const step = (seek ?? this.position(at)) % starts.length
    this.starts = starts
    this.stepSeconds = 60 / project.bpm / 4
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
      if (when <= now) {
        if (event.kind === 'hit' && starts[event.start]?.some(e => rowKey(e) === rowKey(event))) continue
        const note = sustained.get(rowKey(event))
        if (note && entry.end > now) {
          const end = this.origin + (note.start + note.duration) * this.stepSeconds
          if (Math.abs(end - entry.end) > 1 / this.context.sampleRate) voice.endAt?.(end)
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
      const when = now + START_LEAD
      if (when < this.origin + (note.start + note.duration) * this.stepSeconds) this.strike(note, note.start, when)
    }
    if (at > now && Number.isInteger(step)) {
      for (const event of starts[step]) if (event.kind === 'hit') this.strike(event, step, at)
    }
    this.queue()
  }

  private strike(event: MusicalEvent, index: number, when: number) {
    const end = this.origin + (index + event.duration) * this.stepSeconds
    const voice = this.mixer.play(event, when, end)
    this.voices.add({ event, when, end, voice })
  }

  private queue = () => {
    for (const entry of this.voices) if (entry.voice.ended) this.voices.delete(entry)
    const now = this.context.currentTime
    // After a throttled tab wakes, skip expired steps instead of firing a burst.
    this.next = Math.max(this.next, Math.floor((now - this.origin) / this.stepSeconds))
    while (this.origin + this.next * this.stepSeconds < now + LOOKAHEAD) {
      const when = Math.max(now, this.origin + this.next * this.stepSeconds)
      for (const event of this.starts[this.next % this.starts.length]) this.strike(event, this.next, when)
      this.next++
    }
  }
}
