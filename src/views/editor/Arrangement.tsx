import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Ellipsis,
  Eraser,
  GripVertical,
  Headphones,
  PencilLine,
  Plus,
  Redo2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useApp } from '../../app-state'
import { COLORS, STEPS_PER_BAR, stepOf, type InstrumentId, type Layer } from '../../model'
import { removeCells, toRuns } from '../../notes'
import { keysFor, readable } from '../../shortcuts'
import { Illustration } from '../../components/Illustration'
import { IconButton, Menu, Pattern, Range, TipButton, vars } from '../../components/ui'
import { ZoomControl } from '../../components/ZoomControl'
import { useKeys, useShortcuts } from '../../hooks/useKeys'
import { EDGE, useTimeline, type ViewState } from '../../hooks/useTimeline'
import { Playhead, RULER, Ruler, calm, hop, pulse, type Transport } from './timeline'

/** The add section fills what is left under the layers, but never gets smaller than this. */
const ADD_MIN = 164

/** A little band huddled together: [instrument, color, size, tilt]. Drums sit up front in the middle. */
const BAND: [InstrumentId, string, number, number][] = [
  ['maracas', COLORS[5].hex, 0.62, -8],
  ['guitar', COLORS[1].hex, 1, -14],
  ['drums', COLORS[4].hex, 1.12, 0],
  ['trumpet', COLORS[3].hex, 0.8, -6],
  ['bongos', COLORS[2].hex, 0.62, 4],
]
const Band = ({ size }: { size: number }) => (
  <span data-ui="band-art" className="flex items-end justify-center in-data-blank:mb-5" aria-hidden="true">
    {BAND.map(([id, color, scale, tilt]) => (
      <span
        className="my-0 -mr-1.5 -ml-1.5 origin-bottom nth-2:-mr-5 nth-3:z-1"
        key={id}
        style={{ rotate: `${tilt}deg` }}
      >
        <Illustration className="block" id={id} color={color} size={Math.round(size * scale)} />
      </span>
    ))}
  </span>
)

function AddInstrument({ width, empty, roomy }: { width: number; empty: boolean; roomy: boolean }) {
  const { openDialog } = useApp()
  return (
    <div
      data-ui="add-section"
      data-blank={empty ? '' : undefined}
      data-roomy={!empty && roomy ? '' : undefined}
      className="group sticky left-0 grid shrink-0 grow basis-auto content-center justify-items-center gap-3 p-2 text-center data-blank:gap-2 data-roomy:gap-6"
      style={{ width, minHeight: ADD_MIN }}
    >
      <Band size={empty ? 120 : roomy ? 132 : 82} />
      {empty && (
        <>
          <h2 className="m-0 min-w-0 font-semibold group-data-blank:text-3xl">
            Choose your first instrument
          </h2>
          <p className="m-0 min-w-0 group-data-blank:mb-3 group-data-blank:text-muted-foreground">
            Then open its layer to draw notes on the grid.
          </p>
        </>
      )}
      <TipButton
        className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-0 text-sm font-medium whitespace-nowrap text-primary-foreground hover:enabled:bg-primary/90"
        tip="Choose an instrument"
        keys={keysFor('addInstrument')}
        onClick={() => openDialog('add-instrument')}
      >
        <Plus size={18} aria-hidden />
        Add instrument
      </TipButton>
    </div>
  )
}

export function Arrangement({
  width,
  height,
  view,
  onZoom,
  transport,
  live,
  activeId,
  setActiveId,
  openLayer,
  moving,
}: {
  width: number
  height: number
  view: ViewState
  onZoom: (view: ViewState) => void
  transport: Transport
  live: boolean
  activeId?: string
  setActiveId: (id: string) => void
  openLayer: (id: string) => void
  moving: RefObject<unknown>
}) {
  const {
    project,
    setLayers,
    patchLayer,
    checkpoint,
    undo,
    redo,
    canUndo,
    canRedo,
    settings,
    openDialog,
    toast,
  } = useApp()
  const { layers, bars } = project
  const steps = bars * STEPS_PER_BAR
  const side = width < 860 ? 148 : 304
  const rowH = Math.max(
    66,
    Math.min(112, Math.floor((height - RULER - ADD_MIN) / Math.max(1, layers.length)) - 1),
  )
  const roomy = height - RULER - layers.length * (rowH + 1) > 280
  const { zoom, zoomKeys, onWheel, scroller, gridW, stepW, setZoom, onScroll } = useTimeline({
    view,
    onZoom,
    width,
    side,
    steps,
    rowH: rowH + 1,
    transport,
    follow: settings.follow,
    live,
  })
  const anySolo = layers.some((l) => l.solo)
  const [said, setSaid] = useState('')

  /* A layer that was just added is brought into view. */
  const count = useRef(layers.length)
  useEffect(() => {
    if (layers.length === count.current + 1)
      scroller.current!.querySelector(`[data-layer="${activeId}"]`)?.scrollIntoView({ block: 'nearest' })
    count.current = layers.length
  }, [layers.length, activeId, scroller])

  useEffect(() => {
    if (!live || !transport.playing || calm()) return
    return transport.subscribe((_, struck) => {
      if (struck === null || moving.current) return
      const rows = new Set<Element>()
      scroller
        .current!.querySelectorAll(`[data-ui~="row"]:not([data-ui~="silent"]) [data-s="${struck}"]`)
        .forEach((n) => {
          pulse(n)
          rows.add(n.closest('[data-ui~="row"]')!)
        })
      if (settings.hop) rows.forEach((r) => hop(r.querySelector('[data-ui~="hop"]')))
    })
  }, [live, transport, settings.hop, moving, scroller])

  /* ---- Reordering ---- */
  const moveTo = (id: string, to: number) => {
    const from = layers.findIndex((l) => l.id === id)
    if (from < 0 || to < 0 || to >= layers.length || to === from) return
    checkpoint()
    setLayers((ls) => {
      const next = ls.filter((l) => l.id !== id)
      next.splice(to, 0, ls[from])
      return next
    })
    setSaid(`${layers[from].name} is now layer ${to + 1} of ${layers.length}`)
  }
  const [drag, setDrag] = useState<{ id: string; from: number; dy: number; to: number } | null>(null)
  const press = useRef<{ id: string; from: number; y: number; scroll: number; on: boolean } | null>(null)
  const dragged = useRef(false)
  const dragDown = (e: React.PointerEvent, id: string, from: number) => {
    const t = e.target as HTMLElement
    /* The grip only ever moves a layer, so a click on it never opens one. */
    dragged.current = !!t.closest('[data-ui~="grip"]')
    /* Mouse can grab anywhere on the name plate. Touch uses the grip, so swiping still scrolls. */
    if (
      e.button ||
      (!t.closest('[data-ui~="grip"]') && (e.pointerType !== 'mouse' || t.closest('button, input')))
    )
      return
    e.currentTarget.setPointerCapture(e.pointerId)
    press.current = { id, from, y: e.clientY, scroll: scroller.current!.scrollTop, on: false }
  }
  const dragMove = (e: React.PointerEvent) => {
    const p = press.current
    if (!p) return
    const el = scroller.current!,
      box = el.getBoundingClientRect()
    if (!p.on && Math.abs(e.clientY - p.y) < 5) return
    p.on = dragged.current = true
    if (e.clientY < box.top + RULER + 24) el.scrollBy(0, -8)
    else if (e.clientY > box.bottom - 24) el.scrollBy(0, 8)
    const dy = e.clientY - p.y + el.scrollTop - p.scroll
    setDrag({
      id: p.id,
      from: p.from,
      dy,
      to: Math.max(0, Math.min(layers.length - 1, p.from + Math.round(dy / (rowH + 1)))),
    })
  }
  const dragUp = (cancelled = false) => {
    if (drag) {
      const row = scroller.current!.querySelector<HTMLElement>(`[data-layer="${drag.id}"]`)
      const to = cancelled ? drag.from : drag.to
      const left = drag.dy - (to - drag.from) * (rowH + 1)
      moveTo(drag.id, to)
      if (!calm())
        row?.animate(
          [
            { translate: `0 ${left}px`, zIndex: 12 },
            { translate: '0 0', zIndex: 12 },
          ],
          { duration: 160, easing: 'ease-out' },
        )
    }
    press.current = null
    setDrag(null)
  }
  const shift = (i: number, id: string) => {
    if (!drag) return 0
    if (id === drag.id) return drag.dy
    if (i > drag.from && i <= drag.to) return -(rowH + 1)
    if (i < drag.from && i >= drag.to) return rowH + 1
    return 0
  }

  /* ---- Keyboard ---- */
  const at = layers.findIndex((l) => l.id === activeId),
    active = layers[at]
  const choose = (i: number) => {
    const l = layers[i]
    if (!l) return
    setActiveId(l.id)
    scroller.current!.querySelector<HTMLElement>(`[data-layer="${l.id}"] [data-ui~="strip"]`)?.focus()
  }
  useKeys(live, (is) => (is('selectAll') ? () => {} : is('back') && drag ? () => dragUp(true) : undefined))
  useShortcuts(live, (t) => {
    const slider = t.matches('input, [role=slider]')
    return {
      previousRow: slider ? undefined : () => choose(at - 1),
      nextRow: slider ? undefined : () => choose(at + 1),
      addInstrument: () => openDialog('add-instrument'),
      ...(active && {
        moveUp: () => moveTo(active.id, at - 1),
        moveDown: () => moveTo(active.id, at + 1),
        openLayer: t.matches('button, input') ? undefined : () => openLayer(active.id),
        mute: () => patchLayer(active.id, { mute: !active.mute }),
        solo: () => patchLayer(active.id, { solo: !active.solo }),
      }),
      ...zoomKeys,
    }
  })

  return (
    <>
      <div
        data-ui="scroller"
        className="group min-h-0 flex-1 scrollbar-thin overflow-auto overscroll-none"
        ref={scroller}
        onScroll={onScroll}
        style={vars({
          '--side': `${side}px`,
          '--tracks': side < 200 ? '1.25rem 1fr' : '1.25rem auto minmax(0,1fr) auto',
          scrollPadding: '2.75rem 1.5rem 1.5rem var(--side)',
        })}
        data-narrow={side < 200 || undefined}
        onWheel={onWheel}
      >
        <div className="relative flex min-h-full flex-col" style={{ width: side + gridW + EDGE - 1 }}>
          <div className="sticky top-0 z-20 flex h-11 flex-none border-0 border-b border-solid border-input bg-background">
            <div
              style={{ width: side }}
              className="sticky left-0 z-3 flex flex-none items-center gap-3 bg-background py-0 pr-2 pl-5 text-muted-foreground"
            >
              <span className="mr-auto group-data-narrow:hidden">Layers</span>
              <IconButton
                icon={Undo2}
                label="Undo"
                keys={keysFor('undo')}
                disabled={!canUndo}
                onClick={undo}
              />
              <IconButton
                icon={Redo2}
                label="Redo"
                keys={keysFor('redo')}
                disabled={!canRedo}
                onClick={redo}
              />
            </div>
            <Ruler transport={transport} bars={bars} gridW={gridW} stepW={stepW} />
          </div>
          <div data-sorting={drag ? '' : undefined} className="relative flex-none">
            {layers.map((l, i) => (
              <Row
                key={l.id}
                layer={l}
                index={i}
                count={layers.length}
                bars={bars}
                gridW={gridW}
                rowH={rowH}
                active={l.id === activeId}
                silent={l.mute || (anySolo && !l.solo)}
                dragging={drag?.id === l.id}
                shift={shift(i, l.id)}
                onActivate={() => setActiveId(l.id)}
                onOpen={() => openLayer(l.id)}
                onMove={(to) => moveTo(l.id, to)}
                onRemove={() => {
                  checkpoint()
                  setLayers((ls) => ls.filter((x) => x.id !== l.id))
                  toast(`Removed ${l.name}. Press ${readable(keysFor('undo'))} to bring it back.`)
                }}
                wasDragged={() => dragged.current}
                drag={{
                  onPointerDown: (e) => dragDown(e, l.id, i),
                  onPointerMove: dragMove,
                  onPointerUp: () => dragUp(),
                  onPointerCancel: () => dragUp(true),
                }}
              />
            ))}
            {layers.length > 0 && <Playhead transport={transport} stepW={stepW} />}
          </div>
          <AddInstrument width={width} empty={!layers.length} roomy={roomy} />
        </div>
      </div>
      <footer
        data-footer=""
        className="flex h-12 flex-none items-center justify-between gap-4 border-0 border-t border-solid border-border py-0 pr-3 pl-5 text-muted-foreground max-md:justify-end"
      >
        <p className="m-0 min-w-0 truncate max-md:hidden">
          {layers.length ? 'Click a layer to draw its notes. Drag its name to reorder.' : ''}
        </p>
        <div data-zoom="" className="flex items-center justify-end gap-1">
          <ZoomControl zoom={zoom} setZoom={setZoom} />
        </div>
      </footer>
      <span className="sr-only" role="status">
        {said}
      </span>
    </>
  )
}

function Row({
  layer,
  index,
  count,
  bars,
  gridW,
  rowH,
  active,
  silent,
  dragging,
  shift,
  drag,
  wasDragged,
  onActivate,
  onOpen,
  onMove,
  onRemove,
}: {
  layer: Layer
  index: number
  count: number
  bars: number
  gridW: number
  rowH: number
  active: boolean
  silent: boolean
  dragging: boolean
  shift: number
  drag: Pick<
    React.DOMAttributes<HTMLDivElement>,
    'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'
  >
  /** True for a click that ends a drag or lands on the grip. */
  wasDragged: () => boolean
  onActivate: () => void
  onOpen: () => void
  onMove: (to: number) => void
  onRemove: () => void
}) {
  const { patchLayer, checkpoint, openDialog } = useApp()
  const patch = (x: Partial<Layer>) => patchLayer(layer.id, x)
  const steps = bars * STEPS_PER_BAR
  const n = useMemo(() => toRuns(layer, steps).length, [layer, steps])
  const clearNotes = () => {
    checkpoint()
    patch(removeCells(layer, new Set([...layer.cells].filter((c) => stepOf(c) < steps))))
  }
  const lines = useMemo(() => {
    let bar = '',
      beat = ''
    for (let s = 0; s <= steps; s += 4) {
      const seg = `M${Math.round((s * gridW) / steps) + 0.5} 0V${rowH}`
      if (s % 16) beat += seg
      else bar += seg
    }
    return (
      <svg
        data-ui="lines"
        className="pointer-events-none absolute top-0 right-0 bottom-0 left-0 block"
        width={gridW + 1}
        height={rowH}
        aria-hidden="true"
      >
        <path className="fill-none stroke-border stroke-1 in-data-strip:stroke-border/50" d={beat} />
        <path className="fill-none stroke-input stroke-1 in-data-strip:stroke-border" d={bar} />
      </svg>
    )
  }, [steps, gridW, rowH])

  return (
    <section
      data-dragging={dragging ? '' : undefined}
      data-silent={silent ? '' : undefined}
      data-active={active ? '' : undefined}
      data-ui={`row${active ? ' active' : ''}${silent ? ' silent' : ''}${dragging ? ' dragging' : ''}`}
      className="group relative box-content! motion-safe:in-data-sorting:not-data-dragging:transition-transform flex border-0 border-b border-solid border-input bg-background in-data-sorting:cursor-grabbing data-dragging:z-12 data-dragging:shadow-lg"
      data-layer={layer.id}
      aria-label={layer.name}
      style={vars({ height: rowH, '--c': layer.color, translate: shift ? `0 ${shift}px` : undefined! })}
      onPointerDown={onActivate}
      onFocus={onActivate}
    >
      <div
        data-ui="plate"
        style={{
          width: 'var(--side)',
          gridTemplateColumns: 'var(--tracks)',
          boxShadow: active ? 'inset 4px 0 var(--c)' : undefined,
        }}
        className="sticky left-0 z-8 grid h-full flex-none cursor-pointer content-center items-center gap-x-2 gap-y-0.5 border-0 border-r border-solid border-input bg-background py-0 pr-2.5 pl-1.5 select-none group-data-narrow:gap-x-1 group-data-narrow:pr-1.5 in-data-sorting:cursor-grabbing"
        {...drag}
        onClick={(e) => {
          if (!wasDragged() && !(e.target as HTMLElement).closest('button, input, [data-ui~="vol"]')) onOpen()
        }}
      >
        <button
          type="button"
          data-ui="grip"
          className="row-start-1 row-end-3 grid h-12 w-6 cursor-grab touch-none place-items-center rounded-md border-0 bg-background/0 p-0 text-muted-foreground/60 select-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground disabled:cursor-default disabled:opacity-40 in-data-sorting:cursor-grabbing"
          aria-label={`Move ${layer.name}, layer ${index + 1} of ${count}. Use the up and down arrow keys.`}
          onKeyDown={(e) => {
            if (!e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
              e.preventDefault()
              e.stopPropagation()
              onMove(index + (e.key === 'ArrowUp' ? -1 : 1))
            }
          }}
        >
          <GripVertical size={16} aria-hidden />
        </button>
        <span
          data-ui="hop"
          className="row-start-1 row-end-3 block flex-none origin-bottom group-data-narrow:row-start-1 group-data-narrow:row-end-auto group-data-narrow:justify-self-center group-data-silent:opacity-25 group-data-silent:saturate-60"
        >
          <Illustration
            className="block group-data-narrow:size-10"
            id={layer.instrument}
            size={rowH > 84 ? 60 : 46}
          />
        </span>
        <div className="group-data-narrow:hidden min-w-0 leading-tight">
          <strong className="block truncate text-sm font-medium">{layer.name}</strong>
          <small className="block truncate text-muted-foreground">{layer.sound.preset}</small>
        </div>
        <div
          data-row-tools=""
          className="-mr-1 flex group-data-narrow:absolute group-data-narrow:top-1 group-data-narrow:right-1.5"
        >
          <IconButton
            icon={PencilLine}
            label="Edit notes"
            keys={active ? keysFor('openLayer') : undefined}
            size={16}
            onClick={onOpen}
          />
          <Menu
            label={`${layer.name} options`}
            items={[
              { label: 'Edit notes', icon: PencilLine, onSelect: onOpen },
              {
                label: 'Sound settings',
                icon: SlidersHorizontal,
                onSelect: () => openDialog('sound', layer.id),
              },
              { label: 'Move up', icon: ArrowUp, disabled: index === 0, onSelect: () => onMove(index - 1) },
              {
                label: 'Move down',
                icon: ArrowDown,
                disabled: index === count - 1,
                onSelect: () => onMove(index + 1),
              },
              { label: 'Clear notes', icon: Eraser, disabled: !n, onSelect: clearNotes },
              'line',
              { label: 'Remove layer', icon: Trash2, danger: true, onSelect: onRemove },
            ]}
          >
            <Ellipsis size={16} aria-hidden />
          </Menu>
        </div>
        <div
          data-mix=""
          className="col-start-3 col-end-5 -ml-1.5 flex items-center gap-1 group-data-narrow:col-start-2 group-data-narrow:col-end-auto group-data-narrow:m-0 group-data-narrow:justify-center group-data-narrow:gap-0"
        >
          <TipButton
            className="grid size-7 flex-none place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={layer.mute}
            aria-label={`Mute ${layer.name}`}
            tip="Mute"
            keys={active ? keysFor('mute') : undefined}
            onClick={() => patch({ mute: !layer.mute })}
          >
            {layer.mute ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
          </TipButton>
          <TipButton
            className="grid size-7 flex-none place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={layer.solo}
            aria-label={`Solo ${layer.name}`}
            tip="Solo"
            keys={active ? keysFor('solo') : undefined}
            onClick={() => patch({ solo: !layer.solo })}
          >
            <Headphones size={15} aria-hidden />
          </TipButton>
          <div
            data-ui="vol"
            data-vol=""
            className="relative min-w-0 flex-1 px-1.5 py-0"
            data-tip={`Volume ${layer.volume}%`}
          >
            <Range
              label={`${layer.name} volume`}
              value={layer.volume}
              onChange={(volume) => patch({ volume })}
              text={`${layer.volume}%`}
            />
          </div>
          <button
            type="button"
            className="relative grid size-7 flex-none cursor-pointer place-items-center rounded-md border-0 bg-background/0 p-0 text-muted-foreground select-none hover:bg-accent hover:text-accent-foreground disabled:cursor-default disabled:opacity-40 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-label={`${layer.name} sound settings`}
            data-tip="Sound settings"
            onClick={() => openDialog('sound', layer.id)}
          >
            <SlidersHorizontal size={15} aria-hidden />
          </button>
        </div>
      </div>
      {/* Click, tap or Enter opens the layer. Space stays play. */}
      <button
        type="button"
        data-ui="strip"
        data-strip=""
        className="hover:bg-muted/50 relative h-full flex-none cursor-pointer border-0 bg-background/0 p-0 text-left text-foreground select-none focus-visible:z-3 focus-visible:-outline-offset-3 disabled:cursor-default disabled:opacity-40"
        style={{ width: gridW + 1 }}
        aria-label={`Edit ${layer.name}, ${n} ${n === 1 ? 'note' : 'notes'} in this loop`}
        onClick={onOpen}
        onKeyUp={(e) => {
          if (e.key === ' ') e.preventDefault()
        }}
      >
        {lines}
        {n ? (
          <span className="absolute top-2.5 right-auto bottom-2.5 left-0" style={{ width: gridW }}>
            <Pattern layers={[layer]} bars={bars} maxRow={10} />
          </span>
        ) : (
          <em className="absolute top-1/2 left-5 -translate-y-1/2 rounded-md bg-background px-2 py-0.5 text-muted-foreground not-italic">
            No notes yet. Open this layer to draw some.
          </em>
        )}
      </button>
    </section>
  )
}
