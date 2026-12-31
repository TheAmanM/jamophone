import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  Headphones,
  Keyboard,
  Pause,
  Pencil,
  Play,
  Plus,
  Settings,
  SkipBack,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useApp } from '../../app-state'
import { MAX_BARS, MAX_BPM, MIN_BPM } from '../../model'
import { keysFor } from '../../shortcuts'
import { Illustration } from '../../components/Illustration'
import { Arrangement } from './Arrangement'
import { LayerView, firstView, type Desk } from './LayerView'
import { IconButton, Mark, Menu, Stepper, TipButton, vars } from '../../components/ui'
import { deckHeight } from './Deck'
import { useTransport } from '../../audio/transport'
import { useJam, useJamState } from '../../hooks/useJam'
import { useShortcuts } from '../../hooks/useKeys'
import { ViewState } from '../../hooks/useTimeline'
import { barBeat, calm } from './timeline'

/**
 * The arrangement stays mounted under an open layer, so it keeps its place and the
 * miniature notes are always there to grow from and shrink back to.
 */
export function Editor() {
  const app = useApp()
  const { project, patchProject, patchLayer, route, go, leaveTo, openDialog, toast, undo, redo } = app
  const { layers, bars, bpm } = project
  const [desk, setDeskState] = useState<Desk>({
    tool: 'draw',
    snap: 1,
    scope: 'layer',
    ghosts: true,
    octaves: {},
  })
  const setDesk = useCallback((d: Partial<Desk>) => setDeskState((x) => ({ ...x, ...d })), [])

  const current = layers.find((l) => l.id === route.layer)
  const transport = useTransport(project, toast, app.settings, current?.id, desk.scope)
  const jam = useJam(transport, current, desk.snap)
  const taking = useJamState(jam, (s) => s.phase !== 'idle')
  const [activeId, setActiveId] = useState(route.layer ?? layers[0]?.id)
  const [layerIds, setLayerIds] = useState(() => new Set(layers.map((l) => l.id)))
  if (layerIds.size !== layers.length || layers.some((l) => !layerIds.has(l.id))) {
    const added = layers.find((l) => !layerIds.has(l.id))
    setLayerIds(new Set(layers.map((l) => l.id)))
    if (added) setActiveId(added.id)
  }
  if (current && activeId !== current.id) setActiveId(current.id)
  const active = layers.find((l) => l.id === activeId) ?? layers[0]

  /* Keep the closing layer mounted until the animation finishes. */
  const [shownId, setShownId] = useState(route.layer)
  if (route.layer && current?.id !== shownId) setShownId(current?.id)
  const shown = layers.find((l) => l.id === shownId)
  useEffect(() => {
    if (!route.layer || current) return
    toast('That layer isn’t in this project any more.')
    leaveTo('editor')
  }, [route.layer, current, leaveTo, toast])

  const stage = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 1200, h: 700, measured: false })
  useLayoutEffect(() => {
    const el = stage.current!
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight, measured: true })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  /* Zoom and scroll for the arrangement and for each layer, kept for as long as the project is open. */
  const [arrangementView, setArrangementView] = useState(() => new ViewState())
  const [views, setViews] = useState(() => new Map<string, ViewState>())
  const layerView = shown && views.get(shown.id)
  if (shown && !layerView && size.measured) {
    const view = firstView(shown, size.h, arrangementView, deckHeight(app.settings.deck, size.h))
    setViews(new Map(views).set(shown.id, view))
  }

  /* ---- Growing a miniature into its editor, and back ---- */
  const arrangement = useRef<HTMLDivElement>(null),
    sheet = useRef<HTMLDivElement>(null)
  const moving = useRef<{ id: string; anims: Animation[] } | null>(null)
  const was = useRef(route.layer)
  const open = route.layer
  const opening = useRef(false)

  const dialogOrigin = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (route.dialog) {
      if (document.activeElement instanceof HTMLElement && sheet.current?.contains(document.activeElement))
        dialogOrigin.current = document.activeElement
      return
    }
    const origin = dialogOrigin.current
    dialogOrigin.current = null
    if (!origin) return
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body) origin.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [route.dialog])

  useLayoutEffect(() => {
    opening.current = !!open
    const before = was.current
    was.current = open
    if (before === open) return
    if (before && open) {
      /* Switching layers replaces the grid, so the new one takes over the arrow keys. */
      if (document.activeElement === document.body)
        sheet.current?.querySelector<HTMLElement>('[data-ui~="note-grid"]')?.focus({ preventScroll: true })
      return
    }
    const id = (open ?? before)!
    const settle = () => {
      const m = moving.current
      if (!opening.current) flushSync(() => setShownId(undefined))
      m?.anims.forEach((a) => a.cancel())
      moving.current = null
      if (opening.current)
        sheet.current?.querySelector<HTMLElement>('[data-ui~="note-grid"]')?.focus({ preventScroll: true })
      else if (document.activeElement === document.body) {
        arrangement.current
          ?.querySelector<HTMLElement>(`[data-layer="${id}"] [data-ui~="strip"]`)
          ?.focus({ preventScroll: true })
      }
    }
    /* Changed our mind halfway: turn the same movement around. */
    if (moving.current?.id === id) {
      moving.current.anims.forEach((a) => a.reverse())
      return
    }
    moving.current?.anims.forEach((a) => a.cancel())
    moving.current = null

    const row = arrangement.current?.querySelector<HTMLElement>(`[data-layer="${id}"]`)
    const strip = row?.querySelector('[data-ui~="strip"]'),
      view = sheet.current
    if (!row || !strip || !view || calm()) {
      queueMicrotask(settle)
      return
    }
    if (!open) row.scrollIntoView({ block: 'nearest' })

    const S = stage.current!.getBoundingClientRect(),
      R = strip.getBoundingClientRect(),
      side = row.querySelector('[data-ui~="plate"]')!.getBoundingClientRect().right
    const l = Math.max(side, R.left),
      r = Math.min(S.right, R.right),
      t = Math.max(S.top, R.top),
      b = Math.min(S.bottom, R.bottom)
    const timing: KeyframeAnimationOptions = {
      duration: 420,
      easing: 'cubic-bezier(.45,0,.15,1)',
      fill: 'both',
    }
    const anims = [
      view.animate(
        [
          { clipPath: `inset(${t - S.top}px ${S.right - r}px ${S.bottom - b}px ${l - S.left}px round 6px)` },
          { clipPath: 'inset(0px 0px 0px 0px round 0px)' },
        ],
        timing,
      ),
      arrangement.current!.animate(
        [
          { opacity: 1, visibility: 'visible' },
          { opacity: 0, visibility: 'visible', offset: 0.55 },
          { opacity: 0, visibility: 'visible' },
        ],
        { ...timing, easing: 'linear' },
      ),
    ]
    const minis = new Map([...strip.querySelectorAll<HTMLElement>('[data-n]')].map((n) => [n.dataset.n, n]))
    const pairs = [...view.querySelectorAll<HTMLElement>('[data-ui~="own"]')].map((n) => ({
      n,
      to: n.getBoundingClientRect(),
      from: minis.get(n.dataset.n)?.getBoundingClientRect(),
    }))
    for (const { n, to, from } of pairs)
      if (from)
        anims.push(
          n.animate(
            [
              {
                transformOrigin: '0 0',
                transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
              },
              { transformOrigin: '0 0', transform: 'none' },
            ],
            timing,
          ),
        )
    view
      .querySelectorAll('[data-ui~="lines"], [data-ui~="shadow"], [data-ui~="hover-row"]')
      .forEach((n) =>
        anims.push(
          n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, {}], { ...timing, easing: 'linear' }),
        ),
      )
    const art = row.querySelector('[data-ui~="hop"]'),
      badge = document.querySelector('[data-ui~="topbar"] [data-ui~="hop"]')
    if (open && art && badge) {
      const a = art.getBoundingClientRect(),
        z = badge.getBoundingClientRect()
      anims.push(
        badge.animate(
          [
            {
              transformOrigin: '0 0',
              transform: `translate(${a.left - z.left}px, ${a.top - z.top}px) scale(${a.width / z.width})`,
            },
            { transformOrigin: '0 0', transform: 'none' },
          ],
          timing,
        ),
      )
    }
    if (!open) anims.forEach((a) => a.reverse())
    const mine = { id, anims }
    moving.current = mine
    anims[0].onfinish = () => {
      if (moving.current === mine) settle()
    }
  }, [open])

  const openLayer = (id: string) => go(`editor/layer/${id}`)
  const back = () => leaveTo('editor')

  /* ---- Top bar ---- */
  const readout = useRef<HTMLSpanElement>(null)
  useLayoutEffect(
    () =>
      transport.subscribe((pos) => {
        const s = Math.floor(pos),
          text = `${Math.floor(s / 16) + 1}.${Math.floor((s % 16) / 4) + 1}.${(s % 4) + 1}`
        if (readout.current!.textContent !== text) {
          readout.current!.textContent = text
          readout.current!.ariaLabel = barBeat(s)
        }
      }),
    [transport],
  )

  const setTempo = (n: number) => patchProject(project.id, { bpm: n }),
    setBars = (n: number) => patchProject(project.id, { bars: n })
  const tempoField = useRef<HTMLInputElement>(null)
  const typeTempo = () => {
    const from = document.activeElement as HTMLElement | null,
      field = tempoField.current!
    field.focus()
    /* Enter and Escape leave the field without choosing where to go next. */
    field.addEventListener(
      'blur',
      (e) => {
        if (!e.relatedTarget) from?.focus({ preventScroll: true })
      },
      { once: true },
    )
  }

  const live = !route.dialog
  useShortcuts(live, (t) => ({
    play: t.matches('button:not(.strip), input[type=checkbox], input[type=radio]')
      ? undefined
      : transport.toggle,
    rewind: t.matches('input') ? undefined : () => transport.seek(0),
    undo,
    redo,
    help: () => openDialog('shortcuts'),
  }))
  useShortcuts(
    live && !!current,
    () => ({
      slower: bpm > MIN_BPM ? () => setTempo(bpm - 1) : undefined,
      faster: bpm < MAX_BPM ? () => setTempo(bpm + 1) : undefined,
      tempo: typeTempo,
      shorter: bars > 1 ? () => setBars(bars - 1) : undefined,
      longer: bars < MAX_BARS ? () => setBars(bars + 1) : undefined,
      sound: () => openDialog('sound', current!.id),
      settings: () => openDialog('settings'),
    }),
    current,
  )

  return (
    <div
      className="flex h-full flex-col select-none"
      onDragStart={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        /* A leftover text selection would otherwise be picked up and dragged like a picture. */
        if (!(e.target as HTMLElement).closest('input, select')) getSelection()?.removeAllRanges()
        /* Mouse clicks leave focus alone, so Space keeps meaning play. Keyboard focus is untouched. */
        if ((e.target as HTMLElement).closest('button')) {
          e.preventDefault()
          ;(document.activeElement as HTMLElement | null)?.blur()
        }
      }}
    >
      <header
        data-ui="topbar"
        className="relative z-2 flex h-16 flex-none items-center gap-4 border-0 border-b border-solid border-border bg-background/0 py-0 pr-4 pl-3 max-lg:grid max-lg:grid-cols-2 max-lg:h-auto max-lg:py-2"
      >
        {current ? (
          <div
            className="flex min-w-0 items-center gap-1.5 lg:flex-1"
            key="layer"
            style={vars({ '--c': current.color })}
          >
            <TipButton
              className="mr-2 flex h-10 items-center gap-2 rounded-lg py-0 pr-3.5 pl-2.5 font-medium inset-ring inset-ring-input hover:bg-accent max-md:mr-0.5"
              aria-label="Back to the arrangement"
              tip="Back to the arrangement"
              keys={taking ? undefined : keysFor('back', current)}
              onClick={back}
            >
              <ArrowLeft size={18} aria-hidden />
              Back
            </TipButton>
            <span data-ui="hop" className="block flex-none origin-bottom max-md:hidden">
              <Illustration className="block" id={current.instrument} size={46} />
            </span>
            <div className="ml-1.5 min-w-0 leading-tight">
              <h1 className="m-0 min-w-0 truncate text-xl font-semibold">{current.name}</h1>
              <small className="block truncate text-muted-foreground">{current.sound.preset}</small>
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-1.5 lg:flex-1" key="project">
            <button
              type="button"
              data-brand=""
              className="relative flex cursor-pointer items-center gap-2 rounded-lg border-0 bg-background/0 p-1.5 font-sans text-xl leading-none font-semibold text-foreground select-none hover:bg-accent disabled:cursor-default disabled:opacity-40"
              aria-label="All projects"
              data-tip="All projects"
              onClick={() => go('projects')}
            >
              <Mark size={32} />
            </button>
            <Menu
              label={`${project.name}, project options`}
              className="flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 py-2 font-sans text-lg leading-tight font-semibold hover:bg-accent aria-expanded:bg-accent"
              items={[
                { label: 'Rename', icon: Pencil, onSelect: () => openDialog('rename', project.id) },
                { label: 'Duplicate', icon: Copy, onSelect: () => app.duplicateProject(project.id) },
                'line',
                { label: 'New project', icon: Plus, onSelect: app.newProject },
                { label: 'All projects', icon: FolderOpen, onSelect: () => go('projects') },
                'line',
                {
                  label: 'Delete',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => openDialog('delete', project.id),
                },
              ]}
            >
              <span className="truncate">{project.name}</span>
              <ChevronDown className="flex-none text-muted-foreground" size={16} aria-hidden />
            </Menu>
          </div>
        )}
        <div
          className="flex min-w-max justify-self-center items-center gap-2.5 max-lg:order-3 max-lg:col-span-full max-lg:justify-center max-md:gap-1"
          role="group"
          aria-label="Transport"
        >
          <IconButton
            icon={SkipBack}
            label="Back to start"
            keys={keysFor('rewind', current)}
            onClick={() => transport.seek(0)}
          />
          <TipButton
            className="group grid h-11 w-16 place-items-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
            aria-label={transport.playing ? 'Pause' : 'Play'}
            tip={transport.playing ? 'Pause' : 'Play'}
            keys={keysFor('play', current)}
            onClick={transport.toggle}
          >
            {transport.playing ? (
              <Pause
                className="transition-transform duration-120 group-active:scale-86"
                size={22}
                fill="currentColor"
                strokeWidth={0}
                aria-hidden
              />
            ) : (
              <Play
                className="transition-transform duration-120 group-active:scale-86"
                size={22}
                fill="currentColor"
                strokeWidth={0}
                aria-hidden
              />
            )}
          </TipButton>
          <span
            data-ui="readout"
            className="relative w-16 text-center font-sans text-xl leading-none font-medium tabular-nums max-md:hidden"
            ref={readout}
            role="img"
            data-tip="Bar, beat, step"
          />
          <Stepper
            label="Tempo"
            unit="bpm"
            value={bpm}
            min={MIN_BPM}
            max={MAX_BPM}
            onChange={setTempo}
            ref={tempoField}
            keys={
              current && {
                lower: keysFor('slower', current),
                raise: keysFor('faster', current),
                edit: keysFor('tempo', current),
              }
            }
          />
          <Stepper
            label="Loop"
            unit={bars === 1 ? 'bar' : 'bars'}
            value={bars}
            min={1}
            max={MAX_BARS}
            onChange={setBars}
            keys={current && { lower: keysFor('shorter', current), raise: keysFor('longer', current) }}
          />
        </div>
        <div className="flex lg:flex-1 justify-self-end items-center justify-end gap-2 max-md:gap-0.5">
          {current && (
            <>
              <IconButton
                icon={current.mute ? VolumeX : Volume2}
                label={`Mute ${current.name}`}
                keys={keysFor('mute', current)}
                pressed={current.mute}
                onClick={() => patchLayer(current.id, { mute: !current.mute })}
              />
              <IconButton
                icon={Headphones}
                label={`Solo ${current.name}`}
                keys={keysFor('solo', current)}
                pressed={current.solo}
                onClick={() => patchLayer(current.id, { solo: !current.solo })}
              />
            </>
          )}
          <span className="max-md:hidden">
            <IconButton
              icon={Keyboard}
              label="Shortcuts"
              keys={keysFor('help', current)}
              onClick={() => openDialog('shortcuts')}
            />
          </span>
          <IconButton
            icon={Settings}
            label="Settings"
            keys={current && keysFor('settings', current)}
            onClick={() => openDialog('settings')}
          />
          {current ? (
            <TipButton
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-background px-4 py-0 font-medium whitespace-nowrap inset-ring inset-ring-input hover:enabled:bg-accent"
              tip="Instrument sound"
              keys={keysFor('sound', current)}
              onClick={() => openDialog('sound', current.id)}
            >
              <SlidersHorizontal size={16} aria-hidden />
              <span className="max-md:hidden">Sound</span>
            </TipButton>
          ) : (
            <button
              type="button"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground select-none hover:enabled:bg-primary/90 disabled:cursor-default disabled:opacity-40"
              onClick={() => openDialog('export', project.id)}
            >
              <Download size={17} aria-hidden />
              <span className="max-md:hidden">Export</span>
            </button>
          )}
        </div>
      </header>

      <main className="relative min-h-0 flex-1 overflow-hidden" ref={stage}>
        {/* Without the reveal animation the opaque layer covers the inert arrangement.
            Transitioning inherited visibility here can blur the returning strip in WebKit. */}
        <div
          data-under={current && !calm() ? '' : undefined}
          data-ui="view"
          className="absolute top-0 right-0 bottom-0 left-0 flex flex-col bg-background data-under:invisible"
          ref={arrangement}
          inert={!!current}
          aria-hidden={!!current}
          style={{ zIndex: 0 }}
        >
          <Arrangement
            width={size.w}
            height={size.h - 48}
            view={arrangementView}
            onZoom={setArrangementView}
            transport={transport}
            live={live && !current}
            activeId={active?.id}
            setActiveId={setActiveId}
            openLayer={openLayer}
            moving={moving}
          />
        </div>
        {shown && layerView && (
          <div
            data-ui="view layer-view"
            className="absolute top-0 right-0 bottom-0 left-0 z-1 flex flex-col bg-background"
            ref={sheet}
            key={shown.id}
            inert={!current}
            style={vars({ '--c': shown.color })}
          >
            <LayerView
              layer={shown}
              width={size.w}
              height={size.h}
              view={layerView}
              onZoom={(view) => setViews(new Map(views).set(shown.id, view))}
              transport={transport}
              jam={jam}
              live={live && !!current}
              desk={desk}
              setDesk={setDesk}
              onBack={back}
              onSwitch={(id) => go(`editor/layer/${id}`, true)}
              moving={moving}
            />
          </div>
        )}
      </main>
    </div>
  )
}
