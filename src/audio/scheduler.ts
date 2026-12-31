import { STEPS_PER_BAR, type Layer, type Project } from '../model'
import { musicalEvents, type MusicalEvent } from '../notes'
import { playVoice, type Voice } from './voice'

interface Scheduled {
  event: MusicalEvent
  when: number
  end: number
  voice: Voice
}

const rowKey = (event: MusicalEvent) => `${event.layerId}:${event.kind}:${event.kind === 'note' ? event.pitch : event.hit}`
const LOOKAHEAD = 0.15

/** The timer only fills the queue. Every boundary, including a wrap, is
 * calculated directly from the same audio-clock origin as the playhead. */
export class Scheduler {
  private readonly master: GainNode
  private layers = new Map<string, Layer>()
  private starts: MusicalEvent[][] = []
  private voices = new Set<Scheduled>()
  private origin = 0
  private stepSeconds = 0
  private next = 0
  private timer?: number

  constructor(private context: AudioContext) {
    this.master = context.createGain()
    this.master.connect(context.destination)
  }

  private position(now: number) {
    return ((now - this.origin) / this.stepSeconds) % this.starts.length
  }

  get step() { return this.position(this.context.currentTime) }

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
    this.layers = new Map(project.layers.map(layer => [layer.id, layer]))

    const now = this.context.currentTime
    const step = (seek ?? this.position(now)) % starts.length
    this.starts = starts
    this.stepSeconds = 60 / project.bpm / 4
    this.origin = now - step * this.stepSeconds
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
          entry.end = end
          sustained.delete(rowKey(event))
          continue
        }
      }
      voice.cancel()
      this.voices.delete(entry)
    }
    for (const note of sustained.values()) this.strike(note, note.start, now)
    if (seek !== undefined && Number.isInteger(step)) {
      for (const event of starts[step]) if (event.kind === 'hit') this.strike(event, step, now)
    }
    this.queue()
  }

  private strike(event: MusicalEvent, index: number, when: number) {
    const layer = this.layers.get(event.layerId)!
    const end = this.origin + (index + event.duration) * this.stepSeconds
    const voice = playVoice({ layer, event, output: this.master, when, end })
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
