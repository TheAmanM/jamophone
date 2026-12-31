import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Transport } from '../audio/transport'

/** Room kept clear after the last bar. A scrollbar fits inside it. */
export const EDGE = 14

export class ViewState {
  constructor(readonly zoom = 1, public step = 0, public row = 0) {}

  scroll(step: number, row: number) {
    this.step = step
    this.row = row
  }

  zoomAroundCenter(next: number, shown: number) {
    const step = Math.max(0, this.step + shown / 2 - (shown * this.zoom) / next / 2)
    return new ViewState(next, step, this.row)
  }
}

/**
 * Keeps zoom and scroll for one view. Position is stored in steps and rows rather than
 * pixels, so it survives leaving the view, zooming and resizing the window.
 */
export function useTimeline({ view, onZoom, width, side, steps, rowH, transport, follow, live }: {
  view: ViewState; onZoom: (view: ViewState) => void; width: number; side: number; steps: number; rowH: number; transport: Transport; follow: boolean; live: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const { zoom } = view
  const gridW = Math.max(200, width - side - EDGE) * zoom
  const stepW = gridW / steps

  useLayoutEffect(() => {
    const el = scroller.current!
    el.scrollLeft = view.step * stepW
    el.scrollTop = view.row * rowH
  }, [view, stepW, rowH])

  const onScroll = () => {
    const el = scroller.current!
    view.scroll(el.scrollLeft / stepW, el.scrollTop / rowH)
  }
  /** Zoom around the middle of what is showing. */
  const setZoom = (z: number) => {
    const next = Math.min(4, Math.max(1, Math.round(z * 4) / 4)), shown = (width - side - EDGE) / stepW
    if (next === zoom) return
    onZoom(view.zoomAroundCenter(next, shown))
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

  const zoomKeys = {
    '+': () => setZoom(zoom + 0.5), '=': () => setZoom(zoom + 0.5),
    '-': () => setZoom(zoom - 0.5), '0': () => setZoom(1),
  }
  const onWheel = (event: React.WheelEvent) => {
    if (event.ctrlKey) setZoom(zoom + (event.deltaY < 0 ? 0.25 : -0.25))
  }
  return { zoom, zoomKeys, scroller, gridW, stepW, setZoom, onScroll, onWheel }
}
