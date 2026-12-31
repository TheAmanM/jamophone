import { memo, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Ellipsis, Eraser, Focus, Headphones, SlidersHorizontal, Trash2, Volume2, VolumeX } from 'lucide-react'
import { useApp } from './app-state'
import { STEPS_PER_BAR, cell, instrumentOf, isBlackKey, pitchOf, rowCount, rowLabel, stepOf, toRuns, type Layer } from './model'
import { Illustration } from './Illustration'
import { Menu, Pattern, Range, vars } from './ui'

export type Tool = 'draw' | 'select' | 'erase'
export interface Selection { layer: string; cells: Set<number> }

interface RowProps {
  layer: Layer
  bars: number
  rowH: number
  gridW: number
  tool: Tool
  snap: number
  active: boolean
  silent: boolean
  selection: Set<number> | null
  onActivate: () => void
  onSelect: (cells: Set<number>) => void
  onMoveSelection: (dSteps: number, dPitch: number) => void
  onRemove: () => void
  onFocusLayer: () => void
}

export function LayerRow(p: RowProps) {
  const { layer } = p
  const { patchLayer, checkpoint, go, settings } = useApp()
  const patch = (x: Partial<Layer>) => patchLayer(layer.id, x)
  const inst = instrumentOf(layer.instrument)
  const drum = !!inst.hits
  const rows = rowCount(layer), height = rows * p.rowH
  const lowest = 24, highest = 96 - rows
  const toggle = () => { patch({ open: !layer.open }); p.onActivate() }

  return (
    <section className={`layer${layer.open ? ' open' : ''}${p.active ? ' active' : ''}${p.silent ? ' silent' : ''}`} data-layer={layer.id} aria-label={layer.name}
      style={vars({ '--c': layer.color, height: layer.open ? height : undefined! })}>
      <div className={`head${layer.open && height > 270 ? ' tall' : ''}`} onPointerDown={p.onActivate}>
        <button type="button" className="fold" aria-expanded={layer.open} onClick={toggle} aria-label={`${layer.open ? 'Fold' : 'Unfold'} ${layer.name}`}>
          <ChevronDown size={16} aria-hidden />
          <span className="hop"><Illustration id={layer.instrument} size={layer.open && height > 270 ? 92 : 36} /></span>
          <span className="names"><strong>{layer.name}</strong><small>{layer.sound.preset}</small></span>
        </button>
        <div className="mix">
          <button type="button" className="mix-btn" aria-pressed={layer.mute} aria-label={`Mute ${layer.name}`} data-tip="Mute  M" onClick={() => patch({ mute: !layer.mute })}>{layer.mute ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}</button>
          <button type="button" className="mix-btn" aria-pressed={layer.solo} aria-label={`Solo ${layer.name}`} data-tip="Solo  S" onClick={() => patch({ solo: !layer.solo })}><Headphones size={15} aria-hidden /></button>
        </div>
        <div className="vol" data-tip={`Volume ${layer.volume}%`}><Range label={`${layer.name} volume`} value={layer.volume} onChange={(volume) => patch({ volume })} text={`${layer.volume}%`} /></div>
        {layer.open && <button type="button" className="sound-btn" onClick={() => go('editor', 'sound', layer.id)}><SlidersHorizontal size={14} aria-hidden />Sound</button>}
        <div className="more"><Menu label={`${layer.name} options`} items={[
          { label: 'Sound settings', icon: SlidersHorizontal, onSelect: () => go('editor', 'sound', layer.id) },
          { label: 'Fold the others', icon: Focus, onSelect: p.onFocusLayer },
          { label: 'Clear notes', icon: Eraser, disabled: !layer.cells.size, onSelect: () => { checkpoint(); patch({ cells: new Set() }) } },
          'line',
          { label: 'Remove layer', icon: Trash2, danger: true, onSelect: p.onRemove },
        ]}><Ellipsis size={16} aria-hidden /></Menu></div>
      </div>

      {layer.open ? (
        <>
          <div className={`keys${drum ? ' drum' : ''}`} aria-hidden="true">
            {Array.from({ length: rows }, (_, i) => {
              const pitch = (drum ? 0 : layer.low) + rows - 1 - i
              const black = !drum && isBlackKey(pitch)
              return <span key={pitch} data-pitch={pitch} className={black ? 'black' : !drum && [0, 5].includes(pitch % 12) ? 'gap' : undefined} style={{ height: p.rowH }}>{drum || pitch % 12 === 0 || settings.allNoteNames ? rowLabel(layer, pitch) : ''}</span>
            })}
          </div>
          <Grid {...p} rows={rows} drum={drum} />
          {!drum && (
            <div className="octave">
              <button type="button" aria-label={`Show higher notes on ${layer.name}`} data-tip="Higher notes" disabled={layer.low >= highest} onClick={() => patch({ low: Math.min(highest, layer.low + 12) })}><ArrowUp size={14} aria-hidden /></button>
              <button type="button" aria-label={`Show lower notes on ${layer.name}`} data-tip="Lower notes" disabled={layer.low <= lowest} onClick={() => patch({ low: Math.max(lowest, layer.low - 12) })}><ArrowDown size={14} aria-hidden /></button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="keys folded" aria-hidden="true" />
          <button type="button" className="strip" style={{ width: p.gridW }} onClick={toggle} aria-label={`Unfold ${layer.name} to edit its notes`}>
            {layer.cells.size ? <Pattern layers={[layer]} bars={p.bars} /> : <em>No notes yet</em>}
          </button>
        </>
      )}
    </section>
  )
}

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

function Grid({ layer, bars, rowH, gridW, tool, snap, selection, rows, drum, onActivate, onSelect, onMoveSelection }: RowProps & { rows: number; drum: boolean }) {
  const { setLayers, checkpoint, patchLayer } = useApp()
  const steps = bars * STEPS_PER_BAR, stepW = gridW / steps
  const low = drum ? 0 : layer.low
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [live, setLive] = useState<Drag | null>(null)
  const [hover, setHover] = useState<[number, number] | null>(null)
  const [cursor, setCursor] = useState<[number, number]>([low + Math.floor(rows / 2), 0])
  const [keyed, setKeyed] = useState(false)
  const runs = useMemo(() => toRuns(layer.cells, steps), [layer.cells, steps])
  const top = low + rows - 1
  const above = runs.filter((r) => r.pitch > top).length, below = runs.filter((r) => r.pitch < low).length

  /** [pitch, step] under the pointer */
  const at = (e: React.PointerEvent): [number, number] => {
    const b = box.current!.getBoundingClientRect()
    return [top - Math.min(rows - 1, Math.max(0, Math.floor((e.clientY - b.top) / rowH))), Math.min(steps - 1, Math.max(0, Math.floor((e.clientX - b.left) / stepW)))]
  }
  const snapped = (s: number) => Math.floor(s / snap) * snap

  const put = (points: [number, number][], on: boolean) => setLayers((ls) => ls.map((l) => {
    if (l.id !== layer.id) return l
    const next = new Set(l.cells)
    for (const [p, s] of points) for (let i = 0; i < snap; i++) { const k = cell(p, snapped(s) + i); if (on) next.add(k); else next.delete(k) }
    return { ...l, cells: next }
  }))
  /** Fill the gaps between two pointer positions so quick strokes stay unbroken. */
  const between = (a: [number, number], b: [number, number]) => {
    const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1)
    return Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n)])
  }
  const runAt = ([p, s]: [number, number]) => runs.find((r) => r.pitch === p && s >= r.start && s < r.start + r.len)
  const cellsOf = (r: { pitch: number; start: number; len: number }) => Array.from({ length: r.len }, (_, i) => cell(r.pitch, r.start + i))

  const down = (e: React.PointerEvent) => {
    if (e.button) return
    box.current!.setPointerCapture(e.pointerId)
    onActivate()
    setKeyed(false)
    const p = at(e)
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
      setCursor(([p, s]) => [Math.min(top, Math.max(low, p + by[0])), Math.min(steps - snap, Math.max(0, snapped(s) + by[1]))])
    } else if (e.key === 'Enter') {
      e.preventDefault()
      checkpoint()
      put([cursor], !layer.cells.has(cell(...cursor)))
    }
  }

  const place = (pitch: number, start: number, len: number) => {
    const left = xAt(start, stepW)
    return { left: left + 1, width: xAt(start + len, stepW) - left - 1, top: (top - pitch) * rowH + 1, height: rowH - 1 }
  }
  /* While a selection is dragged, its notes are lifted out and drawn at their new spot. */
  const lifted = live?.kind === 'move' && selection?.size ? selection : null
  const still = lifted ? toRuns([...layer.cells].filter((c) => !lifted.has(c)), steps) : runs
  const flying = lifted && live?.kind === 'move' ? toRuns([...lifted].map((c) => cell(pitchOf(c) + live.by[0], stepOf(c) + live.by[1])).filter((c) => stepOf(c) < steps), steps) : []
  const inView = (r: { pitch: number }) => r.pitch >= low && r.pitch <= top
  const cursorRow = Math.min(top, Math.max(low, cursor[0]))
  const spot = `${rowLabel(layer, cursorRow)}, bar ${Math.floor(cursor[1] / 16) + 1}, beat ${Math.floor((cursor[1] % 16) / 4) + 1}${cursor[1] % 4 ? `, step ${(cursor[1] % 4) + 1}` : ''}`

  return (
    <div className={`grid tool-${tool}`} ref={box} style={{ width: gridW, height: rows * rowH }} tabIndex={0} role="application" aria-roledescription="note grid"
      aria-label={`${layer.name} notes, ${runs.length} in this loop. Arrow keys move, Enter adds or removes a note.`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)} onFocus={(e) => setKeyed(e.currentTarget.matches(':focus-visible'))} onBlur={() => setKeyed(false)} onKeyDown={key}>
      <Lines rows={rows} rowH={rowH} steps={steps} stepW={stepW} low={low} drum={drum} snap={snap} />
      {hover && <div className="hover-row" style={{ top: (top - hover[0]) * rowH, height: rowH }} data-note={rowLabel(layer, hover[0])} />}
      {hover && tool === 'draw' && !drag.current && !layer.cells.has(cell(...hover)) && <i className="note ghost" style={place(hover[0], snapped(hover[1]), snap)} />}
      {still.filter(inView).map((r) => <i key={`${r.pitch}:${r.start}`} data-s={r.start} className={`note${selection?.has(cell(r.pitch, r.start)) ? ' picked' : ''}`} style={place(r.pitch, r.start, r.len)} />)}
      {flying.filter(inView).map((r) => <i key={`f${r.pitch}:${r.start}`} className="note picked flying" style={place(r.pitch, r.start, r.len)} />)}
      {live?.kind === 'box' && <div className="marquee" style={place(Math.max(live.from[0], live.to[0]), Math.min(live.from[1], live.to[1]), Math.abs(live.from[1] - live.to[1]) + 1)}
        ref={(el) => { if (el) el.style.height = `${(Math.abs(live.from[0] - live.to[0]) + 1) * rowH - 1}px` }} />}
      {keyed && <div className="cursor" style={place(cursorRow, cursor[1], snap)} />}
      <span className="sr-only" aria-live="polite">{spot}, {layer.cells.has(cell(cursorRow, cursor[1])) ? 'note' : 'empty'}</span>
      {above > 0 && <button type="button" className="beyond up" onPointerDown={(e) => e.stopPropagation()} onClick={() => patchLayer(layer.id, { low: low + 12 })}><ArrowUp size={12} aria-hidden />{above} higher</button>}
      {below > 0 && <button type="button" className="beyond down" onPointerDown={(e) => e.stopPropagation()} onClick={() => patchLayer(layer.id, { low: low - 12 })}><ArrowDown size={12} aria-hidden />{below} lower</button>}
    </div>
  )
}
