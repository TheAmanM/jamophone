import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../../app-state'
import {
  STEPS_PER_BAR,
  cell,
  instrumentOf,
  isBlackKey,
  isDrum,
  pitchRange,
  rowLabel,
  stepOf,
  type Cells,
  type Layer,
} from '../../model'
import { useKeys } from '../../hooks/useKeys'
import {
  cellsOf,
  clamp,
  copyPhrase,
  movePhrase,
  pastePhrase,
  resizeNote,
  sameCells,
  type Edge,
  type Phrase,
} from '../../note-edits'
import { paintNotes, removeCells, toggleRetrigger, toRuns, type Run } from '../../notes'

export type Tool = 'draw' | 'select' | 'erase'

/** Notes land on whole pixels so grid lines and blocks stay crisp at any zoom. */
const xAt = (step: number, stepW: number) => Math.round(step * stepW)

const Lines = memo(function Lines({
  rows,
  rowH,
  steps,
  stepW,
  low,
  drum,
  snap,
}: {
  rows: number
  rowH: number
  steps: number
  stepW: number
  low: number
  drum: boolean
  snap: number
}) {
  const W = xAt(steps, stepW),
    H = rows * rowH
  let fine = '',
    beat = '',
    bar = '',
    row = '',
    octave = '',
    black = ''
  for (let s = 0; s <= steps; s++) {
    const seg = `M${xAt(s, stepW) + 0.5} 0V${H}`
    if (s % STEPS_PER_BAR === 0) bar += seg
    else if (s % 4 === 0) beat += seg
    else if (s % snap === 0 && stepW * snap > 7) fine += seg
  }
  for (let r = 0; r < rows; r++) {
    const pitch = low + rows - 1 - r,
      y = r * rowH
    if (!drum && isBlackKey(pitch)) black += `M0 ${y}H${W}V${y + rowH}H0Z`
    if (r) {
      if (!drum && pitch % 12 === 11) octave += `M0 ${y + 0.5}H${W}`
      else row += `M0 ${y + 0.5}H${W}`
    }
  }
  if (drum)
    for (let s = 0; s < steps; s += 8)
      black += `M${xAt(s, stepW)} 0H${xAt(s + 4, stepW)}V${H}H${xAt(s, stepW)}Z`
  return (
    <svg
      data-ui="lines"
      className="pointer-events-none absolute top-0 right-0 bottom-0 left-0 block"
      width={W + 1}
      height={H}
      aria-hidden="true"
    >
      <path className="fill-muted/50 stroke-1" d={black} />
      <path className="fill-none stroke-border/50 stroke-1" d={row + fine} />
      <path className="fill-none stroke-border stroke-1 in-data-strip:stroke-border/50" d={beat + octave} />
      <path className="fill-none stroke-input stroke-1 in-data-strip:stroke-border" d={bar} />
    </svg>
  )
})

type Point = [pitch: number, step: number]
type Notes = Pick<Layer, 'cells' | 'retriggers'>
type Edit = Notes & { picked: Cells | null }
type Drag = { pointer: number; edit: Edit } & (
  | { kind: 'paint'; on: boolean; first: Point; last: Point }
  | { kind: 'split' }
  | { kind: 'box'; from: Point; to: Point; add: Cells }
  | { kind: 'move'; from: Point; source: Cells }
  | { kind: 'resize'; run: Run; edge: Edge; x: number }
)

/** Fill the gaps between two pointer positions so quick strokes stay unbroken. */
function between(a: Point, b: Point) {
  const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1)
  return Array.from({ length: n + 1 }, (_, i): Point => [
    Math.round(a[0] + ((b[0] - a[0]) * i) / n),
    Math.round(a[1] + ((b[1] - a[1]) * i) / n),
  ])
}

export interface GridProps {
  layer: Layer
  bars: number
  rowH: number
  gridW: number
  tool: Tool
  snap: number
  ghosts: Layer[]
  onDraw: (pitch: number, step: number) => void
  onHover: (pitch: number | null) => void
  active: boolean
  onCancelRecording?: () => void
  onBack: () => void
  onSelectTool: () => void
  clipboard?: Phrase
  onCopy: (phrase: Phrase) => void
}

export function Grid({
  layer,
  bars,
  rowH,
  gridW,
  tool,
  snap,
  ghosts,
  onHover,
  onDraw,
  active,
  onCancelRecording,
  onBack,
  onSelectTool,
  clipboard,
  onCopy,
}: GridProps) {
  const { patchLayer, checkpoint, toast } = useApp()
  const drum = isDrum(layer),
    [low, top] = pitchRange(layer),
    rows = top - low + 1
  const steps = bars * STEPS_PER_BAR,
    stepW = gridW / steps
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [live, setLive] = useState<Drag | null>(null)
  const [hover, setHover] = useState<Point | null>(null)
  const runs = useMemo(() => toRuns(layer, steps), [layer, steps])
  const [cursor, setCursor] = useState<Point>(() => [
    runs[0]?.pitch ?? (drum ? 0 : instrumentOf(layer.instrument).low + 12),
    0,
  ])
  const [selection, setSelection] = useState<Cells | null>(null)
  // Undo and loop changes can remove selected notes from the visible grid.
  if (
    selection &&
    (tool !== 'select' || [...selection].some((c) => !layer.cells.has(c) || stepOf(c) >= steps))
  )
    setSelection(null)
  const snapped = (s: number) => Math.floor(s / snap) * snap
  if (cursor[1] >= steps || snapped(cursor[1]) !== cursor[1])
    setCursor([cursor[0], Math.min(steps - snap, snapped(cursor[1]))])
  const [keyed, setKeyed] = useState(false)
  const cursorBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    cursorBox.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [cursor])
  const shadows = useMemo(() => ghosts.map((l) => ({ id: l.id, runs: toRuns(l, steps) })), [ghosts, steps])
  const runAt = ([p, s]: Point) => runs.find((r) => r.pitch === p && s >= r.start && s < r.start + r.len)
  const held = useRef<{ key: string; cells: Cells } | null>(null)
  const commit = ({ cells, retriggers }: Notes, picked: Cells | null = null, key?: KeyboardEvent) => {
    setSelection(picked?.size ? picked : null)
    if (sameCells(layer.cells, cells) && sameCells(layer.retriggers, retriggers)) return
    // Holding an arrow down is one gesture, even across many repeat events.
    if (!key?.repeat || held.current?.key !== key.key || held.current.cells !== layer.cells) checkpoint()
    held.current = key ? { key: key.key, cells } : null
    patchLayer(layer.id, { cells, retriggers })
  }

  /* Preview gestures locally. Only pointer-up commits an edit to playback and undo. */
  const preview = (next: Drag | null) => {
    drag.current = next
    setLive(next)
  }
  const cancel = () => {
    const d = drag.current
    if (!d) return
    preview(null)
    if (box.current?.hasPointerCapture(d.pointer)) box.current.releasePointerCapture(d.pointer)
  }
  useEffect(() => {
    cancel()
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [active, steps, snap, tool, layer.cells, layer.retriggers])

  const at = (e: React.PointerEvent): Point => {
    const b = box.current!.getBoundingClientRect()
    return [
      top - clamp(Math.floor((e.clientY - b.top) / rowH), 0, rows - 1),
      clamp(Math.floor((e.clientX - b.left) / stepW), 0, steps - 1),
    ]
  }
  const down = (e: React.PointerEvent) => {
    if (e.button || drag.current || !active) return
    const pointer = e.pointerId
    box.current!.setPointerCapture(pointer)
    setKeyed(false)
    const p = at(e),
      hit = runAt(p)
    const point: Point = [p[0], snapped(p[1])]
    setCursor(point)
    const edge = (e.target as HTMLElement).dataset.edge as Edge | undefined
    if (tool === 'draw' && !drum && e.shiftKey) {
      preview({ kind: 'split', pointer, edit: { ...toggleRetrigger(layer, cell(...point)), picked: null } })
    } else if (hit && edge && !e.shiftKey) {
      const picked = tool === 'select' ? new Set(cellsOf(hit)) : null
      preview({ kind: 'resize', pointer, run: hit, edge, x: e.clientX, edit: { ...layer, picked } })
    } else if (tool !== 'select') {
      const on = tool === 'draw' && !layer.cells.has(cell(...p))
      preview({
        kind: 'paint',
        pointer,
        on,
        first: point,
        last: p,
        edit: { ...paintNotes(layer, [p], snap, on), picked: null },
      })
    } else if (hit) {
      const source = selection?.has(cell(...p))
        ? selection
        : new Set([...(e.shiftKey && selection ? selection : []), ...cellsOf(hit)])
      preview({ kind: 'move', pointer, from: p, source, edit: { ...layer, picked: source } })
    } else {
      const add = e.shiftKey && selection ? selection : new Set<number>()
      preview({ kind: 'box', pointer, from: p, to: p, add, edit: { ...layer, picked: add } })
    }
  }
  const move = (e: React.PointerEvent) => {
    const p = at(e),
      d = drag.current
    if (d && e.pointerId !== d.pointer) return
    onHover(p[0])
    setHover((h) => (h && h[0] === p[0] && h[1] === p[1] ? h : p))
    if (d?.kind === 'paint') {
      if (p[0] === d.last[0] && p[1] === d.last[1]) return
      const next = paintNotes({ ...layer, ...d.edit }, between(d.last, p), snap, d.on)
      preview({ ...d, last: p, edit: { ...next, picked: null } })
    } else if (d?.kind === 'resize') {
      const delta = Math.round((e.clientX - d.x) / stepW / snap) * snap
      const edit = resizeNote(layer, d.run, d.edge, delta, steps, snap)
      preview({ ...d, edit: { ...edit, picked: tool === 'select' ? edit.picked : null } })
    } else if (d?.kind === 'move') {
      const ds = Math.round((p[1] - d.from[1]) / snap) * snap
      preview({ ...d, edit: movePhrase(layer, d.source, steps, ds, p[0] - d.from[0]) })
    } else if (d?.kind === 'box') {
      const [p1, p2] = [d.from[0], p[0]].sort((a, b) => a - b),
        [s1, s2] = [d.from[1], p[1]].sort((a, b) => a - b)
      const hits = runs.filter((r) => r.pitch >= p1 && r.pitch <= p2 && r.start <= s2 && r.start + r.len > s1)
      preview({ ...d, to: p, edit: { ...layer, picked: new Set([...d.add, ...hits.flatMap(cellsOf)]) } })
    }
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    preview(null)
    if (d.kind === 'box' && !d.edit.picked?.size && clipboard) setKeyed(true)
    if (d.kind === 'paint' && d.on && d.edit.cells.size > layer.cells.size) onDraw(...d.first)
    commit(d.edit, d.edit.picked)
  }
  const abort = (e: React.PointerEvent) => {
    if (drag.current?.pointer === e.pointerId) cancel()
  }

  const paste = (phrase: Phrase, step: number) => {
    const edit = pastePhrase(layer, phrase, step, steps, snap)
    if (!edit) {
      toast('This phrase needs a compatible instrument and enough bars.')
      return
    }
    onSelectTool()
    commit(edit, edit.picked)
  }
  useKeys(active, (is, e, t) => {
    if (is('back') && e.repeat) return
    if (is('back') && onCancelRecording)
      return () => {
        cancel()
        setSelection(null)
        onCancelRecording()
      }
    if (drag.current) return is('back') ? cancel : undefined
    if (is('back')) return selection ? () => setSelection(null) : onBack
    if (is('selectAll'))
      return () => {
        onSelectTool()
        const all = new Set([...layer.cells].filter((c) => stepOf(c) < steps))
        setSelection(all.size ? all : null)
      }
    if (is('paste') && clipboard) return () => paste(clipboard, cursor[1])
    if (!selection) return
    if (is('remove')) return () => commit(removeCells(layer, selection))
    if (is('copy'))
      return () => {
        onCopy(copyPhrase(layer, selection))
        toast(`Copied notes. Paste at the grid cursor with ${e.metaKey ? '⌘' : 'Ctrl'}+V.`)
      }
    if (is('duplicate'))
      return () => {
        if (e.repeat) return
        const phrase = copyPhrase(layer, selection)
        const start = Math.ceil(phrase.end / snap) * snap
        if (start + phrase.end - phrase.start > steps) {
          toast('No room to duplicate after these notes.')
          return
        }
        paste(phrase, start)
      }
    if (e.ctrlKey || e.metaKey || t.matches('input, [role=slider]')) return
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-snap, 0],
      ArrowRight: [snap, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    }
    const by = arrows[e.key]
    if (!by || (e.altKey && !e.shiftKey)) return
    return () => {
      if (e.shiftKey && by[0]) {
        if (drum) return
        const notes = toRuns(layer, steps, selection)
        if (notes.length !== 1) {
          toast('Select one note to resize it.')
          return
        }
        const edit = resizeNote(layer, notes[0], e.altKey ? 'start' : 'end', by[0], steps, snap)
        commit(edit, edit.picked, e)
      } else {
        const edit = movePhrase(layer, selection, steps, ...by)
        commit(edit, edit.picked, e)
      }
    }
  })

  const key = (e: React.KeyboardEvent) => {
    if (drag.current || e.ctrlKey || e.metaKey || e.altKey) return
    const by = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -snap], ArrowRight: [0, snap] }[e.key]
    if (by && !selection) {
      e.preventDefault()
      setKeyed(true)
      const to: Point = [clamp(cursor[0] + by[0], low, top), clamp(cursor[1] + by[1], 0, steps - snap)]
      setCursor(to)
      onHover(to[0])
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (e.repeat) return
      setKeyed(true)
      if (tool === 'select') {
        const hit = runAt(cursor)
        setSelection(hit ? new Set(cellsOf(hit)) : null)
      } else if (tool === 'draw' && !drum && e.shiftKey) {
        commit(toggleRetrigger(layer, cell(...cursor)))
      } else {
        const on = tool === 'draw' && !layer.cells.has(cell(...cursor))
        if (on) onDraw(...cursor)
        commit(paintNotes(layer, [cursor], snap, on))
      }
    }
  }

  /* Drum lanes are tall, so hits sit inside them with a little air. */
  const air = drum ? Math.round(rowH * 0.12) : 0
  const place = (pitch: number, start: number, len: number) => {
    const left = xAt(start, stepW)
    return {
      left: left + 1,
      width: Math.max(2, xAt(start + len, stepW) - left - 1),
      top: (top - pitch) * rowH + 1 + air,
      height: rowH - 1 - air * 2,
    }
  }
  const shown = live ? { ...layer, cells: live.edit.cells, retriggers: live.edit.retriggers } : layer
  const visible = live ? toRuns(shown, steps) : runs
  const picked = live ? live.edit.picked : selection
  const inRange = (r: { pitch: number }) => r.pitch >= low && r.pitch <= top
  const cursorRow = Math.min(top, Math.max(low, cursor[0]))
  const spot = `${rowLabel(layer, cursorRow)}, bar ${Math.floor(cursor[1] / 16) + 1}, beat ${Math.floor((cursor[1] % 16) / 4) + 1}${cursor[1] % 4 ? `, step ${(cursor[1] % 4) + 1}` : ''}`

  return (
    <div
      data-drum={drum ? '' : undefined}
      data-ui={`note-grid tool-${tool}${drum ? ' drum' : ''}`}
      data-tool-draw={tool === 'draw' ? '' : undefined}
      data-tool-select={tool === 'select' ? '' : undefined}
      data-tool-erase={tool === 'erase' ? '' : undefined}
      className="group relative flex-none touch-none select-none focus-visible:outline-none data-tool-draw:cursor-cell data-tool-erase:cursor-crosshair data-tool-select:cursor-default"
      ref={box}
      style={{ width: gridW, height: rows * rowH }}
      tabIndex={0}
      role="application"
      aria-roledescription="note grid"
      aria-label={`${layer.name} notes, ${runs.length} in this loop. Arrow keys move, Enter ${tool === 'select' ? 'selects a note' : tool === 'erase' ? 'erases a note' : 'adds or removes a note'}, Escape ${onCancelRecording ? 'cancels recording' : 'goes back'}.${!drum && tool === 'draw' ? ' Shift+Enter splits or joins at this step.' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={abort}
      onLostPointerCapture={abort}
      onPointerLeave={() => {
        setHover(null)
        onHover(null)
      }}
      onFocus={(e) => setKeyed(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => setKeyed(false)}
      onKeyDown={key}
    >
      <Lines rows={rows} rowH={rowH} steps={steps} stepW={stepW} low={low} drum={drum} snap={snap} />
      {hover && (
        <div
          data-ui="hover-row"
          className="pointer-events-none absolute right-0 left-0 opacity-5"
          style={{ background: layer.color, top: (top - hover[0]) * rowH, height: rowH }}
        />
      )}
      {hover && tool === 'draw' && !live && !layer.cells.has(cell(...hover)) && (
        <i
          data-ui="note"
          className="pointer-events-none absolute rounded-sm opacity-30 group-data-drum:rounded-md"
          style={{ ...place(hover[0], snapped(hover[1]), drum ? 1 : snap), background: layer.color }}
        />
      )}
      {shadows.flatMap((l) =>
        l.runs
          .filter(inRange)
          .map((r) => (
            <i
              key={`${l.id}:${r.pitch}:${r.start}`}
              data-ghost={`${l.id} ${r.start}`}
              data-ui="note shadow"
              className="pointer-events-none absolute rounded-sm bg-muted-foreground/20 group-data-drum:rounded-md"
              style={place(r.pitch, r.start, r.len)}
            />
          )),
      )}
      {visible.filter(inRange).map((r) => (
        <i
          key={`${r.pitch}:${r.start}`}
          data-s={r.start}
          data-n={`${r.pitch}:${r.start}`}
          data-ui="note own"
          className="absolute rounded-sm group-data-drum:rounded-md group-data-tool-select:cursor-grab hover:group-data-tool-erase:opacity-50"
          style={{ ...place(r.pitch, r.start, r.len), background: layer.color }}
        >
          {!drum &&
            tool !== 'erase' &&
            (['start', 'end'] as const).map((edge) => (
              <span
                key={edge}
                data-edge={edge}
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  [edge === 'start' ? 'left' : 'right']: 0,
                  width: 'min(6px, 25%)',
                  cursor: 'ew-resize',
                }}
              />
            ))}
        </i>
      ))}
      {picked &&
        toRuns(shown, steps, picked).map((r) => (
          <i
            key={`p${r.pitch}:${r.start}`}
            data-flying={live?.kind === 'move' ? '' : undefined}
            data-ui="note picked"
            className="absolute z-1 rounded-sm ring-2 ring-foreground group-data-drum:rounded-md data-flying:z-2 data-flying:shadow-md data-flying:ring-2 data-flying:ring-foreground"
            style={{ ...place(r.pitch, r.start, r.len), background: 'transparent', pointerEvents: 'none' }}
          />
        ))}
      {live?.kind === 'box' && (
        <div
          className="pointer-events-none absolute rounded-sm border-2 border-dashed border-foreground bg-primary/5"
          style={place(
            Math.max(live.from[0], live.to[0]),
            Math.min(live.from[1], live.to[1]),
            Math.abs(live.from[1] - live.to[1]) + 1,
          )}
          ref={(el) => {
            if (el) el.style.height = `${(Math.abs(live.from[0] - live.to[0]) + 1) * rowH - 1}px`
          }}
        />
      )}
      {keyed && (
        <div
          className="pointer-events-none absolute z-3 rounded-sm outline-3 outline-offset-1 outline-ring outline-solid"
          ref={cursorBox}
          style={place(cursorRow, cursor[1], drum ? 1 : snap)}
        />
      )}
      <span className="sr-only" aria-live="polite">
        {spot},{' '}
        {layer.retriggers.has(cell(...cursor))
          ? 'new strike'
          : layer.cells.has(cell(...cursor))
            ? 'note'
            : 'empty'}
      </span>
    </div>
  )
}
