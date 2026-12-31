import { COLORS, STEPS_PER_BAR, cell, makeLayer, type Cells, type InstrumentId, type Layer, type Project } from './model'

const [blue, orange, green, purple, red, yellow, pink, aqua] = COLORS.map((c) => c.hex)

/** [pitch, start step, length] */
type N = [number, number, number]
const fill = (notes: N[]): Cells =>
  new Set(notes.flatMap(([p, s, len]) => Array.from({ length: len }, (_, i) => cell(p, s + i))))
const bars = (list: N[][]): N[] => list.flatMap((b, i) => b.map(([p, s, l]): N => [p, s + i * STEPS_PER_BAR, l]))
/** Play every pitch of a bar's chord on the same rhythm. */
const comp = (chords: number[][], rhythm: [number, number][]) =>
  bars(chords.map((ch) => ch.flatMap((p) => rhythm.map(([s, l]): N => [p, s, l]))))
/** Walk up and down a chord, one pitch per hit. */
const arp = (chords: number[][], every: number, len: number, order = [0, 1, 2, 1]) =>
  bars(chords.map((ch) => Array.from({ length: 16 / every }, (_, i): N => [ch[order[i % order.length] % ch.length], i * every, len])))
const hits = (row: number, steps: number[], n: number): N[] =>
  bars(Array.from({ length: n }, () => steps.map((s): N => [row, s, 1])))

const layer = (i: InstrumentId, color: string, notes: N[], over: Partial<Layer> = {}) =>
  makeLayer(i, color, { cells: fill(notes), ...over })

const B = [59, 63, 66], G = [59, 62, 67], C = [60, 64, 67], Cm = [60, 63, 67]

export const EXAMPLE_ID = 'example'

export const exampleProject = (): Project => ({
  id: EXAMPLE_ID, name: 'Sunday loop', bpm: 92, bars: 4, chords: ['B', 'G', 'C', 'Cm'], edited: 'Edited just now',
  layers: [
    layer('piano', blue, comp([B, G, C, Cm], [[0, 5], [6, 3], [10, 5]]), { open: true, volume: 78 }),
    layer('marimba', orange, bars([
      [[78, 0, 2], [75, 3, 2], [78, 6, 2], [83, 8, 4], [78, 14, 1]],
      [[79, 0, 2], [74, 3, 2], [79, 6, 2], [83, 8, 3], [81, 12, 1], [79, 14, 1]],
      [[79, 0, 2], [76, 3, 2], [79, 6, 2], [76, 8, 4], [74, 14, 1]],
      [[75, 0, 2], [72, 3, 2], [75, 6, 2], [79, 8, 2], [75, 11, 1], [74, 12, 1], [72, 13, 3]],
    ]), { volume: 70 }),
    layer('strings', green, bars([[[66, 0, 15], [75, 0, 15]], [[67, 0, 15], [74, 0, 15]], [[67, 0, 15], [76, 0, 15]], [[67, 0, 15], [75, 0, 15]]]), { volume: 52 }),
    layer('bass', purple, bars([
      [[35, 0, 4], [35, 6, 2], [42, 10, 2], [35, 13, 2]],
      [[31, 0, 4], [31, 6, 2], [38, 10, 2], [31, 13, 2]],
      [[36, 0, 4], [36, 6, 2], [43, 10, 2], [36, 13, 2]],
      [[36, 0, 4], [36, 6, 2], [43, 10, 2], [39, 13, 2]],
    ]), { volume: 84 }),
    layer('drums', red, [
      ...hits(0, [0, 7, 10], 4), ...hits(1, [4, 12], 4), ...hits(4, [0, 2, 4, 6, 8, 10, 12], 4),
      ...hits(5, [14], 4), [6, 0, 1], [2, 60, 1], [3, 61, 1], [3, 63, 1],
    ], { open: true, volume: 82 }),
  ],
})

const later = (p: Omit<Project, 'chords'>): Project => ({ ...p, chords: [] })

export const sampleProjects = (): Project[] => [
  exampleProject(),
  later({
    id: 'paper-boats', name: 'Paper boats', bpm: 74, bars: 4, edited: 'Edited yesterday',
    layers: [
      layer('guitar', green, arp([[52, 59, 64, 67], [50, 57, 62, 66], [48, 55, 60, 64], [50, 57, 62, 69]], 2, 1, [0, 1, 2, 3, 2, 1]), { open: true }),
      layer('flute', pink, bars([[[76, 0, 6], [79, 8, 3], [78, 12, 3]], [[74, 0, 10]], [[72, 0, 4], [74, 5, 2], [76, 8, 7]], [[74, 0, 12]]])),
      layer('maracas', orange, hits(0, [2, 6, 10, 14], 4)),
    ],
  }),
  later({
    id: 'night-bus', name: 'Night bus', bpm: 118, bars: 2, edited: 'Edited Monday',
    layers: [
      layer('synth', purple, comp([[57, 60, 64, 67], [53, 57, 60, 64]], [[2, 1], [5, 2], [10, 1], [13, 2]]), { open: true }),
      layer('bass', blue, bars([[[33, 0, 1], [33, 2, 1], [45, 4, 1], [33, 6, 2], [33, 10, 1], [40, 12, 2]], [[29, 0, 1], [29, 2, 1], [41, 4, 1], [29, 6, 2], [36, 12, 3]]])),
      layer('drums', yellow, [...hits(0, [0, 4, 8, 12], 2), ...hits(2, [4, 12], 2), ...hits(4, [2, 6, 10, 14], 2)]),
    ],
  }),
  later({
    id: 'staircase', name: 'Staircase', bpm: 104, bars: 2, edited: '14 December',
    layers: [
      layer('bells', yellow, Array.from({ length: 16 }, (_, i): N => [72 + [0, 2, 4, 5, 7, 9, 11, 12, 14, 12, 11, 9, 7, 5, 4, 2][i], i * 2, 2]), { open: true }),
      layer('trumpet', red, [[60, 0, 7], [64, 8, 7], [67, 16, 7], [64, 24, 7]]),
      layer('bongos', green, [...hits(0, [0, 6, 8], 2), ...hits(2, [3, 11, 14], 2)]),
    ],
  }),
  later({
    id: 'kitchen-radio', name: 'Kitchen radio', bpm: 88, bars: 4, edited: '9 December',
    layers: [
      layer('piano', aqua, comp([[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], [[0, 3], [6, 2], [12, 2]]), { open: true }),
      layer('trumpet', orange, bars([[[72, 4, 2], [74, 7, 1], [76, 9, 5]], [[76, 4, 2], [72, 8, 6]], [[69, 4, 3], [72, 8, 2], [74, 11, 4]], [[71, 2, 8]]])),
      layer('drums', green, [...hits(0, [0, 9], 4), ...hits(1, [4, 12], 4)]),
    ],
  }),
  later({
    id: 'first-try', name: 'First try', bpm: 120, bars: 1, edited: '2 December',
    layers: [layer('marimba', aqua, [[72, 0, 2], [76, 3, 2], [79, 6, 2], [76, 9, 2], [84, 12, 3]], { open: true, low: 72 })],
  }),
]

export const blankProject = (n: number): Project => ({
  id: `new-${n}`, name: n > 1 ? `Untitled ${n}` : 'Untitled', bpm: 100, bars: 4, chords: [], layers: [], edited: 'Edited just now',
})
