import { STEPS_PER_BAR, cell, isDrum, pitchOf, stepOf, type Cells, type Layer, type Project } from './model'

export interface Run { pitch: number; start: number; len: number }

/** The same grouping drives note blocks, selections, previews and sound. */
export function toRuns(layer: Layer, steps: number, cells: Iterable<number> = layer.cells): Run[] {
  const sorted = [...cells].filter((c) => stepOf(c) < steps).sort((a, b) => a - b)
  const drum = isDrum(layer)
  const runs: Run[] = []
  for (const c of sorted) {
    const pitch = pitchOf(c), start = stepOf(c)
    const last = runs.at(-1)
    if (!drum && last?.pitch === pitch && last.start + last.len === start && !layer.retriggers.has(c)) last.len++
    else runs.push({ pitch, start, len: 1 })
  }
  return runs
}

/** Zero-based sixteenth steps. Pitch is MIDI, hit is the instrument's zero-based row. */
export type MusicalEvent = { layerId: string; start: number; duration: number } & (
  | { kind: 'note'; pitch: number }
  | { kind: 'hit'; hit: number }
)

/** One active loop before mix or audition filtering. Ties retain layer order, then ascending row. */
export function musicalEvents({ layers, bars }: Pick<Project, 'layers' | 'bars'>): MusicalEvent[] {
  const events: MusicalEvent[] = []
  for (const layer of layers) {
    const drum = isDrum(layer)
    for (const { pitch, start, len } of toRuns(layer, bars * STEPS_PER_BAR)) {
      const timing = { layerId: layer.id, start, duration: len }
      events.push(drum ? { ...timing, kind: 'hit', hit: pitch } : { ...timing, kind: 'note', pitch })
    }
  }
  return events.sort((a, b) => a.start - b.start)
}

const adjacent = (cells: Cells, c: number) => stepOf(c) > 0 && cells.has(c) && cells.has(c - 1)

/** A boundary belongs to the join between two filled cells. Invalid gestures do nothing. */
export function toggleRetrigger(layer: Layer, c: number): Layer {
  if (isDrum(layer) || !adjacent(layer.cells, c)) return layer
  const retriggers = new Set(layer.retriggers)
  if (!retriggers.delete(c)) retriggers.add(c)
  return { ...layer, retriggers }
}

export function removeCells(layer: Layer, removed: Cells) {
  const cells = new Set(layer.cells)
  for (const c of removed) cells.delete(c)
  const retriggers = new Set([...layer.retriggers].filter((c) => adjacent(cells, c)))
  return { cells, retriggers }
}

/** Snap sets the spacing of percussion strikes. Each strike occupies just one cell. */
export function paintNotes(layer: Layer, points: [number, number][], snap: number, on: boolean): Layer {
  const drum = isDrum(layer)
  const touched = new Set<number>()
  for (const [pitch, step] of points) {
    const start = Math.floor(step / snap) * snap
    if (drum) touched.add(cell(pitch, on ? start : step))
    else for (let i = 0; i < snap; i++) touched.add(cell(pitch, start + i))
  }
  if (!on) return { ...layer, ...removeCells(layer, touched) }
  return { ...layer, cells: new Set([...layer.cells, ...touched]) }
}

/** Only joins internal to the moved phrase travel with it. */
export function moveCells(layer: Layer, picked: Cells, ds: number, dp: number) {
  const shift = (c: number) => cell(pitchOf(c) + dp, stepOf(c) + ds)
  const moved = new Set([...picked].map(shift))
  const { cells, retriggers } = removeCells(layer, picked)
  for (const c of moved) cells.add(c)
  for (const c of layer.retriggers) if (adjacent(picked, c)) retriggers.add(shift(c))
  return { cells, retriggers, moved }
}

/** Undo and redo restore the pattern and order while retaining current mix and sound. */
export const restoreLayers = (saved: Layer[], now: Layer[]) => saved.map((s) => {
  const n = now.find((l) => l.id === s.id)
  return n ? { ...n, cells: s.cells, retriggers: s.retriggers } : s
})
