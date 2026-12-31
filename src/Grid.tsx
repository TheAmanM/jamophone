import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from './app-state'
import { STEPS_PER_BAR, cell, instrumentOf, isBlackKey, isDrum, pitchRange, rowLabel, type Layer } from './model'
import { paintNotes, toggleRetrigger, toRuns, type Run } from './notes'

export type Tool = 'draw' | 'select' | 'erase'

/** Notes land on whole pixels so grid lines and blocks stay crisp at any zoom. */
const xAt = (step: number, stepW: number) => Math.round(step * stepW)

const Lines = memo(function Lines({ rows, rowH, steps, stepW, low, drum, snap }: { rows: number; rowH: number; steps: number; stepW: number; low: number; drum: boolean; snap: number }) {
  const W = xAt(steps, stepW), H = rows * rowH
  let fine = '', beat = '', bar = '', row = '', octave = '', black = ''
  for (let s = 0; s <= steps; s++) {
    const seg = `M${xAt(s, stepW) + 0.5} 0V${H}`
    if (s % STEPS_PER_BAR === 0) bar += seg
    else if (s % 4 === 0) beat += seg
    else if (s % snap === 0 && stepW * snap > 7) fine += seg
  }
  for (let r = 0; r < rows; r++) {
    const pitch = low + rows - 1 - r, y = r * rowH
    if (!drum && isBlackKey(pitch)) black += `M0 ${y}H${W}V${y + rowH}H0Z`
    if (r) { if (!drum && pitch % 12 === 11) octave += `M0 ${y + 0.5}H${W}`; else row += `M0 ${y + 0.5}H${W}` }
  }
  if (drum) for (let s = 0; s < steps; s += 8) black += `M${xAt(s, stepW)} 0H${xAt(s + 4, stepW)}V${H}H${xAt(s, stepW)}Z`
  return (
    <svg className="lines" width={W + 1} height={H} aria-hidden="true">
      <path className="l-black" d={black} />
      <path className="l-fine" d={row + fine} /><path className="l-beat" d={beat + octave} /><path className="l-bar" d={bar} />
    </svg>
  )
})

type Drag =
  | { kind: 'paint'; on: boolean; last: [number, number] }
  | { kind: 'box'; from: [number, number]; to: [number, number] }
  | { kind: 'move'; from: [number, number]; by: [number, number] }

export interface GridProps {
  layer: Layer
  bars: number
  rowH: number
  gridW: number
  tool: Tool
  snap: number
  selection: Set<number> | null
  /** Other layers to show faintly behind this one. */
  ghosts: Layer[]
  onHover: (pitch: number | null) => void
  onSelect: (cells: Set<number>) => void
  onMoveSelection: (dSteps: number, dPitch: number) => void
}

export function Grid({ layer, bars, rowH, gridW, tool, snap, selection, ghosts, onHover, onSelect, onMoveSelection }: GridProps) {
  const { setLayers, patchLayer, checkpoint } = useApp()
  const drum = isDrum(layer), [low, top] = pitchRange(layer), rows = top - low + 1
  const steps = bars * STEPS_PER_BAR, stepW = gridW / steps
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [live, setLive] = useState<Drag | null>(null)
  const [hover, setHover] = useState<[number, number] | null>(null)
  const runs = useMemo(() => toRuns(layer, steps), [layer, steps])
  const [cursor, setCursor] = useState<[number, number]>(() => [runs[0]?.pitch ?? (drum ? 0 : instrumentOf(layer.instrument).low + 12), 0])
  const [keyed, setKeyed] = useState(false)
  const cursorBox = useRef<HTMLDivElement>(null)
  /* Only a key press that moves the cursor may scroll the view. */
  useEffect(() => { cursorBox.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [cursor])
  const shadows = useMemo(() => ghosts.map((l) => ({ id: l.id, runs: toRuns(l, steps) })), [ghosts, steps])

  /** [pitch, step] under the pointer */
  const at = (e: React.PointerEvent): [number, number] => {
    const b = box.current!.getBoundingClientRect()
    return [top - Math.min(rows - 1, Math.max(0, Math.floor((e.clientY - b.top) / rowH))), Math.min(steps - 1, Math.max(0, Math.floor((e.clientX - b.left) / stepW)))]
  }
  const snapped = (s: number) => Math.floor(s / snap) * snap

  const put = (points: [number, number][], on: boolean) => setLayers((ls) =>
    ls.map((l) => l.id === layer.id ? paintNotes(l, points, snap, on) : l))
  const splitOrJoin = (point: [number, number]) => {
    const next = toggleRetrigger(layer, cell(...point))
    if (next === layer) return
    checkpoint()
    patchLayer(layer.id, { retriggers: next.retriggers })
  }
  /** Fill the gaps between two pointer positions so quick strokes stay unbroken. */
  const between = (a: [number, number], b: [number, number]) => {
    const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1)
    return Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n)])
  }
  const runAt = ([p, s]: [number, number]) => runs.find((r) => r.pitch === p && s >= r.start && s < r.start + r.len)
  const cellsOf = (r: Run) => Array.from({ length: r.len }, (_, i) => cell(r.pitch, r.start + i))

  const down = (e: React.PointerEvent) => {
    if (e.button) return
    box.current!.setPointerCapture(e.pointerId)
    setKeyed(false)
    const p = at(e)
    if (tool === 'draw' && !drum && e.shiftKey) {
      setCursor(p)
      splitOrJoin(p)
      return
    }
    setCursor([p[0], snapped(p[1])])
    if (tool !== 'select') {
      checkpoint()
      const on = tool === 'draw' && !layer.cells.has(cell(...p))
      put([p], on)
      drag.current = { kind: 'paint', on, last: p }
      return
    }
    const hit = runAt(p)
    if (hit) {
      if (!selection?.has(cell(...p))) onSelect(new Set([...(e.shiftKey && selection ? selection : []), ...cellsOf(hit)]))
      drag.current = { kind: 'move', from: p, by: [0, 0] }
    } else {
      onSelect(new Set())
      drag.current = { kind: 'box', from: p, to: p }
    }
    setLive(drag.current)
  }
  const move = (e: React.PointerEvent) => {
    const p = at(e), d = drag.current
    onHover(p[0])
    setHover((h) => (h && h[0] === p[0] && h[1] === p[1] ? h : p))
    if (d?.kind === 'paint') {
      if (p[0] === d.last[0] && p[1] === d.last[1]) return
      put(between(d.last, p), d.on)
      d.last = p
    } else if (d?.kind === 'move') {
      drag.current = { ...d, by: [p[0] - d.from[0], Math.round((p[1] - d.from[1]) / snap) * snap] }
      setLive(drag.current)
    } else if (d?.kind === 'box') {
      drag.current = { ...d, to: p }
      setLive(drag.current)
      const [p1, p2] = [d.from[0], p[0]].sort((a, b) => a - b), [s1, s2] = [d.from[1], p[1]].sort((a, b) => a - b)
      onSelect(new Set(runs.filter((r) => r.pitch >= p1 && r.pitch <= p2 && r.start <= s2 && r.start + r.len > s1).flatMap(cellsOf)))
    }
  }
  const up = () => {
    const d = drag.current
    if (d?.kind === 'move' && (d.by[0] || d.by[1])) onMoveSelection(d.by[1], d.by[0])
    drag.current = null
    setLive(null)
  }

  const key = (e: React.KeyboardEvent) => {
    const by = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -snap], ArrowRight: [0, snap] }[e.key]
    if (by || e.key === 'Enter') setKeyed(true)
    if (by && !selection?.size) {
      e.preventDefault(); e.stopPropagation()
      const to: [number, number] = [Math.min(top, Math.max(low, cursor[0] + by[0])), Math.min(steps - snap, Math.max(0, snapped(cursor[1]) + by[1]))]
      setCursor(to)
      onHover(to[0])
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (tool === 'draw' && !drum && e.shiftKey) {
        if (!e.repeat) splitOrJoin(cursor)
        return
      }
      checkpoint()
      put([cursor], !layer.cells.has(cell(...cursor)))
    }
  }

  /* Drum lanes are tall, so hits sit inside them with a little air. */
  const air = drum ? Math.round(rowH * 0.12) : 0
  const place = (pitch: number, start: number, len: number) => {
    const left = xAt(start, stepW)
    return { left: left + 1, width: Math.max(2, xAt(start + len, stepW) - left - 1), top: (top - pitch) * rowH + 1 + air, height: rowH - 1 - air * 2 }
  }
  /* While a selection is dragged, its notes are lifted out and drawn at their new spot. */
  const lifted = live?.kind === 'move' && selection?.size ? selection : null
  const still = lifted ? toRuns(layer, steps, [...layer.cells].filter((c) => !lifted.has(c))) : runs
  const flying = lifted && live?.kind === 'move' ? toRuns(layer, steps, lifted).flatMap((r) => {
    const shifted = r.start + live.by[1], start = Math.max(0, shifted)
    const len = Math.min(steps, shifted + r.len) - start
    return len > 0 ? [{ pitch: r.pitch + live.by[0], start, len }] : []
  }) : []
  const inRange = (r: { pitch: number }) => r.pitch >= low && r.pitch <= top
  const cursorRow = Math.min(top, Math.max(low, cursor[0]))
  const spot = `${rowLabel(layer, cursorRow)}, bar ${Math.floor(cursor[1] / 16) + 1}, beat ${Math.floor((cursor[1] % 16) / 4) + 1}${cursor[1] % 4 ? `, step ${(cursor[1] % 4) + 1}` : ''}`

  return (
    <div className={`grid tool-${tool}${drum ? ' drum' : ''}`} ref={box} style={{ width: gridW, height: rows * rowH }} tabIndex={0} role="application" aria-roledescription="note grid"
      aria-label={`${layer.name} notes, ${runs.length} in this loop. Arrow keys move, Enter adds or removes a note, Escape goes back.${!drum && tool === 'draw' ? ' Shift+Enter splits or joins at this step.' : ''}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setHover(null); onHover(null) }} onFocus={(e) => setKeyed(e.currentTarget.matches(':focus-visible'))} onBlur={() => setKeyed(false)} onKeyDown={key}>
      <Lines rows={rows} rowH={rowH} steps={steps} stepW={stepW} low={low} drum={drum} snap={snap} />
      {hover && <div className="hover-row" style={{ top: (top - hover[0]) * rowH, height: rowH }} />}
      {hover && tool === 'draw' && !drag.current && !layer.cells.has(cell(...hover)) && <i className="note ghost" style={place(hover[0], snapped(hover[1]), drum ? 1 : snap)} />}
      {shadows.flatMap((l) => l.runs.filter(inRange).map((r) => <i key={`${l.id}:${r.pitch}:${r.start}`} data-ghost={`${l.id} ${r.start}`} className="note shadow" style={place(r.pitch, r.start, r.len)} />))}
      {still.filter(inRange).map((r) => <i key={`${r.pitch}:${r.start}`} data-s={r.start} data-n={`${r.pitch}:${r.start}`} className={`note own${selection?.has(cell(r.pitch, r.start)) ? ' picked' : ''}`} style={place(r.pitch, r.start, r.len)} />)}
      {flying.filter(inRange).map((r) => <i key={`f${r.pitch}:${r.start}`} className="note picked flying" style={place(r.pitch, r.start, r.len)} />)}
      {live?.kind === 'box' && <div className="marquee" style={place(Math.max(live.from[0], live.to[0]), Math.min(live.from[1], live.to[1]), Math.abs(live.from[1] - live.to[1]) + 1)}
        ref={(el) => { if (el) el.style.height = `${(Math.abs(live.from[0] - live.to[0]) + 1) * rowH - 1}px` }} />}
      {keyed && <div className="cursor" ref={cursorBox} style={place(cursorRow, cursor[1], drum ? 1 : snap)} />}
      <span className="sr-only" aria-live="polite">{spot}, {layer.retriggers.has(cell(...cursor)) ? 'new strike' : layer.cells.has(cell(...cursor)) ? 'note' : 'empty'}</span>
    </div>
  )
}
