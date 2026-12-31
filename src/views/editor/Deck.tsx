import { useEffect, useEffectEvent, useLayoutEffect, useState, useRef } from 'react'
import { ArrowUpToLine, ChevronDown, ChevronUp, Keyboard, Minus, Plus, X } from 'lucide-react'
import { codesOf, keysFor, letter, PADS, PIANO } from '../../shortcuts'
import { instrumentOf, isBlackKey, isDrum, noteName, pitchRange, rowLabel, type Layer } from '../../model'
import { DrumPiece } from '../../components/Illustration'
import { clamp } from '../../note-edits'
import { useJamState, type Jam, type Stroke } from '../../hooks/useJam'
import { elsewhere, useShortcuts } from '../../hooks/useKeys'
import { hop, type Transport } from './timeline'
import { IconButton, Keycap, TipButton } from '../../components/ui'

const LAST = PIANO.length - 1
const [LOWEST_C, HIGHEST_C] = [24, 84]

/** The octave that puts the typing keys closest to the middle of this layer's notes. */
export const homeOctave = (mid: number) => clamp(Math.round((mid - LAST / 2) / 12) * 12, LOWEST_C, HIGHEST_C)
export const zoneMiddle = (base: number) => base + LAST / 2

const BAR = 48
const body = (height: number) => (height < 420 ? 84 : 136)
export const deckHeight = (open: boolean, height: number) => BAR + (open ? body(height) : 0)

/* ---------- The deck ---------- */

export function Deck({
  layer,
  open,
  onToggle,
  live,
  width,
  height,
  base,
  setBase,
  jam,
}: {
  layer: Layer
  open: boolean
  onToggle: (open: boolean) => void
  live: boolean
  width: number
  height: number
  base: number
  setBase: (base: number) => void
  jam: Jam
}) {
  const drum = isDrum(layer),
    phase = useJamState(jam, (s) => s.phase),
    beat = useJamState(jam, (s) => s.beat)
  const on = phase !== 'idle',
    toggle = `${open ? 'Hide' : 'Show'} ${drum ? 'pads' : 'keyboard'}`
  const shift = (by: number) => setBase(clamp(base + by * 12, LOWEST_C, HIGHEST_C))
  const record = () => {
    if (!on && !open) onToggle(true)
    jam.record()
  }

  const down = useRef(new Map<string, number>())
  const currentInstrument = useEffectEvent(() => ({ layer, base, jam }))
  useEffect(() => {
    if (!live) return
    const press = (e: KeyboardEvent) => {
      const { layer, base, jam } = currentInstrument()
      if (elsewhere(e) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const at = codesOf(layer).indexOf(e.code)
      if (at < 0) return
      e.preventDefault()
      if (e.repeat || down.current.has(e.code)) return
      const pitch = isDrum(layer) ? at : base + at
      down.current.set(e.code, pitch)
      jam.press(pitch)
    }
    const release = (e: KeyboardEvent) => {
      const pitch = down.current.get(e.code)
      if (pitch === undefined) return
      down.current.delete(e.code)
      currentInstrument().jam.release(pitch)
    }
    const all = () => {
      down.current.forEach((pitch) => currentInstrument().jam.release(pitch))
      down.current.clear()
    }
    addEventListener('keydown', press)
    addEventListener('keyup', release)
    addEventListener('blur', all)
    return () => {
      removeEventListener('keydown', press)
      removeEventListener('keyup', release)
      removeEventListener('blur', all)
      all()
    }
  }, [live, layer.id])

  useShortcuts(
    live,
    () => ({
      record,
      capture: jam.capture,
      deck: () => onToggle(!open),
      ...(!drum && { octaveDown: () => shift(-1), octaveUp: () => shift(1) }),
    }),
    layer,
  )

  /* The instrument in the top bar hops along with every strike. */
  useEffect(() => {
    let before = jam.state().held
    return jam.subscribe(() => {
      const { held } = jam.state()
      if (held !== before && [...held].some((p) => !before.has(p)))
        hop(document.querySelector('[data-ui~="topbar"] [data-ui~="hop"]'))
      before = held
    })
  }, [jam])

  return (
    <section
      data-ui="deck"
      data-open={open ? '' : undefined}
      className="group relative z-21 flex-none border-0 border-t border-solid border-input bg-background"
      aria-label="Play and record"
    >
      <div
        className="-mt-px flex items-center gap-3.5 px-3 py-0 text-muted-foreground max-md:gap-2 max-md:px-2 max-md:py-0"
        style={{ height: BAR }}
      >
        <TipButton
          data-primary={on ? '' : undefined}
          className="group inline-flex h-9 flex-none items-center justify-center gap-2 rounded-lg bg-background py-0 pr-3.5 pl-3 font-medium whitespace-nowrap inset-ring inset-ring-input hover:enabled:bg-accent data-primary:bg-primary data-primary:text-primary-foreground data-primary:inset-ring-0 data-primary:hover:enabled:bg-primary/90 max-md:gap-1.5 max-md:px-2.5"
          aria-label={on ? 'Stop recording' : 'Record'}
          tip={on ? 'Stop recording and keep notes' : 'Record into the loop'}
          keys={keysFor('record', layer)}
          onClick={record}
        >
          <i
            className="not-empty:bg-background/0! not-empty:scale-100! not-italic grid size-3.5 place-items-center rounded-md bg-destructive font-sans text-base leading-none font-semibold group-hover:scale-115 group-data-primary:scale-85 group-data-primary:rounded-xs group-data-primary:bg-background"
            aria-hidden="true"
            key={phase === 'count' ? beat : phase}
          >
            {phase === 'count' && beat}
          </i>
          <span>{on ? 'Stop' : 'Record'}</span>
        </TipButton>
        {on && (
          <TipButton
            className="group inline-flex h-9 flex-none items-center justify-center gap-2 rounded-lg bg-destructive py-0 pr-3.5 pl-3 font-medium whitespace-nowrap text-destructive-foreground hover:enabled:bg-destructive/90 max-md:gap-1.5 max-md:px-2.5"
            aria-label="Cancel recording"
            tip="Cancel recording and discard notes"
            keys={keysFor('back', layer)}
            onClick={jam.cancelRecording}
          >
            <X size={16} aria-hidden />
            <span className="max-sm:hidden">Cancel</span>
          </TipButton>
        )}
        <Status layer={layer} jam={jam} />
        <div className="ml-auto flex items-center gap-3.5 max-md:gap-0.5">
          {open && !drum && (
            <div data-octave="" className="flex items-center" role="group" aria-label="Octave">
              <IconButton
                icon={Minus}
                size={15}
                label="Octave down"
                keys={keysFor('octaveDown', layer)}
                disabled={base <= LOWEST_C}
                onClick={() => shift(-1)}
              />
              <span
                className="min-w-20 text-center font-medium text-foreground max-md:hidden"
                aria-live="polite"
              >
                {noteName(base)} to {noteName(base + LAST)}
              </span>
              <IconButton
                icon={Plus}
                size={15}
                label="Octave up"
                keys={keysFor('octaveUp', layer)}
                disabled={base >= HIGHEST_C}
                onClick={() => shift(1)}
              />
            </div>
          )}
          <TipButton
            className="flex h-9 items-center gap-2 rounded-lg px-2.5 py-0 font-medium whitespace-nowrap hover:bg-accent hover:text-accent-foreground"
            aria-expanded={open}
            aria-label={toggle}
            tip={toggle}
            keys={keysFor('deck', layer)}
            onClick={() => onToggle(!open)}
          >
            {!open && <Keyboard size={18} aria-hidden />}
            <span className="max-md:hidden">{open ? 'Hide' : 'Play with your keyboard'}</span>
            {open ? <ChevronDown size={16} aria-hidden /> : <ChevronUp size={16} aria-hidden />}
          </TipButton>
        </div>
      </div>
      {open && <Playing layer={layer} base={base} width={width} height={body(height)} jam={jam} />}
    </section>
  )
}

/** One slot that says the most useful thing: what was just played, or how the recording is going. */
function Status({ layer, jam }: { layer: Layer; jam: Jam }) {
  const phase = useJamState(jam, (s) => s.phase),
    idea = useJamState(jam, (s) => s.idea),
    notes = useJamState(jam, (s) => s.take.length)
  if (phase === 'count')
    return (
      <p className="m-0 min-w-0 truncate tabular-nums" role="status">
        Get ready…
      </p>
    )
  if (phase === 'recording')
    return (
      <p className="m-0 min-w-0 truncate tabular-nums" role="status">
        {notes ? `${notes} ${notes === 1 ? 'note' : 'notes'} so far` : 'Recording, play something'}
      </p>
    )
  if (idea.length)
    return (
      <div className="flex h-9 items-center rounded-lg bg-muted">
        <Ribbon idea={idea} drum={isDrum(layer)} />
        <TipButton
          className="flex h-full items-center gap-2 rounded-lg bg-primary py-0 pr-3.5 pl-3 font-medium text-primary-foreground hover:bg-primary/90"
          tip="Add what you just played to the loop"
          keys={keysFor('capture', layer)}
          aria-label="Capture what you just played"
          onClick={jam.capture}
        >
          <ArrowUpToLine size={16} aria-hidden />
          <span>Capture</span>
        </TipButton>
      </div>
    )
  return null
}

/** The last few seconds of playing, squeezed into a small picture that grows while a note is held. */
function Ribbon({ idea, drum }: { idea: readonly Stroke[]; drum: boolean }) {
  const [now, setNow] = useState(() => performance.now() / 1000)
  const holding = !drum && idea.some((s) => s.end === null)
  useEffect(() => {
    if (!holding) return
    let frame = requestAnimationFrame(function grow(time) {
      setNow(time / 1000)
      frame = requestAnimationFrame(grow)
    })
    return () => cancelAnimationFrame(frame)
  }, [holding])
  const from = idea[0].start
  const span = Math.max(
    2,
    ...idea.map((s) => (drum ? s.start + 0.15 : (s.end ?? Math.max(now, s.start))) - from),
  )
  const pitches = idea.map((s) => s.pitch),
    top = Math.max(...pitches),
    range = Math.max(6, top - Math.min(...pitches))
  const pad = (range - (top - Math.min(...pitches))) / 2
  return (
    <div data-ui="ribbon" className="h-full w-44 px-2.5 py-1.5 max-md:w-14" aria-hidden="true">
      <div className="relative h-full">
        {idea.map((s) => (
          <i
            className="absolute h-1 min-w-1 rounded-xs"
            key={s.id}
            style={{
              background: 'var(--c)',
              left: `${((s.start - from) / span) * 100}%`,
              width: drum ? 5 : `${(((s.end ?? Math.max(now, s.start)) - s.start) / span) * 100}%`,
              top: `${((top - s.pitch + pad) / range) * 100}%`,
            }}
          />
        ))}
      </div>
    </div>
  )
}

/* ---------- Keys and pads ---------- */

function Playing({
  layer,
  base,
  width,
  height,
  jam,
}: {
  layer: Layer
  base: number
  width: number
  height: number
  jam: Jam
}) {
  const held = useJamState(jam, (s) => s.held)
  const hits = instrumentOf(layer.instrument).hits
  const fingers = useRef(new Map<number, number | null>())
  const lift = (id: number) => {
    const pitch = fingers.current.get(id)
    fingers.current.delete(id)
    if (pitch != null) jam.release(pitch)
  }
  const touch = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-pitch]')
    const pitch = el && e.currentTarget.contains(el) ? Number(el.dataset.pitch) : null
    if (fingers.current.get(e.pointerId) === pitch) return
    lift(e.pointerId)
    fingers.current.set(e.pointerId, pitch)
    if (pitch !== null) jam.press(pitch)
  }
  // Release held notes on window blur or when the deck unmounts.
  const releasePointer = useEffectEvent(lift)
  useEffect(() => {
    const all = () => [...fingers.current.keys()].forEach((id) => releasePointer(id))
    window.addEventListener('blur', all)
    return () => {
      window.removeEventListener('blur', all)
      all()
    }
  }, [])

  /* Out of the tab order, since the letters already play. Assistive tech can still activate each one. */
  const key = (pitch: number, code: string | undefined) => ({
    type: 'button' as const,
    tabIndex: -1,
    'data-pitch': pitch,
    'aria-label': rowLabel(layer, pitch),
    'aria-keyshortcuts': code && letter(code),
    onClick: (e: React.MouseEvent) => {
      if (!e.detail) {
        jam.press(pitch)
        setTimeout(() => jam.release(pitch), 200)
      }
    },
  })
  const surface = {
    style: { height },
    onPointerDown: (e: React.PointerEvent) => {
      if (!e.button) {
        e.currentTarget.setPointerCapture(e.pointerId)
        touch(e)
      }
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (fingers.current.has(e.pointerId)) touch(e)
    },
    onPointerUp: (e: React.PointerEvent) => lift(e.pointerId),
    onPointerCancel: (e: React.PointerEvent) => lift(e.pointerId),
    onLostPointerCapture: (e: React.PointerEvent) => lift(e.pointerId),
  }

  if (hits)
    return (
      <div
        data-pads=""
        className="relative flex touch-none justify-center gap-2.5 overflow-hidden px-3 pt-0.5 pb-3 select-none max-md:gap-1.5 max-md:px-1.5 max-md:pt-0.5 max-md:pb-2"
        role="group"
        aria-label="Drum pads"
        {...surface}
      >
        {hits.map((name, i) => (
          <button
            key={name}
            {...key(i, PADS[i])}
            data-down={held.has(i) ? '' : undefined}
            data-ui={held.has(i) ? 'down' : undefined}
            className="group hover:brightness-95 relative grid max-w-44 min-w-0 flex-1 cursor-pointer content-center justify-items-center gap-1 rounded-xl border-0 bg-background/0 p-0 font-medium text-foreground select-none disabled:cursor-default disabled:opacity-40 data-down:scale-96 data-down:transition-none"
            style={{
              background: held.has(i)
                ? 'color-mix(in srgb, var(--c) 40%, var(--color-background))'
                : 'color-mix(in srgb, var(--c) 15%, var(--color-background))',
              boxShadow: held.has(i) ? 'inset 0 0 0 3px var(--c)' : undefined,
            }}
          >
            <DrumPiece name={name} size={height < 100 || width < 700 ? 32 : 50} />
            <span className="max-md:hidden">{name}</span>
            <Keycap>{letter(PADS[i])}</Keycap>
          </button>
        ))}
      </div>
    )

  const octaves = clamp(Math.floor(width / 308), 1, 5),
    [low, high] = pitchRange(layer)
  const first = clamp(base - (octaves > 4 ? 24 : octaves > 2 ? 12 : 0), low, high + 1 - octaves * 12)
  const all = Array.from({ length: octaves * 12 }, (_, i) => first + i),
    whites = octaves * 7
  let white = 0
  return (
    <div
      data-keyboard=""
      data-ui="piano"
      className="relative touch-none overflow-hidden select-none"
      role="group"
      aria-label="Piano keys"
      {...surface}
    >
      {all.map((pitch) => {
        const black = isBlackKey(pitch),
          at = pitch - base,
          code = PIANO[at]
        const left = (black ? white : white++) / whites
        return (
          <button
            key={pitch - first}
            {...key(pitch, code)}
            data-white={!black ? '' : undefined}
            data-black={black ? '' : undefined}
            data-down={held.has(pitch) ? '' : undefined}
            data-typed={code ? '' : undefined}
            data-ui={`${black ? 'black' : 'white'}${code ? ' typed' : ''}${held.has(pitch) ? ' down' : ''}`}
            className="group absolute top-0 flex cursor-pointer flex-col items-center justify-end gap-1.5 border-0 bg-background/0 p-0 text-foreground transition-colors duration-180 select-none disabled:cursor-default disabled:opacity-40 hover:brightness-95 data-black:h-3/5 data-black:z-1 data-black:-translate-x-1/2 data-black:rounded-b-md data-black:bg-muted-foreground/50 data-black:pb-2.5 data-black:data-typed:bg-foreground data-white:bottom-0 data-white:border-t data-white:border-r data-white:border-b-0 data-white:border-l-0 data-white:border-solid data-white:border-input data-white:bg-muted data-white:pb-3 data-white:data-typed:bg-background"
            style={{
              left: `${left * 100}%`,
              width: `${((black ? 0.6 : 1) * 100) / whites}%`,
              background: held.has(pitch) ? layer.color : undefined,
            }}
          >
            {pitch % 12 === 0 && (
              <small className="text-xs text-muted-foreground group-data-down:text-foreground">
                {noteName(pitch)}
              </small>
            )}
            {code && <Keycap>{letter(code)}</Keycap>}
          </button>
        )
      })}
    </div>
  )
}

/* ---------- Live playing, shown on the note grid ---------- */

export function LiveNotes({
  jam,
  transport,
  layer,
  rowH,
  gridW,
  stepW,
  high,
}: {
  jam: Jam
  transport: Transport
  layer: Layer
  rowH: number
  gridW: number
  stepW: number
  high: number
}) {
  const held = useJamState(jam, (s) => s.held),
    take = useJamState(jam, (s) => s.take)
  const box = useRef<HTMLDivElement>(null),
    drum = isDrum(layer),
    air = drum ? Math.round(rowH * 0.12) : 0
  useLayoutEffect(
    () =>
      transport.subscribe((pos) => {
        box.current!.querySelectorAll<HTMLElement>('[data-from]').forEach((n) => {
          n.style.width = `${Math.max(3, (pos - Number(n.dataset.from)) * stepW)}px`
        })
      }),
    [transport, take, stepW],
  )
  return (
    <div
      data-drum={drum ? '' : undefined}
      className="group pointer-events-none absolute top-0 z-2 h-full overflow-hidden"
      ref={box}
      style={{ width: gridW, left: 'var(--side)' }}
      aria-hidden="true"
    >
      {[...held].map((p) => (
        <div
          key={p}
          data-ui="held-row"
          className="absolute right-0 left-0 opacity-20"
          style={{ background: layer.color, top: (high - p) * rowH, height: rowH }}
        />
      ))}
      {take.map((s) => (
        <i
          key={s.id}
          data-ui="note live"
          className="absolute rounded-sm group-data-drum:rounded-md"
          data-from={!drum && s.end === null ? s.start : undefined}
          style={{
            background: layer.color,
            left: s.start * stepW,
            top: (high - s.pitch) * rowH + 1 + air,
            height: rowH - 1 - air * 2,
            ...(drum
              ? { width: stepW - 1 }
              : s.end !== null && { width: Math.max(3, (s.end - s.start) * stepW - 1) }),
          }}
        />
      ))}
    </div>
  )
}
