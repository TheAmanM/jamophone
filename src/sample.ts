import { COLORS, STEPS_PER_BAR, cell, makeLayer, uid, type Cells, type InstrumentId, type Layer, type Project } from './model'

const [blue, orange, green, purple, red] = COLORS.map((c) => c.hex)

/** [pitch, start step, length] */
type N = [number, number, number]
const fill = (notes: N[]): Cells =>
  new Set(notes.flatMap(([p, s, len]) => Array.from({ length: len }, (_, i) => cell(p, s + i))))
const bars = (list: N[][]): N[] => list.flatMap((b, i) => b.map(([p, s, l]): N => [p, s + i * STEPS_PER_BAR, l]))
/** Play every pitch of a bar's chord on the same rhythm. */
const comp = (chords: number[][], rhythm: [number, number][]) =>
  bars(chords.map((ch) => ch.flatMap((p) => rhythm.map(([s, l]): N => [p, s, l]))))
const hits = (row: number, steps: number[], n: number): N[] =>
  bars(Array.from({ length: n }, () => steps.map((s): N => [row, s, 1])))

const layer = (i: InstrumentId, color: string, notes: N[], over: Partial<Layer> = {}) =>
  makeLayer(i, color, { cells: fill(notes), ...over })

const B = [59, 63, 66], G = [59, 62, 67], C = [60, 64, 67], Cm = [60, 63, 67]

/** The song every visit starts with. */
export const EXAMPLE: Project = {
  id: 'example', name: 'Sunday loop', bpm: 92, bars: 4,
  layers: [
    layer('piano', blue, comp([B, G, C, Cm], [[0, 5], [6, 3], [10, 5]]), { id: 'piano-1', volume: 78 }),
    layer('marimba', orange, bars([
      [[78, 0, 2], [75, 3, 2], [78, 6, 2], [83, 8, 4], [78, 14, 1]],
      [[79, 0, 2], [74, 3, 2], [79, 6, 2], [83, 8, 3], [81, 12, 1], [79, 14, 1]],
      [[79, 0, 2], [76, 3, 2], [79, 6, 2], [76, 8, 4], [74, 14, 1]],
      [[75, 0, 2], [72, 3, 2], [75, 6, 2], [79, 8, 2], [75, 11, 1], [74, 12, 1], [72, 13, 3]],
    ]), { id: 'marimba-2', volume: 70 }),
    layer('strings', green, bars([[[66, 0, 15], [75, 0, 15]], [[67, 0, 15], [74, 0, 15]], [[67, 0, 15], [76, 0, 15]], [[67, 0, 15], [75, 0, 15]]]), { id: 'strings-3', volume: 52 }),
    layer('bass', purple, bars([
      [[35, 0, 4], [35, 6, 2], [42, 10, 2], [35, 13, 2]],
      [[31, 0, 4], [31, 6, 2], [38, 10, 2], [31, 13, 2]],
      [[36, 0, 4], [36, 6, 2], [43, 10, 2], [36, 13, 2]],
      [[36, 0, 4], [36, 6, 2], [43, 10, 2], [39, 13, 2]],
    ]), { id: 'bass-4', volume: 84 }),
    layer('drums', red, [
      ...hits(0, [0, 7, 10], 4), ...hits(1, [4, 12], 4), ...hits(4, [0, 2, 4, 6, 8, 10, 12], 4),
      ...hits(5, [14], 4), [6, 0, 1], [2, 60, 1], [3, 61, 1], [3, 63, 1],
    ], { id: 'drums-5', volume: 82 }),
  ],
}

export const blankProject = (n: number): Project => ({
  id: `new-${uid()}`, name: n > 1 ? `Untitled ${n}` : 'Untitled', bpm: 100, bars: 4, layers: [], editedAt: Date.now(),
})
