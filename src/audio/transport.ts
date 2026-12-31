import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { isDrum, STEPS_PER_BAR, type Project } from '../model'
import { routeOutput } from './output'
import { useApp, type Settings } from '../app-state'
import { musicalEvents, type MusicalEvent } from '../notes'
import { Mixer } from './mixer'
import type { Voice } from './voice'
import { Scheduler, START_LEAD } from './scheduler'

interface Monitor extends Pick<Settings, 'master' | 'preview' | 'metronome' | 'countIn' | 'output'> {
  layerId?: string
  auditionId?: string
}

type Listener = (pos: number, struck: number | null) => void

/** One audio session per open editor. Only a user gesture can open the device. */
function createTransport(project: Project, monitor: Monitor, setPlaying: (playing: boolean) => void, toast: (message: string) => void, resetOutput: () => void) {
  const pos = { current: 0 }, held = { current: false }
  const listeners = new Set<Listener>()
  let context: AudioContext | undefined
  let mixer: Mixer | undefined
  let preview: Voice | undefined
  let drawn: { pitch: number; step: number } | undefined
  let scheduler: Scheduler | undefined
  let pending: number | undefined
  let playing = false
  let starting = false
  const stops = new Set<() => void>()
  const onStop = (fn: () => void) => { stops.add(fn); return () => { stops.delete(fn) } }
  const finish = () => stops.forEach(fn => fn())
  const overdub = (event?: MusicalEvent, eligible?: number) => scheduler?.overdub(event, eligible)
  const clock = () => playing && scheduler && !held.current
    ? { step: scheduler.elapsed, beats: scheduler.beatsLeft, running: true }
    : { step: pos.current, beats: 0, running: false }

  // A key can come up before resume() resolves. Give quick taps a short
  // audible attack, but discard pending voices when leaving the layer.
  function strike(layerId: string, pitch: number) {
    let released = false, cancelled = false
    let voice: Voice | undefined
    let when = 0
    const release = () => {
      released = true
      if (context && voice && !voice.ended) voice.endAt?.(Math.max(when + .04, context.currentTime), mixer!.sound(layerId)?.release ?? 0)
    }
    void activate(() => {
      const layer = project.layers.find(l => l.id === layerId)
      if (cancelled || !layer || monitor.layerId !== layerId) return
      when = context!.currentTime
      const timing = { layerId, start: 0, duration: 1 }
      voice = mixer!.play(isDrum(layer) ? { ...timing, kind: 'hit', hit: pitch } : { ...timing, kind: 'note', pitch }, when, when + 3600)
      if (released) release()
    })
    return { release, cancel() { cancelled = true; if (voice && !voice.ended) voice.cancel() } }
  }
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
    if (!playing || held.current || !scheduler || scheduler.waiting) return
    const step = scheduler.step
    const index = Math.floor(step)
    emit(step, firstStrike || index !== Math.floor(pos.current) ? index : null)
    firstStrike = false
  }

  function stopPreview() {
    if (preview && !preview.ended) preview.cancel()
    preview = undefined
  }

  function restart(countIn = false) {
    if (!playing || held.current) return
    scheduler!.start(project, pos.current, monitor.metronome, countIn)
    // Wait until the playing views have subscribed before pulsing step zero.
    firstStrike = Number.isInteger(pos.current)
  }

  function seek(step: number) {
    finish()
    emit(Math.max(0, Math.min(project.bars * STEPS_PER_BAR - 0.01, step)))
    restart()
  }

  function hold(value: boolean) {
    if (value === held.current) return
    if (value) finish()
    held.current = value
    if (value) { stopPreview(); scheduler?.stop() }
    else restart()
  }

  // The grid marks only a new strike. Resolve it against the committed edit
  // after the scheduler has reconciled any notes under the playhead.
  function onDraw(pitch: number, step: number) {
    if (monitor.preview) drawn = { pitch, step }
  }

  async function selectOutput(audio: AudioContext, id: string) {
    const routed = await routeOutput(audio, id)
    if (audio !== context || monitor.output !== id || routed) return
    if (!id) return interrupted()
    resetOutput()
    toast('That output is unavailable. Using the system default.')
  }

  function update(next: Project, options: Monitor) {
    const patternChanged = options.metronome !== monitor.metronome || project.bpm !== next.bpm || project.bars !== next.bars ||
      project.layers.length !== next.layers.length || next.layers.some((l, i) => {
        const old = project.layers[i]
        return old.id !== l.id || old.cells !== l.cells || old.retriggers !== l.retriggers ||
          old.sound.preset !== l.sound.preset || old.sound.attack !== l.sound.attack || old.sound.release !== l.sound.release
      })
    if (options.layerId !== monitor.layerId || options.auditionId !== monitor.auditionId || !options.preview) {
      stopPreview()
      drawn = undefined
    }
    if (context && options.output !== monitor.output) void selectOutput(context, options.output)
    monitor = options
    project = next
    mixer?.update(project.layers, monitor.master, monitor.auditionId)
    if (playing && !held.current && patternChanged) {
      scheduler!.update(project, monitor.metronome)
      tick()
    } else if (pos.current >= project.bars * STEPS_PER_BAR) {
      emit(pos.current % (project.bars * STEPS_PER_BAR))
    }
    const draw = drawn
    drawn = undefined
    if (!draw) return
    const layer = project.layers.find(l => l.id === monitor.layerId)
    if (!layer) return
    const event = musicalEvents({ layers: [layer], bars: project.bars }).find(e =>
      (e.kind === 'note' ? e.pitch : e.hit) === draw.pitch && e.start <= draw.step && draw.step < e.start + e.duration)
    if (event) void activate(() => {
      if (monitor.layerId !== layer.id || !monitor.preview || scheduler!.covers(event)) return
      stopPreview()
      const when = context!.currentTime + START_LEAD
      preview = mixer!.play(event, when, when + Math.min(0.25, event.duration * 15 / project.bpm))
    })
  }

  function dispose() {
    starting = false
    window.clearTimeout(pending)
    pending = undefined
    scheduler?.stop()
    stopPreview()
    scheduler = undefined
    mixer = undefined
    if (context) {
      const audio = context
      audio.onstatechange = null
      // Let cancellation fades reach the destination when leaving the editor.
      const close = () => void audio.close().catch(() => {})
      if (audio.state === 'running') window.setTimeout(close, 40)
      else close()
      context = undefined
    }
    playing = false
  }

  function interrupted() {
    finish()
    tick()
    dispose()
    setPlaying(false)
    toast('Audio paused. Allow sound in your browser and press Play to try again.')
  }

  function toggle() {
    stopPreview()
    if (starting || playing) return pause()
    start()
  }

  function pause() {
    if (starting) { finish(); return dispose() }
    if (playing) {
      tick()
      finish()
      scheduler!.stop()
      playing = false
      setPlaying(false)
    }
  }

  function start() {
    if (playing || starting || held.current) return
    starting = true
    void activate(() => {
      starting = false
      playing = true
      setPlaying(true)
      restart(monitor.countIn)
    })
  }

  async function activate(run: () => void) {
    let audio: AudioContext
    try { audio = context ??= new AudioContext() }
    catch { return interrupted() }
    // Some autoplay policies leave resume() pending indefinitely.
    pending ??= window.setTimeout(interrupted, 2000)
    try {
      if (audio.state !== 'running') await audio.resume()
      if (!mixer && monitor.output) await selectOutput(audio, monitor.output)
      if (context !== audio) return
      if (audio.state !== 'running') return interrupted()
      window.clearTimeout(pending)
      pending = undefined
      mixer ??= new Mixer(audio, project.layers, monitor.master, monitor.auditionId)
      scheduler ??= new Scheduler(audio, mixer)
      audio.onstatechange = () => {
        if (audio.state !== 'running') interrupted()
      }
      run()
    } catch {
      if (context === audio) interrupted()
    }
  }

  return { controls: { overdub, start, pause, onStop, clock, strike, pos, held, subscribe, toggle, seek, hold, onDraw }, update, tick, dispose }
}

export function useTransport(project: Project, toast: (message: string) => void, { master, preview, metronome, countIn, output }: Settings, layerId: string | undefined, scope: 'layer' | 'all') {
  const { setSettings } = useApp()
  const monitor = useMemo(() => ({
    master, preview, metronome, countIn, output, layerId, auditionId: scope === 'layer' ? layerId : undefined,
  }), [master, preview, metronome, countIn, output, layerId, scope])
  const [playing, setPlaying] = useState(false)
  const [transport] = useState(() => createTransport(project, monitor, setPlaying, toast, () => setSettings({ output: '' })))
  useLayoutEffect(() => transport.dispose, [transport])
  useLayoutEffect(() => transport.update(project, monitor), [transport, project, monitor])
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
  return useMemo(() => ({ ...transport.controls, controls: transport.controls, playing }), [transport, playing])
}

export type Transport = ReturnType<typeof useTransport>
