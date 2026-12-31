import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { STEPS_PER_BAR, type Project } from '../model'
import { Scheduler } from './scheduler'

type Listener = (pos: number, struck: number | null) => void

/** One audio session per open editor. Only a user gesture can open the device. */
function createTransport(project: Project, setPlaying: (playing: boolean) => void, toast: (message: string) => void) {
  const pos = { current: 0 }, held = { current: false }
  const listeners = new Set<Listener>()
  let context: AudioContext | undefined
  let scheduler: Scheduler | undefined
  let pending: number | undefined
  let playing = false
  let firstStrike = false

  function subscribe(fn: Listener) {
    listeners.add(fn)
    fn(pos.current, null)
    return () => { listeners.delete(fn) }
  }

  function emit(step: number, struck: number | null = null) {
    pos.current = step
    for (const fn of listeners) fn(step, struck)
  }

  function tick() {
    if (!playing || held.current || !scheduler) return
    const step = scheduler.step
    const index = Math.floor(step)
    emit(step, firstStrike || index !== Math.floor(pos.current) ? index : null)
    firstStrike = false
  }

  function restart() {
    if (!playing || held.current) return
    scheduler!.start(project, pos.current)
    // Wait until the playing views have subscribed before pulsing step zero.
    firstStrike = Number.isInteger(pos.current)
  }

  function seek(step: number) {
    emit(Math.max(0, Math.min(project.bars * STEPS_PER_BAR - 0.01, step)))
    restart()
  }

  function hold(value: boolean) {
    if (value === held.current) return
    held.current = value
    if (value) scheduler?.stop()
    else restart()
  }

  function update(next: Project) {
    if (project.layers === next.layers && project.bpm === next.bpm && project.bars === next.bars) return
    project = next
    if (playing && !held.current) {
      scheduler!.update(project)
      tick()
    } else if (pos.current >= project.bars * STEPS_PER_BAR) {
      emit(pos.current % (project.bars * STEPS_PER_BAR))
    }
  }

  function dispose() {
    window.clearTimeout(pending)
    pending = undefined
    scheduler?.stop()
    scheduler = undefined
    if (context) {
      context.onstatechange = null
      void context.close().catch(() => {})
      context = undefined
    }
    playing = false
  }

  function interrupted() {
    tick()
    dispose()
    setPlaying(false)
    toast('Audio paused. Allow sound in your browser and press Play to try again.')
  }

  async function toggle() {
    if (pending !== undefined) return dispose()
    if (playing) {
      tick()
      scheduler!.stop()
      playing = false
      setPlaying(false)
      return
    }

    let audio: AudioContext
    try { audio = context ??= new AudioContext() }
    catch { return interrupted() }
    // Some autoplay policies leave resume() pending indefinitely.
    pending = window.setTimeout(interrupted, 2000)
    try {
      if (audio.state !== 'running') await audio.resume()
      if (context !== audio) return
      if (audio.state !== 'running') return interrupted()
      window.clearTimeout(pending)
      pending = undefined
      scheduler ??= new Scheduler(audio)
      audio.onstatechange = () => {
        if (playing && audio.state !== 'running') interrupted()
      }
      playing = true
      setPlaying(true)
      restart()
    } catch {
      if (context === audio) interrupted()
    }
  }

  return { controls: { pos, held, subscribe, toggle, seek, hold }, update, tick, dispose }
}

export function useTransport(project: Project, toast: (message: string) => void) {
  const [playing, setPlaying] = useState(false)
  const [transport] = useState(() => createTransport(project, setPlaying, toast))
  useLayoutEffect(() => transport.dispose, [transport])
  useLayoutEffect(() => transport.update(project), [transport, project])
  useEffect(() => {
    if (!playing) return
    let frame: number
    const draw = () => {
      transport.tick()
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [transport, playing])
  return useMemo(() => ({ ...transport.controls, playing }), [transport, playing])
}

export type Transport = ReturnType<typeof useTransport>
