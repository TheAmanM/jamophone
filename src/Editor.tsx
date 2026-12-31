import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BoxSelect, ChevronDown, Copy, Download, Eraser, FolderOpen, Keyboard, Pause, Pencil, Play, Plus, Redo2, Settings, SkipBack, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { useApp } from './app-state'
import { MAX_BARS, STEPS_PER_BAR, cell, instrumentOf, pitchOf, rowCount, stepOf, type Layer } from './model'
import { Illustration } from './Illustration'
import { LayerRow, type Selection, type Tool } from './LayerRow'
import { IconButton, Mark, Menu, Range, Segmented, Stepper, vars } from './ui'
import { ScreensMenu } from './ScreensMenu'

const TIMELINE = 44, KEYS = 66, EDGE = 14
const TOOLS = [
  { id: 'draw' as Tool, label: 'Draw', keys: 'D', icon: Pencil, hint: 'Click or drag to draw. Start on a note to erase it.' },
  { id: 'select' as Tool, label: 'Select', keys: 'V', icon: BoxSelect, hint: 'Drag around notes to select them, then drag to move.' },
  { id: 'erase' as Tool, label: 'Erase', keys: 'E', icon: Eraser, hint: 'Click or drag over notes to erase them.' },
]
const isDrum = (l: Layer) => !!instrumentOf(l.instrument).hits

export function Editor() {
  const app = useApp()
  const { project, patchProject, setLayers, patchLayer, checkpoint, undo, redo, settings, go, route, toast } = app
  const { layers, bars, bpm } = project
  const steps = bars * STEPS_PER_BAR

  const [playing, setPlaying] = useState(false)
  const [tool, setTool] = useState<Tool>('draw')
  const [snap, setSnap] = useState(1)
  const [zoom, setZoomValue] = useState(1)
  const [activeId, setActiveId] = useState(layers[0]?.id)
  const [selection, setSelection] = useState<Selection | null>(null)
  /* A layer that was just added is the one to draw on. */
  const count = useRef(layers.length)
  useEffect(() => { if (layers.length > count.current) setActiveId(layers.at(-1)!.id); count.current = layers.length }, [layers])
  const active = layers.find((l) => l.id === activeId) ?? layers[0]

  /* ---- Layout: grids share whatever height is left, so a normal song needs no scrolling ---- */
  const scroller = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 1200, h: 700 })
  useLayoutEffect(() => {
    const el = scroller.current!
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const headW = size.w < 860 ? 128 : 236
  const side = headW + KEYS
  const gridW = Math.max(240, (size.w - side - EDGE)) * zoom
  const stepW = gridW / steps
  const open = layers.filter((l) => l.open)
  const units = open.reduce((n, l) => n + rowCount(l) * (isDrum(l) ? 1.35 : 1), 0)
  /* Short windows get tighter rows before they get a scrollbar. */
  const [folded, addRow, minRow] = size.h < 700 ? [42, 42, 11] : [54, 58, 14]
  const spare = size.h - TIMELINE - addRow - (layers.length - open.length) * folded - layers.length
  const rowH = Math.max(minRow, Math.min(26, Math.floor(spare / Math.max(units, 1))))
  const heightFor = (l: Layer) => (isDrum(l) ? Math.max(minRow + 6, Math.min(36, Math.floor(rowH * 1.35)), Math.ceil(126 / rowCount(l))) : rowH)

  /* ---- Playhead: moved directly, never through React ---- */
  const pos = useRef(0)
  const line = useRef<HTMLDivElement>(null), cap = useRef<HTMLDivElement>(null), readout = useRef<HTMLSpanElement>(null), ruler = useRef<HTMLDivElement>(null)
  const showPos = useCallback(() => {
    const x = `translateX(${pos.current * stepW}px)`
    line.current!.style.transform = x
    cap.current!.style.transform = x
    const s = Math.floor(pos.current)
    readout.current!.textContent = `${Math.floor(s / 16) + 1}.${Math.floor((s % 16) / 4) + 1}.${(s % 4) + 1}`
    ruler.current!.setAttribute('aria-valuenow', String(s))
    ruler.current!.setAttribute('aria-valuetext', `Bar ${Math.floor(s / 16) + 1}, beat ${Math.floor((s % 16) / 4) + 1}`)
  }, [stepW])
  const seek = useCallback((s: number) => { pos.current = Math.max(0, Math.min(steps - 0.01, s)); showPos() }, [steps, showPos])
  useLayoutEffect(() => { if (pos.current >= steps) pos.current = 0; showPos() }, [steps, showPos])

  useEffect(() => {
    if (!playing) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const strike = (step: number) => {
      if (still) return
      const hopped = new Set<Element>()
      scroller.current!.querySelectorAll<HTMLElement>(`.layer:not(.silent) [data-s="${step}"]`).forEach((n) => {
        n.animate([{ boxShadow: '0 0 0 4px color-mix(in srgb, var(--c) 40%, transparent)', transform: 'scaleY(1.12)' }, { boxShadow: '0 0 0 0 transparent', transform: 'none' }], { duration: 300, easing: 'ease-out' })
        const row = n.closest('.layer')!
        if (hopped.has(row) || !settings.hop) return
        hopped.add(row)
        row.querySelector('.hop')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-5px) rotate(-3deg)' }, { transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out' })
      })
    }
    let frame = 0, last = performance.now()
    if (Number.isInteger(pos.current)) strike(pos.current)
    const tick = (now: number) => {
      const before = Math.floor(pos.current)
      pos.current = (pos.current + ((now - last) / 1000) * (bpm / 60) * 4) % steps
      last = now
      const step = Math.floor(pos.current)
      if (step !== before) strike(step)
      showPos()
      const el = scroller.current!
      if (settings.follow && el.scrollWidth > el.clientWidth) {
        const x = pos.current * stepW, view = el.clientWidth - side
        if (x < el.scrollLeft || x > el.scrollLeft + view - 24) el.scrollLeft = Math.max(0, x - 24)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, bpm, steps, stepW, side, settings.follow, settings.hop, showPos])

  /* Zoom keeps the middle of the view in place. */
  const setZoom = (z: number) => {
    const next = Math.min(4, Math.max(1, Math.round(z * 4) / 4)), el = scroller.current!
    const view = el.clientWidth - side, mid = (el.scrollLeft + view / 2) / zoom
    setZoomValue(next)
    requestAnimationFrame(() => { el.scrollLeft = mid * next - view / 2 })
  }

  /* ---- Notes and layers ---- */
  const picked = selection?.cells.size ? selection : null
  const moveSelection = (dSteps: number, dPitch: number) => {
    const l = layers.find((x) => x.id === picked?.layer)
    if (!picked || !l) return
    const top = isDrum(l) ? rowCount(l) - 1 : 108, bottom = isDrum(l) ? 0 : 12
    const from = [...picked.cells]
    /* Stop at the edges rather than losing notes. */
    const ds = Math.max(-Math.min(...from.map(stepOf)), Math.min(steps - 1 - Math.max(...from.map(stepOf)), dSteps))
    const dp = Math.max(bottom - Math.min(...from.map(pitchOf)), Math.min(top - Math.max(...from.map(pitchOf)), dPitch))
    if (!ds && !dp) return
    checkpoint()
    const moved = new Set(from.map((c) => cell(pitchOf(c) + dp, stepOf(c) + ds)))
    patchLayer(l.id, { cells: new Set([...[...l.cells].filter((c) => !picked.cells.has(c)), ...moved]) })
    setSelection({ layer: l.id, cells: moved })
  }
  const deleteSelection = () => {
    const l = layers.find((x) => x.id === picked?.layer)
    if (!picked || !l) return
    checkpoint()
    patchLayer(l.id, { cells: new Set([...l.cells].filter((c) => !picked.cells.has(c))) })
    setSelection(null)
  }
  const removeLayer = (l: Layer) => {
    checkpoint()
    setLayers((ls) => ls.filter((x) => x.id !== l.id))
    toast(`Removed ${l.name}. Press Ctrl+Z to bring it back.`)
  }

  /* ---- Shortcuts ---- */
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = (e) => {
    const t = e.target as HTMLElement
    if (route.dialog || t.closest('dialog, [role=menu]') || t.matches('input:not([type=range]):not([type=radio]), select, textarea')) return
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
    const run = (fn: () => void) => { e.preventDefault(); fn() }
    if (mod) {
      if (k === 'z') run(() => { setSelection(null); if (e.shiftKey) redo(); else undo() })
      else if (k === 'y') run(redo)
      else if (k === 'a' && active) run(() => { setTool('select'); setSelection({ layer: active.id, cells: new Set([...active.cells].filter((c) => stepOf(c) < steps)) }) })
      return
    }
    if (e.altKey) return
    if (k === ' ' && !t.matches('button')) return run(() => setPlaying((p) => !p))
    const arrows: Record<string, [number, number]> = { arrowleft: [-snap, 0], arrowright: [snap, 0], arrowup: [0, 1], arrowdown: [0, -1] }
    if (arrows[k] && picked && !t.matches('input, [role=slider]')) return run(() => moveSelection(...arrows[k]))
    if ((k === 'delete' || k === 'backspace') && picked) return run(deleteSelection)
    if (k === 'home' && !t.matches('input')) return run(() => { seek(0); scroller.current!.scrollLeft = 0 })
    const actions: Record<string, () => void> = {
      d: () => { setTool('draw'); setSelection(null) }, v: () => setTool('select'), e: () => { setTool('erase'); setSelection(null) },
      m: () => active && patchLayer(active.id, { mute: !active.mute }), s: () => active && patchLayer(active.id, { solo: !active.solo }),
      a: () => go('editor', 'add-instrument'), '?': () => go('editor', 'shortcuts'), escape: () => setSelection(null),
      '+': () => setZoom(zoom + 0.5), '=': () => setZoom(zoom + 0.5), '-': () => setZoom(zoom - 0.5), '0': () => setZoom(1),
    }
    if (actions[k]) run(actions[k])
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => onKey.current(e)
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])

  const chooseTool = (t: Tool) => { setTool(t); if (t !== 'select') setSelection(null) }
  const anySolo = layers.some((l) => l.solo)
  const scrub = (e: React.PointerEvent) => seek((e.clientX - ruler.current!.getBoundingClientRect().left) / stepW)

  return (
    <div className="editor" onMouseDown={(e) => {
      /* Mouse clicks leave focus alone, so Space keeps meaning play. Keyboard focus is untouched. */
      if ((e.target as HTMLElement).closest('button')) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur() }
    }}>
      <header className="topbar">
        <div className="topbar-start">
          <button type="button" className="brand" aria-label="All projects" data-tip="All projects" onClick={() => go('projects')}><Mark size={32} /></button>
          <Menu label={`${project.name}, project options`} className="project-btn" items={[
            { label: 'Rename', icon: Pencil, onSelect: () => go('editor', 'rename', project.id) },
            { label: 'Duplicate', icon: Copy, onSelect: () => app.duplicateProject(project.id) },
            'line',
            { label: 'New project', icon: Plus, onSelect: app.newProject },
            { label: 'All projects', icon: FolderOpen, onSelect: () => go('projects') },
            'line',
            { label: 'Delete', icon: Trash2, danger: true, onSelect: () => go('editor', 'delete', project.id) },
          ]}><span>{project.name}</span><ChevronDown size={16} aria-hidden /></Menu>
        </div>
        <div className="transport" role="group" aria-label="Transport">
          <IconButton icon={SkipBack} label="Back to start" keys="Home" onClick={() => { seek(0); scroller.current!.scrollLeft = 0 }} />
          <button type="button" className={`play${playing ? ' on' : ''}`} aria-label={playing ? 'Pause' : 'Play'} data-tip={`${playing ? 'Pause' : 'Play'}  Space`} onClick={() => setPlaying(!playing)}>
            {playing ? <Pause size={22} fill="currentColor" strokeWidth={0} aria-hidden /> : <Play size={22} fill="currentColor" strokeWidth={0} aria-hidden />}
          </button>
          <span className="readout" ref={readout} role="img" aria-label="Playhead position" data-tip="Bar, beat, step">1.1.1</span>
          <Stepper label="Tempo" unit="bpm" value={bpm} min={40} max={220} onChange={(n) => patchProject(project.id, { bpm: n })} />
          <Stepper label="Loop" unit={bars === 1 ? 'bar' : 'bars'} value={bars} min={1} max={MAX_BARS} onChange={(n) => patchProject(project.id, { bars: n })} />
        </div>
        <div className="topbar-end">
          <IconButton icon={Keyboard} label="Shortcuts" keys="?" onClick={() => go('editor', 'shortcuts')} />
          <IconButton icon={Settings} label="Settings" onClick={() => go('editor', 'settings')} />
          <button type="button" className="btn primary" onClick={() => go('editor', 'export', project.id)}><Download size={17} aria-hidden /><span>Export</span></button>
        </div>
      </header>

      <main className="workspace" ref={scroller} style={vars({ '--head': `${headW}px`, '--keys': `${KEYS}px`, '--side': `${side}px`, '--fold': `${folded}px` })} data-narrow={headW < 200 || undefined}
        onWheel={(e) => { if (e.ctrlKey) setZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25)) }}>
        <div className="canvas" style={{ width: side + gridW + EDGE }}>
          <div className="timeline">
            <div className="tools">
              <div className="toolset" role="group" aria-label="Tools">
                {TOOLS.map((t) => <IconButton key={t.id} icon={t.icon} label={t.label} keys={t.keys} pressed={tool === t.id} onClick={() => chooseTool(t.id)} />)}
              </div>
              <IconButton icon={Undo2} label="Undo" keys="Ctrl+Z" disabled={!app.canUndo} onClick={() => { setSelection(null); undo() }} />
              <IconButton icon={Redo2} label="Redo" keys="Ctrl+Shift+Z" disabled={!app.canRedo} onClick={() => { setSelection(null); redo() }} />
            </div>
            <div className="ruler" ref={ruler} style={{ width: gridW }} role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={steps - 1} aria-valuenow={0}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }}
              onPointerMove={(e) => { if (e.buttons) scrub(e) }}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: 16, PageDown: -16 }[e.key]
                if (by) { e.preventDefault(); seek(Math.floor(pos.current) + by) }
              }}>
              {Array.from({ length: bars }, (_, b) => {
                const left = Math.round(b * 16 * stepW)
                return <div key={b} className="bar" style={{ left, width: Math.round((b + 1) * 16 * stepW) - left }}>
                  <span>{b + 1}</span>{settings.chordNames && project.chords[b] && <strong>{project.chords[b]}</strong>}
                  {[1, 2, 3].map((n) => <i key={n} style={{ left: `${n * 25}%` }} />)}
                </div>
              })}
              <div className="cap" ref={cap} />
            </div>
          </div>

          <div className="stack">
            {layers.map((l) => (
              <LayerRow key={l.id} layer={l} bars={bars} rowH={heightFor(l)} gridW={gridW} tool={tool} snap={snap} active={l.id === active?.id}
                silent={l.mute || (anySolo && !l.solo)} selection={picked?.layer === l.id ? picked.cells : null}
                onActivate={() => setActiveId(l.id)} onSelect={(cells) => setSelection({ layer: l.id, cells })} onMoveSelection={moveSelection}
                onRemove={() => removeLayer(l)} onFocusLayer={() => { setActiveId(l.id); setLayers((ls) => ls.map((x) => ({ ...x, open: x.id === l.id }))) }} />
            ))}
            <div className="playhead" ref={line} hidden={!layers.length} />
          </div>

          {layers.length ? (
            <div className="add-row" style={{ height: addRow }}><button type="button" className="add-btn" onClick={() => go('editor', 'add-instrument')}><Plus size={18} aria-hidden /><span>Add instrument</span></button></div>
          ) : (
            <div className="blank">
              <div className="blank-band"><Illustration id="bongos" size={84} color="#ff5261" /><Illustration id="piano" size={108} color="#2999ff" /><Illustration id="guitar" size={100} color="#ff9322" /></div>
              <h2>Who’s playing?</h2><p>Add an instrument to get a grid you can draw on.</p>
              <button type="button" className="btn primary big" onClick={() => go('editor', 'add-instrument')}><Plus size={18} aria-hidden />Add instrument</button>
            </div>
          )}
        </div>
      </main>

      <footer className="bottombar">
        <div className="snap"><span>Note size</span><Segmented label="Note size" value={snap} onChange={setSnap} options={[{ value: 4, label: '1/4' }, { value: 2, label: '1/8' }, { value: 1, label: '1/16' }]} /></div>
        <p>{picked ? `Selected on ${active?.name}. Drag or use the arrow keys to move, Delete to remove.` : TOOLS.find((t) => t.id === tool)!.hint}</p>
        <div className="zoom">
          <ScreensMenu />
          <IconButton icon={ZoomOut} label="Zoom out" keys="−" size={17} disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)} />
          <Range label="Zoom" min={1} max={4} step={0.25} value={zoom} text={`${zoom * 100}%`} onChange={setZoom} />
          <IconButton icon={ZoomIn} label="Zoom in" keys="+" size={17} disabled={zoom >= 4} onClick={() => setZoom(zoom + 0.5)} />
          <button type="button" className="text-btn" disabled={zoom === 1} onClick={() => setZoom(1)}>Fit</button>
        </div>
      </footer>
    </div>
  )
}
