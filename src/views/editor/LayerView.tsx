import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowDown, ArrowUp, BoxSelect, Eraser, Ghost, Pencil, Redo2, Undo2 } from 'lucide-react'
import { useApp } from '../../app-state'
import { HIGHEST, STEPS_PER_BAR, instrumentOf, isBlackKey, isDrum, noteName, pitchOf, pitchRange, type Layer } from '../../model'
import type { Phrase } from '../../note-edits'
import { toRuns } from '../../notes'
import { useJamState, type Jam } from '../../hooks/useJam'
import { Deck, LiveNotes, deckHeight, homeOctave, plays, shortcut, zoneMiddle } from './Deck'
import { DrumPiece, Illustration } from '../../components/Illustration'
import { Grid, type Tool } from './Grid'
import { IconButton, Segmented, vars } from '../../components/ui'
import { ZoomControl } from '../../components/ZoomControl'
import { useKeys } from '../../hooks/useKeys'
import { EDGE, useTimeline, ViewState } from '../../hooks/useTimeline'
import { Playhead, RULER, Ruler, calm, hop, pulse, type Transport } from './timeline'

const TOOLBAR = 48
const TOOLS = [
  { id: 'draw' as Tool, label: 'Draw', keys: 'D', icon: Pencil },
  { id: 'select' as Tool, label: 'Select', keys: 'V', icon: BoxSelect },
  { id: 'erase' as Tool, label: 'Erase', keys: 'E', icon: Eraser },
]
export type Scope = 'layer' | 'all'

/** What stays the same when you leave one layer and open another. */
export interface Desk { tool: Tool; snap: number; scope: Scope; ghosts: boolean; clipboard?: Phrase; octaves: Record<string, number> }

const roll = (height: number) => Math.max(17, Math.floor((height - TOOLBAR - RULER) / 36))

/** The middle of the notes in use, or of where this instrument usually plays. */
function middle(layer: Layer) {
  const pitches = [...layer.cells].map(pitchOf)
  if (!pitches.length) return instrumentOf(layer.instrument).low + 12
  return (pitches.reduce((a, b) => Math.min(a, b)) + pitches.reduce((a, b) => Math.max(a, b))) / 2
}

/** First visit: same stretch of time as the arrangement, with this layer's notes centered. */
export function firstView(layer: Layer, height: number, from: ViewState, deck: number): ViewState {
  const row = isDrum(layer) ? 0 : Math.max(0, HIGHEST - middle(layer) + 0.5 - (height - TOOLBAR - RULER - deck) / roll(height) / 2)
  return new ViewState(from.zoom, from.step, row)
}

export function LayerView({ layer, width, height, view, onZoom, transport, jam, live, desk, setDesk, onBack, onSwitch, moving }: {
  layer: Layer; width: number; height: number; view: ViewState; onZoom: (view: ViewState) => void; transport: Transport; jam: Jam; live: boolean
  desk: Desk; setDesk: (d: Partial<Desk>) => void; onBack: () => void; onSwitch: (id: string) => void; moving: RefObject<unknown>
}) {
  const { project, patchLayer, undo, redo, canUndo, canRedo, settings, setSettings } = useApp()
  const { bars, layers } = project
  const { tool, snap, scope, ghosts } = desk
  const steps = bars * STEPS_PER_BAR
  const drum = isDrum(layer), [low, high] = pitchRange(layer), rows = high - low + 1
  const side = drum ? (width < 700 ? 92 : 156) : 76
  const open = settings.deck, deck = deckHeight(open, height), room = height - TOOLBAR - RULER - deck
  const rowH = drum ? Math.max(30, Math.floor((room - (view.zoom > 1 ? EDGE : 0)) / rows)) : roll(height)
  const { zoom, zoomKeys, onWheel, scroller, gridW, stepW, setZoom, onScroll } = useTimeline({ view, onZoom, width, side, steps, rowH, transport, follow: settings.follow, live })
  const [hover, setHover] = useState<number | null>(null)
  const band = useRef<HTMLDivElement>(null)

  const anySolo = layers.some((l) => l.solo)
  const heard = useCallback((l: Layer) => !l.mute && (!anySolo || l.solo), [anySolo])
  const others = layers.filter((l) => l.id !== layer.id)
  const ghostLayers = useMemo(() => (ghosts && !drum ? layers.filter((l) => l.id !== layer.id && !isDrum(l) && !l.mute) : []), [ghosts, drum, layers, layer.id])

  /* Notes scrolled out of sight are counted at the edge they are past. */
  const runs = useMemo(() => toRuns(layer, steps), [layer, steps])
  const [seen, setSeen] = useState<[number, number]>([0, 999])
  const look = () => {
    const el = scroller.current!
    const next: [number, number] = [Math.round(el.scrollTop / rowH), Math.round((el.scrollTop + room) / rowH)]
    setSeen((s) => (s[0] === next[0] && s[1] === next[1] ? s : next))
  }
  useEffect(look, [rowH, room, scroller])
  const past = drum || room < 100 ? [] : runs.map((r) => high - r.pitch)
  const above = past.filter((row) => row < seen[0]), below = past.filter((row) => row >= seen[1])
  const reveal = (row: number) => scroller.current!.scrollTo({ top: (row + 0.5) * rowH - room / 2, behavior: calm() ? 'auto' : 'smooth' })

  /* Opening or closing the deck keeps the middle of the grid where it was. */
  const wasDeck = useRef(deck)
  useLayoutEffect(() => {
    scroller.current!.scrollBy(0, (deck - wasDeck.current) / 2)
    wasDeck.current = deck
  }, [deck, scroller])
  const [home] = useState(() => homeOctave(middle(layer)))
  const base = desk.octaves[layer.id] ?? home
  const setBase = (next: number) => {
    if (next === base) return
    setDesk({ octaves: { ...desk.octaves, [layer.id]: next } })
    reveal(high - zoneMiddle(next))
  }
  const phase = useJamState(jam, (s) => s.phase)

  /* ---- Playback ---- */
  const starts = useMemo(() => layers.map((l) => ({ l, at: new Set(toRuns(l, steps).map((r) => r.start)) })), [layers, steps])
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
  }, [live, transport, scope, starts, layer.id, settings.hop, heard, moving, scroller])

  const choose = (tool: Tool) => setDesk({ tool })
  useKeys(live, (k, e) => {
    if (!e.shiftKey && plays(layer, e.code)) return
    return ({
      d: () => choose('draw'), v: () => choose('select'), e: () => choose('erase'),
      g: () => setDesk({ ghosts: !ghosts }), l: () => setDesk({ scope: scope === 'all' ? 'layer' : 'all' }),
      m: () => patchLayer(layer.id, { mute: !layer.mute }), s: () => patchLayer(layer.id, { solo: !layer.solo }),
      ...zoomKeys,
    } as Record<string, () => void>)[k]
  })

  return (
    <>
      <div className="toolbar">
        <div className="toolset" role="group" aria-label="Tools">{TOOLS.map((t) => <IconButton key={t.id} icon={t.icon} label={t.label} keys={shortcut(layer, t.keys)} pressed={tool === t.id} onClick={() => choose(t.id)} />)}</div>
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
          <button type="button" className="ghost-btn" aria-pressed={ghosts && !drum} disabled={drum} data-tip={drum ? 'Drums have no pitches to compare' : `Show other layers in gray  ${shortcut(layer, 'G')}`} onClick={() => setDesk({ ghosts: !ghosts })}><Ghost size={16} aria-hidden /><span>Ghost notes</span></button>
          <ZoomControl zoom={zoom} setZoom={setZoom} />
        </div>
      </div>
      <div className={`scroller${phase === 'recording' ? ' recording' : ''}`} ref={scroller} onScroll={() => { onScroll(); look() }} style={vars({ '--side': `${side}px` })}
        onWheel={onWheel}>
        <div className="canvas" style={{ width: side + gridW + EDGE - 1 }}>
          <div className="timeline">
            <div className="corner-cell" />
            <Ruler transport={transport} bars={bars} gridW={gridW} stepW={stepW} />
          </div>
          <div className="sheet">
            <Keys layer={layer} jam={jam} rowH={rowH} hover={hover} allNames={settings.allNoteNames} />
            <Grid layer={layer} bars={bars} rowH={rowH} gridW={gridW} tool={tool} snap={snap} ghosts={ghostLayers} onHover={setHover} onDraw={transport.onDraw}
              active={live} onCancelRecording={phase !== 'idle' ? jam.cancelRecording : undefined} onBack={onBack} onSelectTool={() => choose('select')} clipboard={desk.clipboard} onCopy={clipboard => setDesk({ clipboard })} />
            <LiveNotes jam={jam} transport={transport} layer={layer} rowH={rowH} gridW={gridW} stepW={stepW} high={high} />
            <Playhead transport={transport} stepW={stepW} />
          </div>
        </div>
      </div>
      {above.length > 0 && <button type="button" className="beyond up" onClick={() => reveal(Math.max(...above))}><ArrowUp size={12} aria-hidden />{above.length} higher</button>}
      {below.length > 0 && <button type="button" className="beyond down" style={{ bottom: deck + 20 }} onClick={() => reveal(Math.min(...below))}><ArrowDown size={12} aria-hidden />{below.length} lower</button>}
      <Deck layer={layer} open={open} onToggle={(deck) => setSettings({ deck })} live={live} width={width} height={height} base={base} setBase={setBase} jam={jam} />
    </>
  )
}

/** Row names down the side. A row lights up under the pointer and while its note is played. */
function Keys({ layer, jam, rowH, hover, allNames }: { layer: Layer; jam: Jam; rowH: number; hover: number | null; allNames: boolean }) {
  const held = useJamState(jam, (s) => s.held)
  const hits = instrumentOf(layer.instrument).hits, [low, high] = pitchRange(layer)
  return (
    <div className={`keys${hits ? ' drum' : ''}`} aria-hidden="true">
      {Array.from({ length: high - low + 1 }, (_, i) => {
        const pitch = high - i, lit = hover === pitch || held.has(pitch)
        if (hits) return <span key={pitch} className={lit ? 'lit' : undefined} style={{ height: rowH }}><DrumPiece name={hits[pitch]} size={Math.min(46, rowH - 6)} />{hits[pitch]}</span>
        const kind = isBlackKey(pitch) ? 'black' : [0, 5].includes(pitch % 12) ? 'gap' : ''
        return <span key={pitch} className={`${kind}${lit ? ' lit' : ''}`} style={{ height: rowH }}>{pitch % 12 === 0 || allNames || lit ? noteName(pitch) : ''}</span>
      })}
    </div>
  )
}
