import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Transport } from './audio/transport'
import { STEPS_PER_BAR } from './model'

export type { Transport } from './audio/transport'

/** Room kept clear after the last bar. A scrollbar fits inside it. */
export const EDGE = 14
export const RULER = 44

export const barBeat = (s: number) => `Bar ${Math.floor(s / 16) + 1}, beat ${Math.floor((s % 16) / 4) + 1}`

/* ---------- A zoomable, scrollable stretch of time ---------- */

export interface ViewState { zoom: number; step: number; row: number }

/**
 * Keeps zoom and scroll for one view. Position is stored in steps and rows rather than
 * pixels, so it survives leaving the view, zooming and resizing the window.
 */
export function useTimeline({ view, onZoom, width, side, steps, rowH, transport, follow, live }: {
  view: ViewState; onZoom: () => void; width: number; side: number; steps: number; rowH: number; transport: Transport; follow: boolean; live: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const gridW = Math.max(200, width - side - EDGE) * view.zoom
  const stepW = gridW / steps

  useLayoutEffect(() => {
    const el = scroller.current!
    el.scrollLeft = view.step * stepW
    el.scrollTop = view.row * rowH
  }, [view, stepW, rowH])

  const onScroll = () => {
    const el = scroller.current!
    view.step = el.scrollLeft / stepW
    view.row = el.scrollTop / rowH
  }
  /** Zoom around the middle of what is showing. */
  const setZoom = (z: number) => {
    const next = Math.min(4, Math.max(1, Math.round(z * 4) / 4)), shown = (width - side - EDGE) / stepW
    if (next === view.zoom) return
    view.step = Math.max(0, view.step + shown / 2 - (shown * view.zoom) / next / 2)
    view.zoom = next
    onZoom()
  }

  useEffect(() => {
    if (!live || !follow || !transport.playing) return
    return transport.subscribe((pos) => {
      if (transport.held.current) return
      const el = scroller.current!
      if (el.scrollWidth <= el.clientWidth) return
      const x = pos * stepW
      if (x < el.scrollLeft - 1 || x > el.scrollLeft + el.clientWidth - side - 24) el.scrollLeft = Math.max(0, x - 24)
    })
  }, [live, follow, transport, stepW, side])

  return { scroller, gridW, stepW, setZoom, onScroll }
}

export function Playhead({ transport, stepW, className = 'playhead' }: { transport: Transport; stepW: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => transport.subscribe((pos) => { ref.current!.style.transform = `translateX(${pos * stepW}px)` }), [transport, stepW])
  return <div className={className} ref={ref} />
}

export function Ruler({ transport, bars, gridW, stepW }: { transport: Transport; bars: number; gridW: number; stepW: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => transport.subscribe((pos) => {
    const s = String(Math.floor(pos))
    if (ref.current!.getAttribute('aria-valuenow') === s) return
    ref.current!.setAttribute('aria-valuenow', s)
    ref.current!.setAttribute('aria-valuetext', barBeat(Number(s)))
  }), [transport])
  /*
   * Scrubbing follows the captured pointer wherever it goes. Held past either end of a
   * zoomed-in view, it scrolls on, faster the further out the pointer is.
   */
  const latest = useRef(stepW)
  latest.current = stepW
  const x = useRef(0), frame = useRef(0)
  const scrub = () => {
    const el = ref.current!, view = el.closest('.scroller')!, box = view.getBoundingClientRect()
    const left = box.left + el.offsetLeft, right = box.left + view.clientWidth
    const past = x.current < left ? x.current - left : Math.max(0, x.current - right)
    if (past) view.scrollLeft += Math.sign(past) * Math.min(40, 2 + Math.abs(past) / 5)
    transport.seek((Math.max(left, Math.min(right, x.current)) - el.getBoundingClientRect().left) / latest.current)
    frame.current = requestAnimationFrame(scrub)
  }
  const release = () => { cancelAnimationFrame(frame.current); transport.hold(false) }
  useEffect(() => release, [])
  return (
    <div className="ruler" ref={ref} style={{ width: gridW }} role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={bars * STEPS_PER_BAR - 1} aria-valuenow={0}
      onPointerDown={(e) => {
        if (e.button || !e.isPrimary) return
        e.currentTarget.setPointerCapture(e.pointerId)
        release()
        transport.hold(true)
        x.current = e.clientX
        scrub()
      }}
      onPointerMove={(e) => { if (e.buttons) x.current = e.clientX; else release() /* let go where we couldn’t see it */ }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: 16, PageDown: -16 }[e.key]
        if (by) { e.preventDefault(); e.stopPropagation(); transport.seek(Math.floor(transport.pos.current) + by) }
      }}>
      {Array.from({ length: bars }, (_, b) => {
        const left = Math.round(b * 16 * stepW)
        return <div key={b} className="bar" style={{ left, width: Math.round((b + 1) * 16 * stepW) - left }}>
          <span>{b + 1}</span>
          {[1, 2, 3].map((n) => <i key={n} style={{ left: `${n * 25}%` }} />)}
        </div>
      })}
      <Playhead transport={transport} stepW={stepW} className="cap" />
    </div>
  )
}

/* ---------- Shared behaviour ---------- */

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const GLOW = '0 0 0 4px color-mix(in srgb, var(--c) 40%, transparent)'
export const pulse = (note: Element) => note.animate([{ boxShadow: GLOW, scale: '1 1.12' }, { boxShadow: '0 0 0 0 transparent', scale: '1 1' }], { duration: 300, easing: 'ease-out' })
export const hop = (el: Element | null | undefined) => el?.animate([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -5px', rotate: '-3deg' }, { translate: '0 0', rotate: '0deg' }], { duration: 220, easing: 'ease-out' })

/** Typing, menus and open dialogs keep their keys to themselves. */
export function elsewhere(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  return e.isComposing || t.isContentEditable || e.defaultPrevented || !!t.closest('dialog, [role=menu]') || t.matches('input:not([type=range]):not([type=radio]):not([type=checkbox]), select, textarea')
}

/** Window shortcuts for one view. Typing, menus and open dialogs are left alone. */
export function useKeys(live: boolean, handler: (key: string, e: KeyboardEvent, target: HTMLElement) => (() => void) | undefined) {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => {
    if (!live) return
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (elsewhere(e)) return
      const mod = e.ctrlKey || e.metaKey ? 'mod+' : ''
      const run = latest.current(`${mod}${e.altKey ? 'alt+' : ''}${e.key.toLowerCase()}`, e, t)
      if (run) { e.preventDefault(); run() }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [live])
}
