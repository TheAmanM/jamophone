import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ExternalLink, Plus } from 'lucide-react'
import { useApp } from '../app-state'
import { EXAMPLE } from '../sample'
import { Illustration } from '../components/Illustration'
import { Mark, OpenFileButton, Pattern } from '../components/ui'
import { compose, keyOf, rowColor, stageFor, toRuns, type Layout } from './welcome-art'

const SWEEP = 2300

export function Welcome() {
  const { projects, openExample, newProject, go } = useApp()
  const [layout, setLayout] = useState<Layout | null>(null)
  /* Cells the visitor filled or cleared, on top of the opening picture. */
  const [drawn, setDrawn] = useState(() => new Map<number, boolean>())
  const stroke = useRef<boolean | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const words = useRef<HTMLDivElement>(null)
  const example = projects.find((p) => p.id === EXAMPLE.id) ?? EXAMPLE

  useLayoutEffect(() => {
    const measure = () => {
      const box = getComputedStyle(words.current!)
      setLayout({
        width: grid.current!.clientWidth,
        height: grid.current!.clientHeight,
        textWidth: words.current!.clientWidth - 2 * parseFloat(box.paddingLeft),
        textHeight: words.current!.clientHeight - 2 * parseFloat(box.paddingTop),
      })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(grid.current!)
    watch.observe(words.current!)
    return () => watch.disconnect()
  }, [])

  const art = useMemo(() => layout && compose(layout), [layout])
  const cells = useMemo(() => {
    const out = new Set(art?.cells)
    for (const [k, on] of drawn)
      if (on) out.add(k)
      else out.delete(k)
    return out
  }, [art, drawn])
  const runs = useMemo(() => toRuns(cells), [cells])

  const size = stageFor(layout ?? { width: 0, height: 0 }).cell
  const midX = Math.round((layout?.width ?? 0) / 2),
    midY = Math.round((layout?.height ?? 0) / 2)

  /* One pass of the playhead when the page opens: notes light up and instruments hop as it goes by. */
  const ready = layout !== null
  useEffect(() => {
    if (!ready || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const { left, width } = grid.current!.getBoundingClientRect()
    grid.current!.querySelectorAll<HTMLElement>('i, [data-ui~="player"]').forEach((el) => {
      const hop = el.matches('[data-ui~="player"]')
      const at = Math.max(0, (el.getBoundingClientRect().left - left) / width)
      el.animate(
        hop
          ? [{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-4deg)' }, { transform: 'none' }]
          : [{ transform: 'none' }, { transform: 'translateY(-6px)' }, { transform: 'none' }],
        { duration: 420, delay: 300 + at * SWEEP, easing: 'ease-out' },
      )
    })
  }, [ready])

  const paint = (e: React.PointerEvent) => {
    const b = grid.current!.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX >= b.right || e.clientY < b.top || e.clientY >= b.bottom) return
    const k = keyOf(
      Math.floor((e.clientY - b.top - midY) / size),
      Math.floor((e.clientX - b.left - midX) / size),
    )
    const on = (stroke.current ??= !cells.has(k))
    setDrawn((m) => new Map(m).set(k, on))
  }

  return (
    <main data-ui="welcome" className="relative grid h-full grid-cols-1 place-items-center overflow-hidden">
      <div
        ref={grid}
        data-ui="welcome-grid"
        className="absolute top-0 right-0 bottom-0 left-0 cursor-cell touch-none blur-xs select-none max-xl:blur-xs"
        aria-hidden="true"
        style={{
          backgroundSize: `${size}px ${size}px`,
          backgroundPosition: `${midX % size}px ${midY % size}px`,
        }}
        onPointerDown={(e) => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          paint(e)
        }}
        onPointerMove={(e) => {
          if (stroke.current !== null) paint(e)
        }}
        onPointerUp={() => {
          stroke.current = null
        }}
        onPointerCancel={() => {
          stroke.current = null
        }}
      >
        {layout &&
          runs.map((n) => (
            <i
              className="absolute rounded-lg"
              key={`${n.r}:${n.c}`}
              style={{
                background: rowColor(n.r),
                left: midX + n.c * size + 3,
                top: midY + n.r * size + 3,
                width: n.len * size - 6,
                height: size - 6,
              }}
            />
          ))}
        {art?.players.map((p) => (
          <span
            key={`${p.r}:${p.c}`}
            data-ui="player"
            className="pointer-events-none absolute origin-bottom"
            style={{ left: midX + p.c * size - 2, top: midY + p.r * size + 1 }}
          >
            <Illustration id={p.id} size={size + 4} color={rowColor(p.on.r)} />
          </span>
        ))}
        <b
          data-ui="welcome-playhead"
          className="absolute top-0 bottom-0 w-1 rounded-xs bg-foreground opacity-0"
        />
      </div>

      <div ref={words} data-ui="welcome-center" className="relative grid justify-items-center gap-7">
        <hgroup className="grid justify-items-center gap-3">
          <h1 className="flex items-center gap-3.5 text-7xl leading-none tracking-tight whitespace-nowrap">
            <Mark size={78} />
            Jamophone
          </h1>
          <p className="text-center text-muted-foreground">Make beats and melodies in your browser.</p>
        </hgroup>
        <div data-ui="welcome-actions" className="flex gap-2.5 max-md:w-60 max-md:flex-col">
          {projects.length > 0 ? (
            <button
              type="button"
              data-ui="btn primary"
              className="inline-flex h-11 min-w-40 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground hover:enabled:bg-primary/90"
              onClick={() => go('projects')}
            >
              <ArrowRight size={18} aria-hidden />
              View projects
            </button>
          ) : (
            <button
              type="button"
              data-ui="btn primary"
              className="inline-flex h-11 min-w-40 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground hover:enabled:bg-primary/90"
              onClick={newProject}
            >
              <Plus size={18} aria-hidden />
              New project
            </button>
          )}
          <OpenFileButton />
        </div>
      </div>

      <button
        type="button"
        data-ui="example"
        className="absolute bottom-10 flex items-center gap-7 rounded-xl bg-background py-5 pr-6 pl-5 text-left inset-ring inset-ring-foreground hover:bg-accent"
        onClick={openExample}
      >
        <span data-ui="example-pattern" className="h-24 w-56 min-w-0">
          <Pattern
            layers={example.layers.filter((l) => l.instrument !== 'strings' && l.instrument !== 'drums')}
            bars={2}
            maxRow={9}
          />
        </span>
        <span data-ui="example-go" className="grid min-w-0 flex-1 gap-1">
          <strong className="truncate font-sans text-2xl leading-tight font-semibold">{example.name}</strong>
          <small className="text-base">Open sample project</small>
        </span>
        <ExternalLink className="flex-none text-muted-foreground" size={28} aria-hidden />
      </button>
    </main>
  )
}
