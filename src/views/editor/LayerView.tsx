import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowDown, ArrowUp, BoxSelect, Eraser, Ghost, Pencil, Redo2, Undo2 } from 'lucide-react'
import { useApp } from '../../app-state'
import {
  HIGHEST,
  STEPS_PER_BAR,
  instrumentOf,
  isBlackKey,
  isDrum,
  noteName,
  pitchOf,
  pitchRange,
  type Layer,
} from '../../model'
import type { Phrase } from '../../note-edits'
import { toRuns } from '../../notes'
import { ariaKeys, keysFor, type ShortcutId } from '../../shortcuts'
import { useJamState, type Jam } from '../../hooks/useJam'
import { Deck, LiveNotes, deckHeight, homeOctave, zoneMiddle } from './Deck'
import { DrumPiece, Illustration } from '../../components/Illustration'
import { Grid, type Tool } from './Grid'
import { IconButton, KeyHint, Segmented, TipButton, tipText, vars } from '../../components/ui'
import { ZoomControl } from '../../components/ZoomControl'
import { useShortcuts } from '../../hooks/useKeys'
import { EDGE, useTimeline, ViewState } from '../../hooks/useTimeline'
import { Playhead, RULER, Ruler, calm, hop, pulse, type Transport } from './timeline'

const TOOLBAR = 48
const TOOLS = [
  { id: 'draw', label: 'Draw', icon: Pencil },
  { id: 'select', label: 'Select', icon: BoxSelect },
  { id: 'erase', label: 'Erase', icon: Eraser },
] as const
const SIZES: { value: number; label: string; tip: string; keys: ShortcutId }[] = [
  { value: 4, label: '1/4', tip: 'Quarter notes', keys: 'quarter' },
  { value: 2, label: '1/8', tip: 'Eighth notes', keys: 'eighth' },
  { value: 1, label: '1/16', tip: 'Sixteenth notes', keys: 'sixteenth' },
]
export type Scope = 'layer' | 'all'

/** What stays the same when you leave one layer and open another. */
export interface Desk {
  tool: Tool
  snap: number
  scope: Scope
  ghosts: boolean
  clipboard?: Phrase
  octaves: Record<string, number>
}

const roll = (height: number) => Math.max(17, Math.floor((height - TOOLBAR - RULER) / 36))

/** The middle of the notes in use, or of where this instrument usually plays. */
function middle(layer: Layer) {
  const pitches = [...layer.cells].map(pitchOf)
  if (!pitches.length) return instrumentOf(layer.instrument).low + 12
  return (pitches.reduce((a, b) => Math.min(a, b)) + pitches.reduce((a, b) => Math.max(a, b))) / 2
}

/** First visit: same stretch of time as the arrangement, with this layer's notes centered. */
export function firstView(layer: Layer, height: number, from: ViewState, deck: number): ViewState {
  const row = isDrum(layer)
    ? 0
    : Math.max(0, HIGHEST - middle(layer) + 0.5 - (height - TOOLBAR - RULER - deck) / roll(height) / 2)
  return new ViewState(from.zoom, from.step, row)
}

export function LayerView({
  layer,
  width,
  height,
  view,
  onZoom,
  transport,
  jam,
  live,
  desk,
  setDesk,
  onBack,
  onSwitch,
  moving,
}: {
  layer: Layer
  width: number
  height: number
  view: ViewState
  onZoom: (view: ViewState) => void
  transport: Transport
  jam: Jam
  live: boolean
  desk: Desk
  setDesk: (d: Partial<Desk>) => void
  onBack: () => void
  onSwitch: (id: string) => void
  moving: RefObject<unknown>
}) {
  const { project, patchLayer, undo, redo, canUndo, canRedo, settings, setSettings } = useApp()
  const { bars, layers } = project
  const { tool, snap, scope, ghosts } = desk
  const steps = bars * STEPS_PER_BAR
  const drum = isDrum(layer),
    [low, high] = pitchRange(layer),
    rows = high - low + 1
  const side = drum ? (width < 700 ? 92 : 156) : 76
  const open = settings.deck,
    deck = deckHeight(open, height),
    room = height - TOOLBAR - RULER - deck
  const rowH = drum ? Math.max(30, Math.floor((room - (view.zoom > 1 ? EDGE : 0)) / rows)) : roll(height)
  const { zoom, zoomKeys, onWheel, scroller, gridW, stepW, setZoom, onScroll } = useTimeline({
    view,
    onZoom,
    width,
    side,
    steps,
    rowH,
    transport,
    follow: settings.follow,
    live,
  })
  const [hover, setHover] = useState<number | null>(null)
  const band = useRef<HTMLDivElement>(null)

  const anySolo = layers.some((l) => l.solo)
  const heard = useCallback((l: Layer) => !l.mute && (!anySolo || l.solo), [anySolo])
  const others = layers.filter((l) => l.id !== layer.id)
  const ghostLayers = useMemo(
    () => (ghosts && !drum ? layers.filter((l) => l.id !== layer.id && !isDrum(l) && !l.mute) : []),
    [ghosts, drum, layers, layer.id],
  )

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
  const above = past.filter((row) => row < seen[0]),
    below = past.filter((row) => row >= seen[1])
  const reveal = (row: number) =>
    scroller.current!.scrollTo({ top: (row + 0.5) * rowH - room / 2, behavior: calm() ? 'auto' : 'smooth' })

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
  const starts = useMemo(
    () => layers.map((l) => ({ l, at: new Set(toRuns(l, steps).map((r) => r.start)) })),
    [layers, steps],
  )
  useEffect(() => {
    if (!live || !transport.playing || calm()) return
    return transport.subscribe((_, struck) => {
      if (struck === null || moving.current) return
      for (const { l, at } of starts) {
        const mine = l.id === layer.id
        if (!at.has(struck) || (scope === 'layer' ? !mine : !heard(l))) continue
        if (mine) scroller.current!.querySelectorAll(`[data-ui~="own"][data-s="${struck}"]`).forEach(pulse)
        else
          scroller
            .current!.querySelectorAll(`[data-ghost="${l.id} ${struck}"]`)
            .forEach((n) =>
              n.animate(
                [{ background: 'color-mix(in srgb, var(--color-muted-foreground) 50%, transparent)' }, {}],
                { duration: 380, easing: 'ease-out' },
              ),
            )
        if (settings.hop)
          hop(
            mine
              ? document.querySelector('[data-ui~="topbar"] [data-ui~="hop"]')
              : band.current?.querySelector(`[data-band="${l.id}"]`),
          )
      }
    })
  }, [live, transport, scope, starts, layer.id, settings.hop, heard, moving, scroller])

  const choose = (tool: Tool) => setDesk({ tool })
  const at = layers.indexOf(layer),
    previous = at > 0 ? layers[at - 1] : undefined,
    next = layers[at + 1] as Layer | undefined
  const switchKeys = (l: Layer) =>
    l === previous ? keysFor('previousLayer', layer) : l === next ? keysFor('nextLayer', layer) : undefined
  useShortcuts(
    live,
    () => ({
      draw: () => choose('draw'),
      select: () => choose('select'),
      erase: () => choose('erase'),
      quarter: () => setDesk({ snap: 4 }),
      eighth: () => setDesk({ snap: 2 }),
      sixteenth: () => setDesk({ snap: 1 }),
      ghosts: () => setDesk({ ghosts: !ghosts }),
      scope: () => setDesk({ scope: scope === 'all' ? 'layer' : 'all' }),
      mute: () => patchLayer(layer.id, { mute: !layer.mute }),
      solo: () => patchLayer(layer.id, { solo: !layer.solo }),
      previousLayer: previous && (() => onSwitch(previous.id)),
      nextLayer: next && (() => onSwitch(next.id)),
      ...zoomKeys,
    }),
    layer,
  )

  return (
    <>
      <div
        data-toolbar=""
        className="flex h-12 flex-none items-center gap-4 border-0 border-b border-solid border-border bg-background px-3 py-0 text-muted-foreground max-2xl:gap-3 max-lg:scrollbar-none max-lg:overflow-x-auto"
      >
        <div className="flex gap-0.5 max-lg:flex-none" role="group" aria-label="Tools">
          {TOOLS.map((t) => (
            <IconButton
              key={t.id}
              icon={t.icon}
              label={t.label}
              keys={keysFor(t.id, layer)}
              pressed={tool === t.id}
              onClick={() => choose(t.id)}
            />
          ))}
        </div>
        <div className="flex items-center gap-2.5 max-lg:flex-none">
          <span className="max-2xl:hidden">Note size</span>
          <Segmented
            label="Note size"
            value={snap}
            onChange={(n) => setDesk({ snap: n })}
            options={SIZES.map((s) => ({ ...s, keys: keysFor(s.keys, layer) }))}
          />
        </div>
        <div className="flex gap-3 max-lg:flex-none">
          <IconButton
            icon={Undo2}
            label="Undo"
            keys={keysFor('undo', layer)}
            disabled={!canUndo}
            onClick={undo}
          />
          <IconButton
            icon={Redo2}
            label="Redo"
            keys={keysFor('redo', layer)}
            disabled={!canRedo}
            onClick={redo}
          />
        </div>
        <div className="flex items-center gap-2.5 border-0 border-l border-solid border-border pl-4 max-2xl:pl-3 max-lg:flex-none">
          <span className="max-2xl:hidden">Play</span>
          <Segmented
            label="What plays"
            tip="Play this layer or all of them"
            keys={keysFor('scope', layer)}
            value={scope}
            onChange={(v) => setDesk({ scope: v })}
            options={[
              { value: 'layer', label: 'Layer' },
              { value: 'all', label: 'All' },
            ]}
          />
          <div className="flex gap-px" ref={band}>
            {others.map((l) => {
              const keys = switchKeys(l)
              return (
                <button
                  key={l.id}
                  type="button"
                  data-on={scope === 'all' && heard(l) ? '' : undefined}
                  className="group relative cursor-pointer rounded-md border-0 bg-background/0 p-1 text-foreground select-none hover:bg-accent focus-visible:bg-accent disabled:cursor-default disabled:opacity-40"
                  aria-label={`Switch to ${l.name}`}
                  title={tipText(`Switch to ${l.name}`, keys)}
                  aria-keyshortcuts={keys && ariaKeys(keys)}
                  onClick={() => onSwitch(l.id)}
                >
                  <span
                    className="block opacity-30 saturate-50 transition-opacity duration-150 group-hover:opacity-100 group-hover:filter-none group-focus-visible:opacity-100 group-focus-visible:filter-none group-data-on:opacity-100 group-data-on:filter-none"
                    data-band={l.id}
                  >
                    <Illustration className="block" id={l.instrument} size={26} color={l.color} />
                  </span>
                  <KeyHint keys={keys} />
                </button>
              )
            })}
          </div>
        </div>
        <div data-zoom="" className="ml-auto flex items-center justify-end gap-1 max-lg:flex-none">
          <TipButton
            className="mr-1.5 flex h-8 items-center gap-2 rounded-lg px-2.5 py-0 font-medium whitespace-nowrap hover:enabled:not-aria-pressed:bg-accent hover:enabled:not-aria-pressed:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
            aria-pressed={ghosts && !drum}
            disabled={drum}
            tip={drum ? 'Drums have no pitches to compare' : 'Show other layers in gray'}
            keys={drum ? undefined : keysFor('ghosts', layer)}
            onClick={() => setDesk({ ghosts: !ghosts })}
          >
            <Ghost size={16} aria-hidden />
            <span className="max-xl:hidden">Ghost notes</span>
          </TipButton>
          <ZoomControl zoom={zoom} setZoom={setZoom} />
        </div>
      </div>
      <div
        data-ui="scroller"
        data-recording={phase === 'recording' ? '' : undefined}
        className="min-h-0 flex-1 scrollbar-thin overflow-auto overscroll-none"
        ref={scroller}
        onScroll={() => {
          onScroll()
          look()
        }}
        style={vars({ '--side': `${side}px`, scrollPadding: '2.75rem 1.5rem 1.5rem var(--side)' })}
        onWheel={onWheel}
      >
        <div className="relative" style={{ width: side + gridW + EDGE - 1 }}>
          <div className="sticky top-0 z-20 flex h-11 border-0 border-b border-solid border-input bg-background">
            <div
              style={{ width: side }}
              className="sticky left-0 z-3 flex flex-none items-center gap-3 bg-background py-0 pr-2 pl-5 text-muted-foreground"
            />
            <Ruler transport={transport} bars={bars} gridW={gridW} stepW={stepW} />
          </div>
          <div className="relative flex">
            <Keys layer={layer} jam={jam} rowH={rowH} hover={hover} allNames={settings.allNoteNames} />
            <Grid
              layer={layer}
              bars={bars}
              rowH={rowH}
              gridW={gridW}
              tool={tool}
              snap={snap}
              ghosts={ghostLayers}
              onHover={setHover}
              onDraw={transport.onDraw}
              active={live}
              onCancelRecording={phase !== 'idle' ? jam.cancelRecording : undefined}
              onBack={onBack}
              onSelectTool={() => choose('select')}
              clipboard={desk.clipboard}
              onCopy={(clipboard) => setDesk({ clipboard })}
            />
            <LiveNotes
              jam={jam}
              transport={transport}
              layer={layer}
              rowH={rowH}
              gridW={gridW}
              stepW={stepW}
              high={high}
            />
            <Playhead transport={transport} stepW={stepW} />
          </div>
        </div>
      </div>
      {above.length > 0 && (
        <button
          type="button"
          className="absolute top-28 right-7 z-5 flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-background py-1.5 pr-3 pl-2 text-xs font-medium text-foreground ring-1 ring-input select-none hover:bg-accent disabled:cursor-default disabled:opacity-40"
          onClick={() => reveal(Math.max(...above))}
        >
          <ArrowUp size={12} aria-hidden />
          {above.length} higher
        </button>
      )}
      {below.length > 0 && (
        <button
          type="button"
          data-ui="down"
          className="absolute right-7 bottom-5 z-5 flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-background py-1.5 pr-3 pl-2 text-xs font-medium text-foreground ring-1 ring-input select-none hover:bg-accent disabled:cursor-default disabled:opacity-40"
          style={{ bottom: deck + 20 }}
          onClick={() => reveal(Math.min(...below))}
        >
          <ArrowDown size={12} aria-hidden />
          {below.length} lower
        </button>
      )}
      <Deck
        layer={layer}
        open={open}
        onToggle={(deck) => setSettings({ deck })}
        live={live}
        width={width}
        height={height}
        base={base}
        setBase={setBase}
        jam={jam}
      />
    </>
  )
}

/** Row names down the side. A row lights up under the pointer and while its note is played. */
function Keys({
  layer,
  jam,
  rowH,
  hover,
  allNames,
}: {
  layer: Layer
  jam: Jam
  rowH: number
  hover: number | null
  allNames: boolean
}) {
  const held = useJamState(jam, (s) => s.held)
  const hits = instrumentOf(layer.instrument).hits,
    [low, high] = pitchRange(layer)
  return (
    <div
      data-drum={hits ? '' : undefined}
      data-ui="keys"
      style={{ width: 'var(--side)' }}
      className="group sticky left-0 z-7 flex-none touch-pan-y bg-background"
      aria-hidden="true"
    >
      {Array.from({ length: high - low + 1 }, (_, i) => {
        const pitch = high - i,
          lit = hover === pitch || held.has(pitch)
        if (hits)
          return (
            <span
              key={pitch}
              data-lit={lit ? '' : undefined}
              data-ui={lit ? 'lit' : undefined}
              className="not-first:border-0 not-first:border-t not-first:border-solid not-first:border-border flex items-center justify-end pr-2 text-xs whitespace-nowrap text-muted-foreground group-data-drum:justify-start group-data-drum:gap-3 group-data-drum:py-0 group-data-drum:pr-1.5 group-data-drum:pl-3.5 group-data-drum:text-sm group-data-drum:font-medium group-data-drum:text-foreground data-lit:font-semibold data-lit:text-foreground max-md:group-data-drum:gap-1.5 max-md:group-data-drum:pl-1 max-md:group-data-drum:text-xs"
              style={{
                height: rowH,
                background: lit ? 'color-mix(in srgb, var(--c) 15%, var(--color-background))' : undefined,
              }}
            >
              <DrumPiece name={hits[pitch]} size={Math.min(46, rowH - 6)} />
              {hits[pitch]}
            </span>
          )
        const kind = isBlackKey(pitch) ? 'black' : [0, 5].includes(pitch % 12) ? 'gap' : ''
        return (
          <span
            key={pitch}
            data-lit={lit ? '' : undefined}
            data-ui={lit ? 'lit' : undefined}
            data-black={kind === 'black' ? '' : undefined}
            data-gap={kind === 'gap' ? '' : undefined}
            className="data-black:w-3/5 data-black:rounded-r-sm data-black:bg-primary data-black:text-primary-foreground data-black:pr-1.5 data-gap:border-0 data-gap:border-b data-gap:border-solid data-gap:border-input flex items-center justify-end pr-2 text-xs whitespace-nowrap text-muted-foreground group-data-drum:justify-start group-data-drum:gap-3 group-data-drum:py-0 group-data-drum:pr-1.5 group-data-drum:pl-3.5 group-data-drum:text-sm group-data-drum:font-medium group-data-drum:text-foreground data-lit:font-semibold data-lit:text-foreground max-md:group-data-drum:gap-1.5 max-md:group-data-drum:pl-1 max-md:group-data-drum:text-xs"
            style={{ height: rowH, background: lit ? 'var(--c)' : undefined }}
          >
            {pitch % 12 === 0 || allNames || lit ? noteName(pitch) : ''}
          </span>
        )
      })}
    </div>
  )
}
