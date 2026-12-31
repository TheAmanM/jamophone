/** Sixteenth notes are the smallest cell. Four per beat, sixteen per bar. */
export const STEPS_PER_BAR = 16
export const MAX_BARS = 16
export const MIN_BPM = 40, MAX_BPM = 220

/** One color per layer. The first six are the brand colors. */
export const COLORS = [
  { name: 'Blue', hex: '#2999ff' },
  { name: 'Orange', hex: '#ff9322' },
  { name: 'Green', hex: '#15c784' },
  { name: 'Purple', hex: '#9162fa' },
  { name: 'Red', hex: '#ff5261' },
  { name: 'Yellow', hex: '#ffcf25' },
  { name: 'Pink', hex: '#f266b3' },
  { name: 'Aqua', hex: '#16bccb' },
] as const

export type InstrumentId =
  | 'piano' | 'synth' | 'marimba' | 'bells' | 'strings' | 'guitar'
  | 'bass' | 'flute' | 'trumpet' | 'drums' | 'bongos' | 'maracas'

export type Family = 'Keys' | 'Strings' | 'Wind' | 'Drums'

export interface Instrument {
  id: InstrumentId
  name: string
  family: Family
  about: string
  /** Where an empty note grid starts out scrolled to. */
  low: number
  sounds: string[]
  /** Present on drum instruments: one named row per hit, lowest first. */
  hits?: string[]
}

// Picker order by estimated popularity, also used within each family.
export const INSTRUMENTS: Instrument[] = [
  { id: 'piano', name: 'Piano', family: 'Keys', about: 'Warm, good for chords', low: 48, sounds: ['Upright', 'Grand', 'Felt', 'Electric'] },
  { id: 'guitar', name: 'Guitar', family: 'Strings', about: 'Picked and strummed', low: 48, sounds: ['Nylon', 'Steel', 'Muted'] },
  { id: 'drums', name: 'Drum kit', family: 'Drums', about: 'Kick, snare and hats', low: 0, sounds: ['Studio', 'Dusty', 'Electronic'], hits: ['Kick', 'Snare', 'Clap', 'Tom', 'Hat', 'Open hat', 'Crash'] },
  { id: 'bass', name: 'Bass', family: 'Strings', about: 'Holds the low end', low: 24, sounds: ['Finger', 'Pick', 'Sub'] },
  { id: 'synth', name: 'Synth', family: 'Keys', about: 'Bright and buzzy', low: 48, sounds: ['Soft saw', 'Square', 'Glass pad', 'Pluck'] },
  { id: 'strings', name: 'Strings', family: 'Strings', about: 'Long, singing notes', low: 60, sounds: ['Section', 'Solo violin', 'Plucked'] },
  { id: 'flute', name: 'Flute', family: 'Wind', about: 'Airy, floats on top', low: 60, sounds: ['Concert', 'Wooden', 'Pan pipes'] },
  { id: 'trumpet', name: 'Trumpet', family: 'Wind', about: 'Bold and brassy', low: 48, sounds: ['Open', 'Muted', 'Section'] },
  { id: 'bells', name: 'Bells', family: 'Keys', about: 'Tiny and sparkly', low: 72, sounds: ['Glockenspiel', 'Music box', 'Celesta'] },
  { id: 'marimba', name: 'Marimba', family: 'Keys', about: 'Round, woody taps', low: 60, sounds: ['Soft mallets', 'Hard mallets', 'Kalimba'] },
  { id: 'bongos', name: 'Bongos', family: 'Drums', about: 'Hand-played patter', low: 0, sounds: ['Dry', 'Room'], hits: ['Low', 'Low slap', 'High', 'High slap'] },
  { id: 'maracas', name: 'Shakers', family: 'Drums', about: 'Keeps things moving', low: 0, sounds: ['Maracas', 'Egg', 'Tambourine'], hits: ['Shake', 'Accent', 'Roll'] },
]

export const instrumentOf = (id: InstrumentId) => INSTRUMENTS.find((i) => i.id === id)!

export interface Sound {
  preset: string
  tone: number
  attack: number
  release: number
  space: number
  pan: number
}

/** Encoded (MIDI pitch or drum row, sixteenth step) pairs, including inactive steps. */
export type Cells = ReadonlySet<number>

export interface Layer {
  id: string
  instrument: InstrumentId
  name: string
  color: string
  cells: Cells
  /** Pitched cells that start a new strike despite a filled left neighbour. Empty for drums. */
  retriggers: Cells
  mute: boolean
  solo: boolean
  volume: number
  sound: Sound
}

export interface Project {
  id: string
  name: string
  bpm: number
  bars: number
  layers: Layer[]
  /** When it was made or last changed. Missing for the untouched example. */
  editedAt?: number
}

export const cell = (pitch: number, step: number) => pitch * 1000 + step
export const pitchOf = (c: number) => Math.floor(c / 1000)
export const stepOf = (c: number) => c % 1000

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const noteName = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`
export const isBlackKey = (p: number) => [1, 3, 6, 8, 10].includes(p % 12)

/** Every note grid spans C1 to B7. */
export const LOWEST = 24, HIGHEST = 107
export const isDrum = (l: Layer) => !!instrumentOf(l.instrument).hits
export const pitchRange = (l: Layer): [low: number, high: number] => {
  const hits = instrumentOf(l.instrument).hits
  return hits ? [0, hits.length - 1] : [LOWEST, HIGHEST]
}
export const rowLabel = (l: Layer, pitch: number) => instrumentOf(l.instrument).hits?.[pitch] ?? noteName(pitch)

/** New IDs must remain distinct from layers and projects loaded from earlier sessions. */
export const uid = () => crypto.getRandomValues(new Uint32Array(4)).join('-')

export function makeLayer(instrument: InstrumentId, color: string, over: Partial<Layer> = {}): Layer {
  const i = instrumentOf(instrument)
  return {
    id: over.id ?? `${instrument}-${uid()}`, instrument, name: i.name, color, cells: new Set(), retriggers: new Set(),
    mute: false, solo: false, volume: 80,
    sound: { preset: i.sounds[0], tone: 55, attack: 8, release: 40, space: 25, pan: 0 },
    ...over,
  }
}

export const nextColor = (layers: Layer[]) =>
  (COLORS.find((c) => !layers.some((l) => l.color === c.hex)) ?? COLORS[layers.length % COLORS.length]).hex
