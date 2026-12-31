import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { Transport } from '../../audio/transport'
import { STEPS_PER_BAR } from '../../model'

export type { Transport } from '../../audio/transport'

export const RULER = 44

export const barBeat = (s: number) => `Bar ${Math.floor(s / 16) + 1}, beat ${Math.floor((s % 16) / 4) + 1}`

export function Playhead({
  transport,
  stepW,
  className = 'pointer-events-none absolute top-0 bottom-0 z-4 w-0.5 bg-foreground in-data-recording:bg-destructive will-change-transform',
  cap = false,
}: {
  transport: Transport
  stepW: number
  className?: string
  cap?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(
    () =>
      transport.subscribe((pos) => {
        ref.current!.style.transform = `translateX(${pos * stepW}px)`
      }),
    [transport, stepW],
  )
  return (
    <div
      style={cap ? { clipPath: 'polygon(0 0,100% 0,100% 40%,0 100%)' } : { left: 'var(--side)' }}
      className={className}
      ref={ref}
    />
  )
}

export function Ruler({
  transport,
  bars,
  gridW,
  stepW,
}: {
  transport: Transport
  bars: number
  gridW: number
  stepW: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(
    () =>
      transport.subscribe((pos) => {
        const s = String(Math.floor(pos))
        if (ref.current!.getAttribute('aria-valuenow') === s) return
        ref.current!.setAttribute('aria-valuenow', s)
        ref.current!.setAttribute('aria-valuetext', barBeat(Number(s)))
      }),
    [transport],
  )
  /*
   * Scrubbing follows the captured pointer wherever it goes. Held past either end of a
   * zoomed-in view, it scrolls on, faster the further out the pointer is.
   */
  const latest = useRef(stepW)
  useLayoutEffect(() => {
    latest.current = stepW
  })
  const x = useRef(0),
    frame = useRef(0)
  const scrub = () => {
    const el = ref.current!,
      view = el.closest('[data-ui~="scroller"]')!,
      box = view.getBoundingClientRect()
    const left = box.left + el.offsetLeft,
      right = box.left + view.clientWidth
    const past = x.current < left ? x.current - left : Math.max(0, x.current - right)
    if (past) view.scrollLeft += Math.sign(past) * Math.min(40, 2 + Math.abs(past) / 5)
    transport.seek(
      (Math.max(left, Math.min(right, x.current)) - el.getBoundingClientRect().left) / latest.current,
    )
    frame.current = requestAnimationFrame(scrub)
  }
  const { hold } = transport
  const release = useCallback(() => {
    cancelAnimationFrame(frame.current)
    hold(false)
  }, [hold])
  useEffect(() => release, [release])
  return (
    <div
      data-ui="ruler"
      className="relative flex-none cursor-ew-resize touch-none select-none focus-visible:-outline-offset-3"
      ref={ref}
      style={{ width: gridW }}
      role="slider"
      tabIndex={0}
      aria-label="Playhead"
      aria-valuemin={0}
      aria-valuemax={bars * STEPS_PER_BAR - 1}
      aria-valuenow={0}
      onPointerDown={(e) => {
        if (e.button || !e.isPrimary) return
        e.currentTarget.setPointerCapture(e.pointerId)
        release()
        transport.hold(true)
        x.current = e.clientX
        scrub()
      }}
      onPointerMove={(e) => {
        if (e.buttons) x.current = e.clientX
        else release() /* let go where we couldn’t see it */
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: 16, PageDown: -16 }[e.key]
        if (by) {
          e.preventDefault()
          e.stopPropagation()
          transport.seek(Math.floor(transport.pos.current) + by)
        }
      }}
    >
      {Array.from({ length: bars }, (_, b) => {
        const left = Math.round(b * 16 * stepW)
        return (
          <div
            key={b}
            data-ui="bar"
            className="@container pointer-events-none absolute top-0 right-auto bottom-0 left-0 flex items-center border-0 border-l border-solid border-input"
            style={{ left, width: Math.round((b + 1) * 16 * stepW) - left }}
          >
            <span
              style={
                stepW * 16 < 40 ? { marginInline: 'auto', fontSize: 'clamp(10px,78cqi,16px)' } : undefined
              }
              className="ml-5 font-sans text-base leading-none font-semibold text-muted-foreground"
            >
              {b + 1}
            </span>
            {[1, 2, 3].map((n) => (
              <i className="absolute bottom-0 h-2 w-px bg-input" key={n} style={{ left: `${n * 25}%` }} />
            ))}
          </div>
        )
      })}
      <Playhead
        transport={transport}
        stepW={stepW}
        cap
        className="absolute bottom-0 h-4 w-3.5 bg-foreground in-data-recording:bg-destructive will-change-transform"
      />
    </div>
  )
}

/* ---------- Shared behaviour ---------- */

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const GLOW = '0 0 0 4px color-mix(in srgb, var(--c) 40%, transparent)'
export const pulse = (note: Element) =>
  note.animate(
    [
      { boxShadow: GLOW, scale: '1 1.12' },
      { boxShadow: '0 0 0 0 transparent', scale: '1 1' },
    ],
    { duration: 300, easing: 'ease-out' },
  )
export const hop = (el: Element | null | undefined) =>
  el?.animate(
    [
      { translate: '0 0', rotate: '0deg' },
      { translate: '0 -5px', rotate: '-3deg' },
      { translate: '0 0', rotate: '0deg' },
    ],
    { duration: 220, easing: 'ease-out' },
  )
