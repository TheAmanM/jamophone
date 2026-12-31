import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { useApp, type AppState } from '../app-state'
import { cell, isDrum, STEPS_PER_BAR, type Layer } from '../model'
import { toRuns } from '../notes'
import type { Transport } from '../audio/transport'

/** One played note. End is null for as long as it is held. */
export interface Stroke { id: number; pitch: number; start: number; end: number | null }

export interface JamState {
  /** MIDI pitches, or drum rows, that are down right now. */
  held: ReadonlySet<number>
  phase: 'idle' | 'count' | 'recording'
  /** Beats left before recording starts. Only meaningful while counting in. */
  beat: number
  /** Notes in the current recording, in loop steps. A note held over the loop end is split there. */
  take: readonly Stroke[]
  /** What was just played without recording, in seconds. Only relative times matter. */
  idea: readonly Stroke[]
}

/** Everything the deck and the grid need from live playing. */
export interface Jam {
  subscribe: (fn: () => void) => () => void
  state: () => JamState
  press: (pitch: number) => void
  release: (pitch: number) => void
  /** Start recording into the open layer, or finish the recording in progress. */
  record: () => void
  cancelRecording: () => void
  /** Put the recent idea into the open layer. */
  capture: () => void
}

/** Rerenders only when the picked value changes. Pick existing fields rather than building new ones. */
export const useJamState = <T,>(jam: Jam, pick: (s: JamState) => T) => useSyncExternalStore(jam.subscribe, () => pick(jam.state()))

const REST: JamState = { held: new Set(), phase: 'idle', beat: 0, take: [], idea: [] }

// Round only at commit. Preserve both sides of a join when overdubbing
// against an existing note, including notes beyond a shortened loop.
function aligned({ start, end }: Stroke, steps: number, snap: number, drum: boolean) {
  const round = (value: number) => Math.round(value / snap) * snap
  const from = round(start)
  const duration = drum ? 1 : Math.min(steps, Math.max(snap, round(end ?? start) - from))
  return { start: from % steps, duration }
}

function commit(app: AppState, layer: Layer, strokes: Stroke[], steps: number, snap: number) {
  if (!strokes.length) return
  const cells = new Set(layer.cells), retriggers = new Set(layer.retriggers)
  const drum = isDrum(layer)
  const starts = new Set<number>()
  for (const s of strokes) {
    const { pitch } = s
    const { start: from, duration: length } = aligned(s, steps, snap, drum)
    starts.add(cell(pitch, from))
    for (let i = 0; i < length; i++) cells.add(cell(pitch, (from + i) % steps))
  }
  if (!drum) {
    for (const run of toRuns(layer, steps + 1)) starts.add(cell(run.pitch, run.start))
    for (const c of starts) if (cells.has(c - 1)) retriggers.add(c)
  }
  if (cells.size === layer.cells.size && retriggers.size === layer.retriggers.size) {
    app.toast('Those notes are already in the loop.')
    return
  }
  app.checkpoint()
  app.patchLayer(layer.id, { cells, retriggers })
}

interface JamInputs { app: AppState; layer?: Layer; snap: number }

function session(transport: Transport['controls'], steps: number, layerId?: string) {
  let inputs: JamInputs
  function update(next: JamInputs) {
    if (next.layer?.id !== layerId) throw new Error('Recording session changed layers')
    inputs = next
  }
  let wasRunning = false
  let state = REST, id = 0, anchor = 0, cycle = 0
  let frame = 0, downbeat = 0
  const listeners = new Set<() => void>()
  const voices = new Map<number, { owners: number; sound: ReturnType<Transport['strike']> }>()
  const set = (patch: Partial<JamState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()) }
  const now = () => performance.now() / 1000
  const stroke = (pitch: number, start: number): Stroke => ({ id: ++id, pitch, start, end: null })
  const end = (notes: readonly Stroke[], pitch: number, at: number) =>
    notes.map(s => s.pitch === pitch && s.end === null ? { ...s, end: at } : s)

  function repeat(s: Stroke) {
    const { layer, snap } = inputs
    if (!layer) return
    const timing = { layerId: layer.id, ...aligned(s, steps, snap, isDrum(layer)) }
    // A strike rounded forward is still live on this pass.
    const eligible = (cycle + 1) * steps + Math.round(s.start / snap) * snap
    transport.overdub(isDrum(layer) ? { ...timing, kind: 'hit', hit: s.pitch } : { ...timing, kind: 'note', pitch: s.pitch }, eligible)
  }

  function sync() {
    const { step, beats, running } = transport.clock()
    if (state.phase === 'count' && running) {
      if (beats) {
        if (beats !== state.beat) set({ beat: beats })
      } else {
        cycle = Math.floor(step / steps)
        set({ phase: 'recording', take: [...state.held].map(p => stroke(p, downbeat)) })
      }
    }
    const next = Math.floor(step / steps)
    if (state.phase === 'recording' && next > cycle) {
      if (!isDrum(inputs.layer!)) set({ take: state.take.flatMap(s => {
        if (s.end !== null) return [s]
        const part = { ...s, end: steps }
        repeat(part)
        return [part, stroke(s.pitch, 0)]
      }) })
      cycle = next
    }
    return step % steps
  }

  function tick() {
    if (state.phase === 'idle') return
    sync()
    frame = requestAnimationFrame(tick)
  }

  function finish(discard = false) {
    if (state.phase === 'idle') return
    cancelAnimationFrame(frame)
    const at = sync()
    const { app, layer, snap } = inputs
    transport.overdub()
    if (!discard && layer && transport.clock().running) commit(app, layer, state.take.map(s => ({ ...s, end: s.end ?? at })), steps, snap)
    set({ phase: 'idle', take: [], beat: 0 })
  }

  function silence() {
    finish()
    for (const { sound } of voices.values()) sound.cancel()
    voices.clear()
    set({ held: new Set(), idea: state.idea.map(s => ({ ...s, end: s.end ?? now() })) })
  }

  const jam: Jam = {
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
    state: () => state,
    press(pitch) {
      const { layer } = inputs
      if (!layer) return
      const voice = voices.get(pitch)
      if (voice) { voice.owners++; return }
      const step = sync()
      const held = new Set([...state.held, pitch])
      if (state.phase === 'recording') {
        const note = stroke(pitch, step)
        set({ held, take: [...state.take, note] })
        transport.start()
        if (isDrum(layer)) repeat(note)
      } else if (state.phase === 'idle') {
        const time = now()
        const last = state.idea.reduce((t, s) => Math.max(t, s.end ?? Infinity), -Infinity)
        const idea = time - last > 4 ? [] : state.idea.slice(-47)
        if (!idea.length) anchor = step
        else anchor += (idea[0].start - state.idea[0].start) * inputs.app.project.bpm / 15
        set({ held, idea: [...idea, stroke(pitch, time)] })
      } else set({ held })
      if (state.held.has(pitch)) {
        const sound = transport.strike(layer.id, pitch)
        if (state.held.has(pitch)) voices.set(pitch, { sound, owners: 1 })
      }
    },
    release(pitch) {
      const voice = voices.get(pitch)
      if (!voice || --voice.owners) return
      voices.delete(pitch)
      voice.sound.release()
      const step = sync()
      const take = end(state.take, pitch, step)
      const released = take.findLast(s => s.pitch === pitch)
      if (released) repeat(released)
      set({ held: new Set(voices.keys()), take, idea: end(state.idea, pitch, now()) })
    },
    record() {
      if (state.phase !== 'idle') return finish()
      const { step, running, beats } = transport.clock()
      wasRunning = running
      downbeat = step % steps
      const count = running ? beats > 0 : inputs.app.settings.countIn
      cycle = Math.floor(step / steps)
      set({ phase: count ? 'count' : 'recording', beat: beats || 4,
        take: count ? [] : [...state.held].map(p => stroke(p, step % steps)), idea: [] })
      frame = requestAnimationFrame(tick)
      if (count || state.held.size) transport.start()
    },
    cancelRecording() {
      if (state.phase === 'idle') return
      finish(true)
      if (!wasRunning) transport.pause()
    },
    capture() {
      const { app, layer, snap } = inputs
      if (!layer || state.phase !== 'idle' || !state.idea.length) return
      const from = state.idea[0].start, until = now()
      const position = (t: number) => anchor + (t - from) * app.project.bpm / 15
      commit(app, layer, state.idea.map(s => ({ ...s, start: position(s.start), end: position(s.end ?? until) })), steps, snap)
      set({ idea: [] })
    },
  }

  function connect() {
    const off = transport.onStop(silence)
    const hide = () => { if (document.hidden) silence() }
    window.addEventListener('blur', silence)
    document.addEventListener('visibilitychange', hide)
    return () => {
      off()
      cancelAnimationFrame(frame)
      window.removeEventListener('blur', silence)
      document.removeEventListener('visibilitychange', hide)
      silence()
    }
  }
  return { jam, connect, silence, update }
}

export function useJam(transport: Transport, layer: Layer | undefined, snap: number): Jam {
  const app = useApp()
  const steps = app.project.bars * STEPS_PER_BAR
  // Starting playback changes transport.playing. Keep the recording session alive across that change.
  const { controls } = transport
  const store = useMemo(() => session(controls, steps, layer?.id), [controls, steps, layer?.id])
  useLayoutEffect(() => store.update({ app, layer, snap }))
  useLayoutEffect(() => store.connect(), [store])
  useLayoutEffect(() => { if (app.route.dialog) store.silence() }, [store, app.route.dialog])
  return store.jam
}
