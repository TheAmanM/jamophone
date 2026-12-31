import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useApp } from './app-state'
import { EXAMPLE } from './sample'
import { Illustration } from './Illustration'
import { Mark, OpenFileButton, Pattern } from './ui'
import { compose, keyOf, noteLook, rowColor, stageFor, toRuns, type Layout } from './welcome-art'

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
        width: grid.current!.clientWidth, height: grid.current!.clientHeight,
        textWidth: words.current!.clientWidth - 2 * parseFloat(box.paddingLeft), textHeight: words.current!.clientHeight - 2 * parseFloat(box.paddingTop),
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
    for (const [k, on] of drawn) if (on) out.add(k); else out.delete(k)
    return out
  }, [art, drawn])
  const runs = useMemo(() => toRuns(cells), [cells])

  const size = stageFor(layout ?? { width: 0, height: 0 }).cell
  const midX = Math.round((layout?.width ?? 0) / 2), midY = Math.round((layout?.height ?? 0) / 2)

  /* One pass of the playhead when the page opens: notes light up and instruments hop as it goes by. */
  const ready = layout !== null
  useEffect(() => {
    if (!ready || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const { left, width } = grid.current!.getBoundingClientRect()
    grid.current!.querySelectorAll<HTMLElement>('i, .player').forEach((el) => {
      const hop = el.classList.contains('player')
      const at = Math.max(0, (el.getBoundingClientRect().left - left) / width)
      el.animate(hop ? [{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-4deg)' }, { transform: 'none' }] : [{ transform: 'none' }, { transform: 'translateY(-6px)' }, { transform: 'none' }],
        { duration: 420, delay: 300 + at * SWEEP, easing: 'ease-out' })
    })
  }, [ready])

  const paint = (e: React.PointerEvent) => {
    const b = grid.current!.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX >= b.right || e.clientY < b.top || e.clientY >= b.bottom) return
    const k = keyOf(Math.floor((e.clientY - b.top - midY) / size), Math.floor((e.clientX - b.left - midX) / size))
    const on = (stroke.current ??= !cells.has(k))
    setDrawn((m) => new Map(m).set(k, on))
  }

  return (
    <main className="welcome">
      <div ref={grid} className="welcome-grid" aria-hidden="true" style={{ backgroundSize: `${size}px ${size}px`, backgroundPosition: `${midX % size}px ${midY % size}px` }}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); paint(e) }}
        onPointerMove={(e) => { if (stroke.current !== null) paint(e) }}
        onPointerUp={() => { stroke.current = null }} onPointerCancel={() => { stroke.current = null }}>
        {layout && <span className="welcome-clear" style={{ width: layout.textWidth, height: layout.textHeight }} />}
        {layout && runs.map((n) => <i key={`${n.r}:${n.c}`} style={{ ...noteLook(n, layout), left: midX + n.c * size + 3, top: midY + n.r * size + 3, width: n.len * size - 6, height: size - 6 }} />)}
        {art?.players.map((p) => <span key={`${p.r}:${p.c}`} className="player" style={{ left: midX + p.c * size - 2, top: midY + p.r * size + 1 }}><Illustration id={p.id} size={size + 4} color={rowColor(p.on.r)} /></span>)}
        <b className="welcome-playhead" />
      </div>

      <div ref={words} className="welcome-center">
        <h1><Mark size={92} />Music Lab</h1>
        <p>Draw notes on a grid, stack up instruments, and loop it.</p>
          <button type="button" className="example" onClick={openExample}>
            <span className="example-pattern"><Pattern layers={example.layers.filter((l) => l.instrument !== 'strings' && l.instrument !== 'drums')} bars={2} maxRow={9} /></span>
            <span className="example-go"><strong>Play with an example</strong><small>A finished four-bar loop to pull apart</small></span>
          </button>
        <div className="welcome-actions">
          <button type="button" className="btn" onClick={newProject}><Plus size={18} aria-hidden />New project</button>
          <OpenFileButton />
        </div>
        <button type="button" className="text-btn" onClick={() => go('projects')}>See all projects</button>
        <small>An early version. There’s no sound yet, and projects last until you close or refresh this page.</small>
      </div>
    </main>
  )
}
