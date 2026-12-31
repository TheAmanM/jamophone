import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Transport } from './timeline'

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
  /** Put the recent idea into the open layer. */
  capture: () => void
}

/** Rerenders only when the picked value changes. Pick existing fields rather than building new ones. */
export const useJamState = <T,>(jam: Jam, pick: (s: JamState) => T) => useSyncExternalStore(jam.subscribe, () => pick(jam.state()))

const REST: JamState = { held: new Set(), phase: 'idle', beat: 0, take: [], idea: [] }

/**
 * PLACEHOLDER. It drives the interface truthfully from real input and the real playhead,
 * but makes no sound and never writes to a layer. Replace the body and keep the Jam interface.
 */
export function useJam(transport: Transport, layerId: string | undefined, bpm: number, countIn: boolean, toast: (text: string) => void): Jam {
  const store = useMemo(() => {
    let state = REST, id = 0
    const listeners = new Set<() => void>()
    const set = (patch: Partial<JamState>) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()) }
    return {
      state: () => state, set, nextId: () => ++id,
      subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    }
  }, [])

  const jam = useMemo((): Jam => {
    const now = () => performance.now() / 1000
    const end = (strokes: readonly Stroke[], pitch: number, at: number) => strokes.map((s) => (s.pitch === pitch && s.end === null ? { ...s, end: at } : s))
    return {
      subscribe: store.subscribe, state: store.state,
      press(pitch) {
        const { held, phase, take, idea } = store.state()
        if (held.has(pitch)) return
        const stroke = { id: store.nextId(), pitch, end: null }
        const last = idea.reduce((t, s) => Math.max(t, s.end ?? Infinity), 0)
        store.set({
          held: new Set([...held, pitch]),
          take: phase === 'recording' ? [...take, { ...stroke, start: transport.pos.current }] : take,
          idea: phase === 'idle' ? [...(now() - last > 4 ? [] : idea.slice(-47)), { ...stroke, start: now() }] : idea,
        })
      },
      release(pitch) {
        const { held, take, idea } = store.state()
        if (!held.has(pitch)) return
        store.set({ held: new Set([...held].filter((p) => p !== pitch)), take: end(take, pitch, transport.pos.current), idea: end(idea, pitch, now()) })
      },
      record() {
        const { phase, take } = store.state()
        if (phase !== 'idle') {
          store.set({ phase: 'idle', take: [] })
          if (take.length) toast('Recording isn’t connected yet, so no notes were added.')
          return
        }
        store.set({ phase: countIn && !transport.playing ? 'count' : 'recording', beat: 4, take: [] })
        if (!transport.playing) transport.toggle()
      },
      capture() {
        if (!store.state().idea.length) return
        store.set({ idea: [] })
        toast('Capture isn’t connected yet, so no notes were added.')
      },
    }
  }, [store, transport, countIn, toast])

  useEffect(() => () => store.set(REST), [store, layerId])

  useEffect(() => {
    if (!transport.playing) return
    const count = setInterval(() => { if (store.state().phase === 'count') store.set({ beat: Math.max(1, store.state().beat - 1) }) }, 60000 / bpm)
    let last = transport.pos.current, first = true
    const off = transport.subscribe((pos) => {
      if (first) { first = false; return }
      const { phase, take } = store.state()
      if (phase === 'count') store.set({ phase: 'recording' })
      else if (phase === 'recording' && pos < last && take.some((s) => s.end === null)) {
        store.set({ take: take.flatMap((s) => (s.end === null ? [{ ...s, end: Math.ceil(last) }, { ...s, id: store.nextId(), start: 0 }] : [s])) })
      }
      last = pos
    })
    return () => { clearInterval(count); off() }
  }, [store, transport, bpm])

  /* Pausing also finishes the recording. */
  const { playing } = transport
  useEffect(() => {
    if (!playing) return
    return () => { if (store.state().phase !== 'idle') jam.record() }
  }, [playing])

  return jam
}
