import { useEffect, useEffectEvent, useLayoutEffect, useState, useRef } from 'react'
import { ArrowUpToLine, ChevronDown, ChevronUp, Keyboard, Minus, Plus, X } from 'lucide-react'
import { instrumentOf, isBlackKey, isDrum, noteName, pitchRange, rowLabel, type Layer } from '../../model'
import { DrumPiece } from '../../components/Illustration'
import { clamp } from '../../note-edits'
import { useJamState, type Jam, type Stroke } from '../../hooks/useJam'
import { elsewhere, useKeys } from '../../hooks/useKeys'
import { hop, type Transport } from './timeline'
import { IconButton, vars } from '../../components/ui'

/* ---------- Which computer key plays what ---------- */

/** Physical keys, laid out like a piano: the home row is white, the row above is black. */
const PIANO = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote']
const PADS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ']
const letter = (code: string) => ({ Semicolon: ';', Quote: '’' })[code] ?? code.at(-1)!
const LAST = PIANO.length - 1
const [LOWEST_C, HIGHEST_C] = [24, 84]

const codesOf = (layer: Layer) => (isDrum(layer) ? PADS.slice(0, instrumentOf(layer.instrument).hits!.length) : PIANO)
/** Letters that play notes give up their shortcut in the layer editor. Shift gets it back. */
export const plays = (layer: Layer, code: string) => codesOf(layer).includes(code)
export const shortcut = (layer: Layer | undefined, key: string) => (layer && plays(layer, `Key${key}`) ? `Shift+${key}` : key)

/** The octave that puts the typing keys closest to the middle of this layer's notes. */
export const homeOctave = (mid: number) => clamp(Math.round((mid - LAST / 2) / 12) * 12, LOWEST_C, HIGHEST_C)
export const zoneMiddle = (base: number) => base + LAST / 2

const BAR = 48
const body = (height: number) => (height < 420 ? 84 : 136)
export const deckHeight = (open: boolean, height: number) => BAR + (open ? body(height) : 0)

/* ---------- The deck ---------- */

export function Deck({ layer, open, onToggle, live, width, height, base, setBase, jam }: {
  layer: Layer; open: boolean; onToggle: (open: boolean) => void; live: boolean; width: number; height: number; base: number; setBase: (base: number) => void; jam: Jam
}) {
  const drum = isDrum(layer), phase = useJamState(jam, (s) => s.phase), beat = useJamState(jam, (s) => s.beat)
  const on = phase !== 'idle'
  const shift = (by: number) => setBase(clamp(base + by * 12, LOWEST_C, HIGHEST_C))
  const record = () => { if (!on && !open) onToggle(true); jam.record() }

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
    const all = () => { down.current.forEach((pitch) => currentInstrument().jam.release(pitch)); down.current.clear() }
    addEventListener('keydown', press)
    addEventListener('keyup', release)
    addEventListener('blur', all)
    return () => { removeEventListener('keydown', press); removeEventListener('keyup', release); removeEventListener('blur', all); all() }
  }, [live, layer.id])

  useKeys(live, (k, e) => {
    const run = ({ r: record, c: jam.capture, b: () => onToggle(!open), ...(!drum && { z: () => shift(-1), x: () => shift(1) }) } as Record<string, () => void>)[k]
    return run && (() => { if (!e.repeat) run() })
  })

  /* The instrument in the top bar hops along with every strike. */
  useEffect(() => {
    let before = jam.state().held
    return jam.subscribe(() => {
      const { held } = jam.state()
      if (held !== before && [...held].some((p) => !before.has(p))) hop(document.querySelector('.topbar .hop'))
      before = held
    })
  }, [jam])

  return (
    <section className={`deck${open ? ' open' : ''}`} aria-label="Play and record">
      <div className="deck-bar" style={{ height: BAR }}>
        <button type="button" className={`btn rec${on ? ' primary' : ''}`} aria-label={on ? 'Stop recording' : 'Record'} data-tip={on ? 'Stop recording and keep notes  R' : 'Record into the loop  R'} onClick={record}>
          <i aria-hidden="true" key={phase === 'count' ? beat : phase}>{phase === 'count' && beat}</i><span>{on ? 'Stop' : 'Record'}</span>
        </button>
        {on && <button type="button" className="btn rec danger" aria-label="Cancel recording" data-tip="Cancel recording and discard notes  Esc" aria-keyshortcuts="Escape" onClick={jam.cancelRecording}>
          <X size={16} aria-hidden /><span>Cancel</span><kbd aria-hidden>Esc</kbd>
        </button>}
        <Status layer={layer} jam={jam} />
        <div className="deck-end">
          {open && !drum && <div className="octave" role="group" aria-label="Octave">
            <IconButton icon={Minus} size={15} label="Octave down" keys="Z" disabled={base <= LOWEST_C} onClick={() => shift(-1)} />
            <span aria-live="polite">{noteName(base)} to {noteName(base + LAST)}</span>
            <IconButton icon={Plus} size={15} label="Octave up" keys="X" disabled={base >= HIGHEST_C} onClick={() => shift(1)} />
          </div>}
          <button type="button" className="deck-toggle" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${drum ? 'pads' : 'keyboard'}`} data-tip={`${open ? 'Hide' : 'Show'} ${drum ? 'pads' : 'keyboard'}  B`} onClick={() => onToggle(!open)}>
            {!open && <Keyboard size={18} aria-hidden />}<span>{open ? 'Hide' : 'Play with your keyboard'}</span>{open ? <ChevronDown size={16} aria-hidden /> : <ChevronUp size={16} aria-hidden />}
          </button>
        </div>
      </div>
      {open && <Playing layer={layer} base={base} width={width} height={body(height)} jam={jam} />}
    </section>
  )
}

/** One slot that says the most useful thing: what was just played, or how the recording is going. */
function Status({ layer, jam }: { layer: Layer; jam: Jam }) {
  const phase = useJamState(jam, (s) => s.phase), idea = useJamState(jam, (s) => s.idea), notes = useJamState(jam, (s) => s.take.length)
  if (phase === 'count') return <p className="deck-status" role="status">Get ready…</p>
  if (phase === 'recording') return <p className="deck-status" role="status">{notes ? `${notes} ${notes === 1 ? 'note' : 'notes'} so far` : 'Recording, play something'}</p>
  if (idea.length) return (
    <div className="idea">
      <Ribbon idea={idea} drum={isDrum(layer)} />
      <button type="button" className="capture" data-tip="Add what you just played to the loop  C" aria-label="Capture what you just played" onClick={jam.capture}><ArrowUpToLine size={16} aria-hidden /><span>Capture</span></button>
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
    let frame = requestAnimationFrame(function grow(time) { setNow(time / 1000); frame = requestAnimationFrame(grow) })
    return () => cancelAnimationFrame(frame)
  }, [holding])
  const from = idea[0].start
  const span = Math.max(2, ...idea.map((s) => (drum ? s.start + 0.15 : s.end ?? Math.max(now, s.start)) - from))
  const pitches = idea.map((s) => s.pitch), top = Math.max(...pitches), range = Math.max(6, top - Math.min(...pitches))
  const pad = (range - (top - Math.min(...pitches))) / 2
  return <div className="ribbon" aria-hidden="true"><div>{idea.map((s) => (
    <i key={s.id} style={{ left: `${((s.start - from) / span) * 100}%`, width: drum ? 5 : `${(((s.end ?? Math.max(now, s.start)) - s.start) / span) * 100}%`, top: `${((top - s.pitch + pad) / range) * 100}%` }} />
  ))}</div></div>
}

/* ---------- Keys and pads ---------- */

function Playing({ layer, base, width, height, jam }: { layer: Layer; base: number; width: number; height: number; jam: Jam }) {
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
    const all = () => [...fingers.current.keys()].forEach(id => releasePointer(id))
    window.addEventListener('blur', all)
    return () => { window.removeEventListener('blur', all); all() }
  }, [])

  /* Out of the tab order, since the letters already play. Assistive tech can still activate each one. */
  const key = (pitch: number, code: string | undefined) => ({
    type: 'button' as const, tabIndex: -1, 'data-pitch': pitch, 'aria-label': rowLabel(layer, pitch), 'aria-keyshortcuts': code && letter(code),
    onClick: (e: React.MouseEvent) => { if (!e.detail) { jam.press(pitch); setTimeout(() => jam.release(pitch), 200) } },
  })
  const surface = {
    style: { height },
    onPointerDown: (e: React.PointerEvent) => { if (!e.button) { e.currentTarget.setPointerCapture(e.pointerId); touch(e) } },
    onPointerMove: (e: React.PointerEvent) => { if (fingers.current.has(e.pointerId)) touch(e) },
    onPointerUp: (e: React.PointerEvent) => lift(e.pointerId), onPointerCancel: (e: React.PointerEvent) => lift(e.pointerId), onLostPointerCapture: (e: React.PointerEvent) => lift(e.pointerId),
  }

  if (hits) return (
    <div className="pads" role="group" aria-label="Drum pads" {...surface}>
      {hits.map((name, i) => <button key={name} {...key(i, PADS[i])} className={held.has(i) ? 'down' : undefined} style={vars({ '--i': i })}>
        <DrumPiece name={name} size={height < 100 || width < 700 ? 32 : 50} /><span>{name}</span><kbd>{letter(PADS[i])}</kbd>
      </button>)}
    </div>
  )

  const octaves = clamp(Math.floor(width / 308), 1, 5), [low, high] = pitchRange(layer)
  const first = clamp(base - (octaves > 4 ? 24 : octaves > 2 ? 12 : 0), low, high + 1 - octaves * 12)
  const all = Array.from({ length: octaves * 12 }, (_, i) => first + i), whites = octaves * 7
  let white = 0
  return (
    <div className="piano" role="group" aria-label="Piano keys" {...surface}>
      {all.map((pitch) => {
        const black = isBlackKey(pitch), at = pitch - base, code = PIANO[at]
        const left = (black ? white : white++) / whites
        return (
          <button key={pitch - first} {...key(pitch, code)} className={`${black ? 'black' : 'white'}${code ? ' typed' : ''}${held.has(pitch) ? ' down' : ''}`} style={{ left: `${left * 100}%`, width: `${(black ? 0.6 : 1) * 100 / whites}%`, ...vars({ '--i': at }) }}>
            {pitch % 12 === 0 && <small>{noteName(pitch)}</small>}{code && <kbd>{letter(code)}</kbd>}
          </button>
        )
      })}
    </div>
  )
}

/* ---------- Live playing, shown on the note grid ---------- */

export function LiveNotes({ jam, transport, layer, rowH, gridW, stepW, high }: { jam: Jam; transport: Transport; layer: Layer; rowH: number; gridW: number; stepW: number; high: number }) {
  const held = useJamState(jam, (s) => s.held), take = useJamState(jam, (s) => s.take)
  const box = useRef<HTMLDivElement>(null), drum = isDrum(layer), air = drum ? Math.round(rowH * 0.12) : 0
  useLayoutEffect(() => transport.subscribe((pos) => {
    box.current!.querySelectorAll<HTMLElement>('[data-from]').forEach((n) => { n.style.width = `${Math.max(3, (pos - Number(n.dataset.from)) * stepW)}px` })
  }), [transport, take, stepW])
  return (
    <div className={`live-notes${drum ? ' drum' : ''}`} ref={box} style={{ width: gridW }} aria-hidden="true">
      {[...held].map((p) => <div key={p} className="held-row" style={{ top: (high - p) * rowH, height: rowH }} />)}
      {take.map((s) => <i key={s.id} className="note live" data-from={!drum && s.end === null ? s.start : undefined}
        style={{ left: s.start * stepW, top: (high - s.pitch) * rowH + 1 + air, height: rowH - 1 - air * 2, ...(drum ? { width: stepW - 1 } : s.end !== null && { width: Math.max(3, (s.end - s.start) * stepW - 1) }) }} />)}
    </div>
  )
}
