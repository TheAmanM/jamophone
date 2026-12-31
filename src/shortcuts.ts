import { instrumentOf, isDrum, type Layer } from './model'

/* ---------- Which computer key plays what ---------- */

/** Physical keys, laid out like a piano: the home row is white, the row above is black. */
export const PIANO = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote']
export const PADS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ']
export const letter = (code: string) => ({ Semicolon: ';', Quote: '’' })[code] ?? code.at(-1)!

export const codesOf = (layer: Layer) => (isDrum(layer) ? PADS.slice(0, instrumentOf(layer.instrument).hits!.length) : PIANO)
const plays = (layer: Layer, code: string) => codesOf(layer).includes(code)

/* ---------- Shortcuts ---------- */

/**
 * Keys are written as modifiers then the key, such as "mod shift z". The key is the lower case
 * KeyboardEvent.key, with "space" spelled out. "mod" is Ctrl or ⌘.
 */
interface Shortcut {
  keys: string
  /** A second way to press it, left out of hints. */
  also?: string
  /** Holding the key down keeps going. */
  repeat?: boolean
}

const SHORTCUTS = {
  play: { keys: 'space' },
  rewind: { keys: 'home', repeat: true },
  undo: { keys: 'mod z', repeat: true },
  redo: { keys: 'mod shift z', also: 'mod y', repeat: true },
  help: { keys: '?' },
  mute: { keys: 'm' },
  solo: { keys: 's' },
  zoomIn: { keys: '+', also: '=', repeat: true },
  zoomOut: { keys: '-', repeat: true },
  zoomFit: { keys: '0' },

  previousRow: { keys: 'arrowup', repeat: true },
  nextRow: { keys: 'arrowdown', repeat: true },
  moveUp: { keys: 'alt arrowup', repeat: true },
  moveDown: { keys: 'alt arrowdown', repeat: true },
  openLayer: { keys: 'enter' },
  addInstrument: { keys: 'a' },

  back: { keys: 'escape' },
  draw: { keys: 'd' },
  select: { keys: 'v' },
  erase: { keys: 'e' },
  quarter: { keys: '1' },
  eighth: { keys: '2' },
  sixteenth: { keys: '3' },
  ghosts: { keys: 'g' },
  scope: { keys: 'l' },
  previousLayer: { keys: '[' },
  nextLayer: { keys: ']' },
  sound: { keys: 'i' },
  slower: { keys: ',', repeat: true },
  faster: { keys: '.', repeat: true },
  tempo: { keys: 'shift t' },
  shorter: { keys: 'shift ,' },
  longer: { keys: 'shift .' },
  settings: { keys: 'shift o' },

  selectAll: { keys: 'mod a' },
  copy: { keys: 'mod c' },
  paste: { keys: 'mod v' },
  duplicate: { keys: 'mod d' },
  remove: { keys: 'delete', also: 'backspace' },

  record: { keys: 'r' },
  capture: { keys: 'c' },
  deck: { keys: 'b' },
  octaveDown: { keys: 'z' },
  octaveUp: { keys: 'x' },
} satisfies Record<string, Shortcut>

export type ShortcutId = keyof typeof SHORTCUTS
const shortcuts: Record<ShortcutId, Shortcut> = SHORTCUTS

export const repeats = (id: ShortcutId) => !!shortcuts[id].repeat

/** What to press for a shortcut. Letters that play notes in the open layer need Shift. */
export function keysFor(id: ShortcutId, layer?: Layer) {
  const { keys } = shortcuts[id]
  return layer && plays(layer, `Key${keys.toUpperCase()}`) ? `shift ${keys}` : keys
}

/** Shift turns these into other characters, which differ between keyboards. */
const SHIFTED: Record<string, string> = { ',': 'Comma', '.': 'Period' }

function pressed(keys: string, e: KeyboardEvent) {
  const parts = keys.split(' '), key = parts.at(-1)!
  const mod = parts.includes('mod'), shift = parts.includes('shift')
  if (mod !== (e.ctrlKey || e.metaKey) || parts.includes('alt') !== e.altKey) return false
  // A plain key also works with Shift held, which is how playable letters get their shortcut back.
  if (shift ? !e.shiftKey : mod && e.shiftKey) return false
  return (e.key === ' ' ? 'space' : e.key.toLowerCase()) === key || (shift && e.code === SHIFTED[key])
}

export function matches(id: ShortcutId, e: KeyboardEvent, layer?: Layer) {
  const { keys, also } = shortcuts[id]
  if (layer && !e.shiftKey && plays(layer, e.code)) return false
  return pressed(keys, e) || (!!also && pressed(also, e))
}

/* ---------- How keys are written ---------- */

const mac = /Mac|iPhone|iPad/.test(navigator.platform)
const NAMES: Record<string, string> = {
  mod: mac ? '⌘' : 'Ctrl', alt: mac ? 'Option' : 'Alt', '-': '−', escape: 'Esc',
  arrowup: '↑', arrowdown: '↓', arrows: 'Arrow keys',
}
const COMPACT: Record<string, string> = { shift: '⇧', mod: mac ? '⌘' : 'Ctrl\u2009' }
const ARIA: Record<string, string> = { mod: mac ? 'Meta' : 'Control', '+': 'Plus', arrowup: 'ArrowUp', arrowdown: 'ArrowDown' }
const capital = (key: string) => key[0].toUpperCase() + key.slice(1)

/** One name per keycap: Ctrl, Shift, Z. */
export const keycaps = (keys: string) => keys.split(' ').map((k) => NAMES[k] ?? capital(k))
/** For tooltips and messages: Ctrl+Shift+Z. */
export const readable = (keys: string) => keycaps(keys).join('+')
/** For the tiny hint on a button: ⇧D. */
export const compact = (keys: string) => keys.split(' ').map((k) => COMPACT[k] ?? NAMES[k] ?? capital(k)).join('')
/** For aria-keyshortcuts: Control+Shift+Z. */
export const ariaKeys = (keys: string) => keys.split(' ').map((k) => ARIA[k] ?? capital(k)).join('+')
