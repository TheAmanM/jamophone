import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, Plus } from 'lucide-react'
import { useApp } from './app-state'
import { COLORS, type InstrumentId } from './model'
import { EXAMPLE_ID } from './sample'
import { Illustration } from './Illustration'
import { Mark, Pattern } from './ui'
import { ScreensMenu } from './ScreensMenu'

const SIZE = 60
/* The opening picture. Each row is one layer. Letters are instruments standing on the note below them. */
const ART = [
  '..##.....###....##......##....##.',
  '####...##.....#....###......#...#',
  '..............P..............##..',
  '.###...##....###..#.....M..#.....',
  '......#.##..............##.......',
  '.D........................B..###.',
  '###..#..................####..#..',
  '..##...##...............#..#...##',
  '#...##.....................#.##..',
  '..#..##.................##......#',
  '##....#.....................##...',
  '.....##.#...................#..##',
  '...#...##...............##.......',
  '.####....#........G....#...###.#.',
  '...T..##...##....###...T..#......',
  '..###....##.....##...####.....##.',
  '#.....#......#.....##......###..#',
]
const WHO: Record<string, InstrumentId> = { P: 'piano', M: 'marimba', D: 'drums', B: 'bells', G: 'guitar', T: 'trumpet' }
const color = (row: number) => COLORS[[0, 3, 0, 2, 5, 1, 4, 0, 5, 2, 1, 4, 3, 4, 1, 0, 2][row]].hex
const COLS = ART[0].length

export function Welcome() {
  const { projects, openProject, newProject, openFile, go } = useApp()
  const [cells, setCells] = useState(() => new Set(ART.flatMap((line, r) => [...line].flatMap((ch, c) => (ch === '#' ? [r * 100 + c] : [])))))
  const stroke = useRef<boolean | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const example = projects.find((p) => p.id === EXAMPLE_ID)

  const runs = useMemo(() => {
    const out: { r: number; c: number; len: number }[] = []
    let prev = -9
    for (const k of [...cells].sort((a, b) => a - b)) {
      if (k === prev + 1) out[out.length - 1].len++
      else out.push({ r: Math.floor(k / 100), c: k % 100, len: 1 })
      prev = k
    }
    return out
  }, [cells])

  /* One pass of the playhead when the page opens: notes light up and instruments hop as it goes by. */
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    grid.current!.querySelectorAll<HTMLElement>('[data-c]').forEach((el) => {
      const hop = el.classList.contains('player')
      el.animate(hop ? [{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-4deg)' }, { transform: 'none' }] : [{ transform: 'none' }, { transform: 'translateY(-6px)' }, { transform: 'none' }],
        { duration: 420, delay: 300 + Number(el.dataset.c) * 70, easing: 'ease-out' })
    })
  }, [])

  const paint = (e: React.PointerEvent) => {
    const b = grid.current!.getBoundingClientRect()
    const c = Math.floor((e.clientX - b.left) / SIZE), r = Math.floor((e.clientY - b.top) / SIZE)
    if (c < 0 || r < 0 || c >= COLS || r >= ART.length) return
    const k = r * 100 + c
    stroke.current ??= !cells.has(k)
    setCells((s) => { const n = new Set(s); if (stroke.current) n.add(k); else n.delete(k); return n })
  }

  return (
    <main className="welcome">
      <div ref={grid} className="welcome-grid" aria-hidden="true" style={{ width: COLS * SIZE, height: ART.length * SIZE }}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); paint(e) }}
        onPointerMove={(e) => { if (stroke.current !== null) paint(e) }}
        onPointerUp={() => { stroke.current = null }} onPointerCancel={() => { stroke.current = null }}>
        {runs.map((n) => <i key={`${n.r}:${n.c}`} data-c={n.c} style={{ background: color(n.r), left: n.c * SIZE + 3, top: n.r * SIZE + 3, width: n.len * SIZE - 6, height: SIZE - 6 }} />)}
        {ART.flatMap((line, r) => [...line].flatMap((ch, c) => (WHO[ch] ? [
          <span key={`${r}${c}`} className="player" data-c={c} style={{ left: c * SIZE - 2, top: r * SIZE + 1 }}><Illustration id={WHO[ch]} size={64} color={color(r + 1)} /></span>,
        ] : [])))}
        <b className="welcome-playhead" />
      </div>

      <div className="welcome-center">
        <h1><Mark size={92} />Music Lab</h1>
        <p>Draw notes on a grid, stack up instruments, and loop it.</p>
        {example && (
          <button type="button" className="example" onClick={() => openProject(example.id)}>
            <span className="example-pattern"><Pattern layers={example.layers.filter((l) => l.instrument !== 'strings' && l.instrument !== 'drums')} bars={2} maxRow={9} /></span>
            <span className="example-go"><strong>Play with an example</strong><small>Five instruments, four chords: B, G, C, Cm</small></span>
          </button>
        )}
        <div className="welcome-actions">
          <button type="button" className="btn" onClick={newProject}><Plus size={18} aria-hidden />New project</button>
          <button type="button" className="btn" onClick={openFile}><FolderOpen size={18} aria-hidden />Open a file</button>
        </div>
        <button type="button" className="text-btn" onClick={() => go('projects')}>See all projects</button>
      </div>
      <div className="corner"><ScreensMenu /></div>
    </main>
  )
}
