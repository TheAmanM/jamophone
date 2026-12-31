import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowDown, ArrowUp, BoxSelect, Eraser, Ghost, Pencil, Redo2, Undo2 } from 'lucide-react'
import { useApp } from './app-state'
import { HIGHEST, STEPS_PER_BAR, cell, instrumentOf, isBlackKey, isDrum, noteName, pitchOf, pitchRange, stepOf, toRuns, type Layer } from './model'
import { DrumPiece, Illustration } from './Illustration'
import { Grid, type Tool } from './Grid'
import { IconButton, Segmented, vars } from './ui'
import { ScreensMenu } from './ScreensMenu'
import { ZoomControl } from './ZoomControl'
import { EDGE, Playhead, RULER, Ruler, calm, hop, pulse, useKeys, useTimeline, type Transport, type ViewState } from './timeline'

const TOOLBAR = 48
const TOOLS = [
  { id: 'draw' as Tool, label: 'Draw', keys: 'D', icon: Pencil },
  { id: 'select' as Tool, label: 'Select', keys: 'V', icon: BoxSelect },
  { id: 'erase' as Tool, label: 'Erase', keys: 'E', icon: Eraser },
]
export type Scope = 'layer' | 'all'

/** What stays the same when you leave one layer and open another. */
export interface Desk { tool: Tool; snap: number; scope: Scope; ghosts: boolean }

const roll = (height: number) => Math.max(17, Math.floor((height - TOOLBAR - RULER) / 36))

/** First visit: same stretch of time as the arrangement, with this layer's notes centered. */
export function firstView(layer: Layer, height: number, from: ViewState): ViewState {
  if (isDrum(layer)) return { ...from, row: 0 }
  const pitches = [...layer.cells].map(pitchOf), low = instrumentOf(layer.instrument).low
  const mid = pitches.length ? (pitches.reduce((a, b) => Math.min(a, b)) + pitches.reduce((a, b) => Math.max(a, b))) / 2 : low + 12
  return { ...from, row: Math.max(0, HIGHEST - mid + 0.5 - (height - TOOLBAR - RULER) / roll(height) / 2) }
}

export function LayerView({ layer, width, height, view, onZoom, transport, live, desk, setDesk, onBack, onSwitch, moving }: {
  layer: Layer; width: number; height: number; view: ViewState; onZoom: () => void; transport: Transport; live: boolean
  desk: Desk; setDesk: (d: Partial<Desk>) => void; onBack: () => void; onSwitch: (id: string) => void; moving: RefObject<unknown>
}) {
  const { project, patchLayer, checkpoint, undo, redo, canUndo, canRedo, settings } = useApp()
  const { bars, layers } = project
  const { tool, snap, scope, ghosts } = desk
  const steps = bars * STEPS_PER_BAR
  const drum = isDrum(layer), hits = instrumentOf(layer.instrument).hits, [low, high] = pitchRange(layer), rows = high - low + 1
  const side = drum ? (width < 700 ? 92 : 156) : 76
  const room = height - TOOLBAR - RULER
  const rowH = drum ? Math.max(30, Math.floor((room - (view.zoom > 1 ? EDGE : 0)) / rows)) : roll(height)
  const { scroller, gridW, stepW, setZoom, onScroll } = useTimeline({ view, onZoom, width, side, steps, rowH, transport, follow: settings.follow, live })
  const [selection, setSelection] = useState<Set<number> | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const picked = selection?.size ? selection : null
  const band = useRef<HTMLDivElement>(null)

  const anySolo = layers.some((l) => l.solo)
  const heard = (l: Layer) => !l.mute && (!anySolo || l.solo)
  const others = layers.filter((l) => l.id !== layer.id)
  const ghostLayers = useMemo(() => (ghosts && !drum ? layers.filter((l) => l.id !== layer.id && !isDrum(l) && !l.mute) : []), [ghosts, drum, layers, layer.id])

  /* Notes scrolled out of sight are counted at the edge they are past. */
  const runs = useMemo(() => toRuns(layer.cells, steps), [layer.cells, steps])
  const [seen, setSeen] = useState<[number, number]>([0, 999])
  const look = () => {
    const el = scroller.current!
    const next: [number, number] = [Math.round(el.scrollTop / rowH), Math.round((el.scrollTop + room) / rowH)]
    setSeen((s) => (s[0] === next[0] && s[1] === next[1] ? s : next))
  }
  useEffect(look, [rowH, room])
  const past = drum ? [] : runs.map((r) => high - r.pitch)
  const above = past.filter((row) => row < seen[0]), below = past.filter((row) => row >= seen[1])
  const reveal = (row: number) => scroller.current!.scrollTo({ top: (row + 0.5) * rowH - room / 2, behavior: calm() ? 'auto' : 'smooth' })

  /* ---- Playback ---- */
  const starts = useMemo(() => layers.map((l) => ({ l, at: new Set(toRuns(l.cells, steps).map((r) => r.start)) })), [layers, steps])
  useEffect(() => {
    if (!live || !transport.playing || calm()) return
    return transport.subscribe((_, struck) => {
      if (struck === null || moving.current) return
      for (const { l, at } of starts) {
        const mine = l.id === layer.id
        if (!at.has(struck) || (scope === 'layer' ? !mine : !heard(l))) continue
        if (mine) scroller.current!.querySelectorAll(`.own[data-s="${struck}"]`).forEach(pulse)
        else scroller.current!.querySelectorAll(`[data-ghost="${l.id} ${struck}"]`).forEach((n) => n.animate([{ background: '#aab1c0' }, {}], { duration: 380, easing: 'ease-out' }))
        if (settings.hop) hop(mine ? document.querySelector('.topbar .hop') : band.current?.querySelector(`[data-band="${l.id}"]`))
      }
    })
  }, [live, transport, scope, starts, layer.id, settings.hop, anySolo])

  /* ---- Selection ---- */
  const moveSelection = (dSteps: number, dPitch: number) => {
    if (!picked) return
    const from = [...picked], at = from.map(stepOf), pitch = from.map(pitchOf)
    /* Stop at the edges rather than losing notes. */
    const ds = Math.max(-Math.min(...at), Math.min(steps - 1 - Math.max(...at), dSteps))
    const dp = Math.max(low - Math.min(...pitch), Math.min(high - Math.max(...pitch), dPitch))
    if (!ds && !dp) return
    checkpoint()
    const moved = new Set(from.map((c) => cell(pitchOf(c) + dp, stepOf(c) + ds)))
    patchLayer(layer.id, { cells: new Set([...[...layer.cells].filter((c) => !picked.has(c)), ...moved]) })
    setSelection(moved)
  }
  const choose = (t: Tool) => { setDesk({ tool: t }); if (t !== 'select') setSelection(null) }

  useKeys(live, (k, _, t) => {
    const arrows: Record<string, [number, number]> = { arrowleft: [-snap, 0], arrowright: [snap, 0], arrowup: [0, 1], arrowdown: [0, -1] }
    if (arrows[k]) return picked && !t.matches('input, [role=slider]') ? () => moveSelection(...arrows[k]) : undefined
    if (k === 'delete' || k === 'backspace') return picked ? () => { checkpoint(); patchLayer(layer.id, { cells: new Set([...layer.cells].filter((c) => !picked.has(c))) }); setSelection(null) } : undefined
    return ({
      escape: () => (picked ? setSelection(null) : onBack()),
      'mod+a': () => { setDesk({ tool: 'select' }); setSelection(new Set([...layer.cells].filter((c) => stepOf(c) < steps))) },
      d: () => choose('draw'), v: () => choose('select'), e: () => choose('erase'),
      g: () => setDesk({ ghosts: !ghosts }), l: () => setDesk({ scope: scope === 'all' ? 'layer' : 'all' }),
      m: () => patchLayer(layer.id, { mute: !layer.mute }), s: () => patchLayer(layer.id, { solo: !layer.solo }),
      '+': () => setZoom(view.zoom + 0.5), '=': () => setZoom(view.zoom + 0.5), '-': () => setZoom(view.zoom - 0.5), '0': () => setZoom(1),
    } as Record<string, () => void>)[k]
  })
  /* Undo can take back the very notes that are selected. */
  useEffect(() => { if (picked && [...picked].some((c) => !layer.cells.has(c))) setSelection(null) }, [layer.cells])

  return (
    <>
      <div className="toolbar">
        <div className="toolset" role="group" aria-label="Tools">{TOOLS.map((t) => <IconButton key={t.id} icon={t.icon} label={t.label} keys={t.keys} pressed={tool === t.id} onClick={() => choose(t.id)} />)}</div>
        <div className="snap"><span>Note size</span><Segmented label="Note size" value={snap} onChange={(n) => setDesk({ snap: n })} options={[{ value: 4, label: '1/4' }, { value: 2, label: '1/8' }, { value: 1, label: '1/16' }]} /></div>
        <div className="toolset">
          <IconButton icon={Undo2} label="Undo" keys="Ctrl+Z" disabled={!canUndo} onClick={undo} />
          <IconButton icon={Redo2} label="Redo" keys="Ctrl+Shift+Z" disabled={!canRedo} onClick={redo} />
        </div>
        <div className="scope">
          <span>Play</span>
          <Segmented label="What plays" value={scope} onChange={(v) => setDesk({ scope: v })} options={[{ value: 'layer', label: 'Layer' }, { value: 'all', label: 'All' }]} />
          <div className="band" ref={band}>{others.map((l) => (
            <button key={l.id} type="button" className={scope === 'all' && heard(l) ? 'on' : undefined} aria-label={`Switch to ${l.name}`} title={`Switch to ${l.name}`} onClick={() => onSwitch(l.id)}><span data-band={l.id}><Illustration id={l.instrument} size={26} color={l.color} /></span></button>
          ))}</div>
        </div>
        <div className="zoom">
          <button type="button" className="ghost-btn" aria-pressed={ghosts && !drum} disabled={drum} data-tip={drum ? 'Drums have no pitches to compare' : 'Show other layers in gray  G'} onClick={() => setDesk({ ghosts: !ghosts })}><Ghost size={16} aria-hidden /><span>Ghost notes</span></button>
          <ScreensMenu />
          <ZoomControl zoom={view.zoom} setZoom={setZoom} />
        </div>
      </div>
      <div className="scroller" ref={scroller} onScroll={() => { onScroll(); look() }} style={vars({ '--side': `${side}px` })}
        onWheel={(e) => { if (e.ctrlKey) setZoom(view.zoom + (e.deltaY < 0 ? 0.25 : -0.25)) }}>
        <div className="canvas" style={{ width: side + gridW + EDGE - 1 }}>
          <div className="timeline">
            <div className="corner-cell" />
            <Ruler transport={transport} bars={bars} gridW={gridW} stepW={stepW} chords={settings.chordNames ? project.chords : []} />
          </div>
          <div className="sheet">
            <div className={`keys${drum ? ' drum' : ''}`} aria-hidden="true">
              {Array.from({ length: rows }, (_, i) => {
                const pitch = high - i
                if (hits) return <span key={pitch} className={hover === pitch ? 'lit' : undefined} style={{ height: rowH }}><DrumPiece name={hits[pitch]} size={Math.min(46, rowH - 6)} />{hits[pitch]}</span>
                const kind = isBlackKey(pitch) ? 'black' : [0, 5].includes(pitch % 12) ? 'gap' : ''
                return <span key={pitch} className={`${kind}${hover === pitch ? ' lit' : ''}`} style={{ height: rowH }}>{pitch % 12 === 0 || settings.allNoteNames || hover === pitch ? noteName(pitch) : ''}</span>
              })}
            </div>
            <Grid layer={layer} bars={bars} rowH={rowH} gridW={gridW} tool={tool} snap={snap} selection={picked} ghosts={ghostLayers} onHover={setHover} onSelect={setSelection} onMoveSelection={moveSelection} />
            <Playhead transport={transport} stepW={stepW} />
          </div>
        </div>
      </div>
      {above.length > 0 && <button type="button" className="beyond up" onClick={() => reveal(Math.max(...above))}><ArrowUp size={12} aria-hidden />{above.length} higher</button>}
      {below.length > 0 && <button type="button" className="beyond down" onClick={() => reveal(Math.min(...below))}><ArrowDown size={12} aria-hidden />{below.length} lower</button>}
    </>
  )
}
