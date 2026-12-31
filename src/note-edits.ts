import { cell, isDrum, pitchOf, pitchRange, stepOf, type Cells, type Layer } from './model'
import { moveCells, removeCells, type Run } from './notes'

export type Edge = 'start' | 'end'
export interface Phrase {
  kit: Layer['instrument'] | null
  cells: Cells
  retriggers: Cells
  start: number
  end: number
}

export const cellsOf = (r: Run) => Array.from({ length: r.len }, (_, i) => cell(r.pitch, r.start + i))
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
export const sameCells = (a: Cells, b: Cells) => a === b || (a.size === b.size && [...a].every(c => b.has(c)))

export function copyPhrase(layer: Layer, picked: Cells): Phrase {
  const at = [...picked].map(stepOf)
  const internal = [...layer.retriggers].filter(c => picked.has(c) && picked.has(c - 1))
  return {
    kit: isDrum(layer) ? layer.instrument : null,
    cells: picked, retriggers: new Set(internal), start: Math.min(...at), end: Math.max(...at) + 1,
  }
}

/** Slide the whole phrase back from the loop edge. Overlaps share cells and keep explicit strikes. */
export function pastePhrase(layer: Layer, phrase: Phrase, step: number, steps: number, snap: number) {
  const width = phrase.end - phrase.start
  if (width > steps || phrase.kit !== (isDrum(layer) ? layer.instrument : null)) return null
  const start = Math.floor(clamp(step, 0, steps - width) / snap) * snap
  const offset = (c: number) => c + start - phrase.start
  const picked = new Set([...phrase.cells].map(offset))
  const cells = new Set([...layer.cells, ...picked])
  const retriggers = new Set([...layer.retriggers, ...[...phrase.retriggers].map(offset)])
  return { cells, retriggers, picked }
}

export function movePhrase(layer: Layer, picked: Cells, steps: number, ds: number, dp: number) {
  const [low, high] = pitchRange(layer)
  const at = [...picked].map(stepOf), pitches = [...picked].map(pitchOf)
  const dx = clamp(ds, -Math.min(...at), steps - 1 - Math.max(...at))
  const dy = clamp(dp, low - Math.min(...pitches), high - Math.max(...pitches))
  if (!dx && !dy) return { cells: layer.cells, retriggers: layer.retriggers, picked }
  const { cells, retriggers, moved } = moveCells(layer, picked, dx, dy)
  return { cells, retriggers, picked: moved }
}

/** Keep the opposite edge fixed and stop at the next note. Touching fills the gap. */
export function resizeNote(layer: Layer, run: Run, edge: Edge, delta: number, steps: number, snap: number) {
  let { start } = run
  let end = start + run.len
  const minimum = Math.min(snap, run.len)
  if (edge === 'start') {
    let limit = start
    while (limit > 0 && !layer.cells.has(cell(run.pitch, limit - 1))) limit--
    start = clamp(start + delta, limit, end - minimum)
  } else {
    let limit = end
    while (limit < steps && !layer.cells.has(cell(run.pitch, limit))) limit++
    end = clamp(end + delta, start + minimum, limit)
  }
  const picked = new Set(cellsOf({ pitch: run.pitch, start, len: end - start }))
  const removed = new Set(cellsOf(run).filter(c => !picked.has(c)))
  const { cells, retriggers } = removeCells(layer, removed)
  for (const c of picked) cells.add(c)
  return { cells, retriggers, picked }
}
