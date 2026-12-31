import { COLORS, type InstrumentId } from './model'

/*
 * The opening picture. Cells are counted from the middle of the screen, so a bigger
 * window uncovers more of the same pattern instead of stretching or reshuffling it.
 */
type Run = { r: number; c: number; len: number }
type Stage = {
  cell: number
  /** Space kept free around the words, and how far past it notes take to reach full strength, in cells. */
  clear: [x: number, y: number]
  ramp: [x: number, y: number]
  /** Color strength and blur, in px, of a note right beside the words. */
  faintest: number
  blur: number
  /** Cells between instruments. */
  spread: number
}
export type Layout = { width: number; height: number; textWidth: number; textHeight: number }

const DESKTOP: Stage = { cell: 60, clear: [0.8, 0.5], ramp: [6.8, 4.2], faintest: 0.08, blur: 9, spread: 4.5 }
const TABLET: Stage = { cell: 52, clear: [0.6, 0.5], ramp: [4.8, 4.8], faintest: 0.12, blur: 5, spread: 4.5 }
const PHONE: Stage = { cell: 44, clear: [0.3, 0.3], ramp: [2.6, 2.6], faintest: 0.2, blur: 0, spread: 3.5 }
export const stageFor = ({ width, height }: Pick<Layout, 'width' | 'height'>) => (width <= 700 || height <= 520 ? PHONE : width < 1100 ? TABLET : DESKTOP)

const ROW_COLORS = [0, 3, 0, 2, 5, 1, 4, 0, 5, 2, 1, 4, 3, 4, 1, 0, 2]
const colorIndex = (r: number) => ROW_COLORS[(((r + 8) % 17) + 17) % 17]
export const rowColor = (r: number) => COLORS[colorIndex(r)].hex
/* Instruments that match each row color. */
const PLAYERS: Record<number, InstrumentId[]> = { 0: ['trumpet'], 1: ['guitar'], 2: ['piano'], 4: ['drums', 'bells'], 5: ['marimba'] }

const ROWS = 40, COLS = 80
export const keyOf = (r: number, c: number) => (r + 500) * 1000 + c + 500

/* Seeded, so the picture is the same on every visit. */
function random(seed: number) {
  let a = Math.imul(seed, 2654435761)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FIELD: (Run & { order: number })[] = []
for (let r = -ROWS; r < ROWS; r++) {
  const next = random(r + 977)
  const pick = (from: number[]) => from[Math.floor(next() * from.length)]
  let c = -COLS - Math.floor(next() * 5)
  while (c < COLS) {
    const len = pick([1, 1, 2, 2, 2, 3, 3, 4])
    FIELD.push({ r, c, len, order: next() })
    c += len + pick([1, 2, 2, 3, 3, 4, 5, 6])
  }
}

/** 0 at the edge of the clear space, 1 where notes are at full strength, below 0 behind the words. */
function distance({ r, c, len }: Run, { textWidth, textHeight }: Layout, { cell, clear, ramp }: Stage) {
  const halfW = textWidth / 2 / cell + clear[0], halfH = textHeight / 2 / cell + clear[1]
  const x = Math.max(c - halfW, -halfW - c - len) / ramp[0]
  const y = Math.max(r - halfH, -halfH - r - 1) / ramp[1]
  return x < 0 && y < 0 ? Math.max(x, y) : Math.hypot(Math.max(0, x), Math.max(0, y))
}

/** The notes and instruments that fit this screen before anyone draws on it. */
export function compose(layout: Layout) {
  const stage = stageFor(layout)
  const right = layout.width / 2 / stage.cell, bottom = layout.height / 2 / stage.cell
  const notes = FIELD.filter((n) => n.c + n.len > -right && n.c < right && n.r + 1 > -bottom && n.r < bottom && distance(n, layout, stage) > 0)
  const removed = new Set<Run>()
  const players: { r: number; c: number; id: InstrumentId; on: Run }[] = []

  /* Instruments stand on a note, and a note in that spot makes room. One of each first, then repeats where there is space. */
  const order = [...notes].sort((a, b) => a.order - b.order)
  for (const repeats of [false, true]) {
    for (const on of order) {
      for (const id of PLAYERS[colorIndex(on.r)] ?? []) {
        const r = on.r - 1, c = on.c + (on.len > 2 ? 1 : 0)
        if (on.len < 2 || removed.has(on) || distance({ r, c, len: 1 }, layout, stage) < 0.6) continue
        if (c < 0.2 - right || c + 1.2 > right || r < 0.1 - bottom || on.r + 0.6 > bottom) continue
        if (players.some((p) => p.on === on || Math.hypot(p.c - c, p.r - r) < (p.id !== id ? stage.spread : repeats ? 12 : Infinity))) continue
        const above = notes.find((n) => n.r === r && n.c <= c && n.c + n.len > c)
        if (above && (repeats || players.some((p) => p.on === above))) continue
        if (above) removed.add(above)
        players.push({ r, c, id, on })
      }
    }
  }
  const cells = new Set(notes.flatMap((n) => (removed.has(n) ? [] : Array.from({ length: n.len }, (_, i) => keyOf(n.r, n.c + i)))))
  return { cells, players }
}

export function toRuns(cells: Iterable<number>) {
  const runs: Run[] = []
  let prev = -9
  for (const k of [...cells].sort((a, b) => a - b)) {
    if (k === prev + 1) runs[runs.length - 1].len++
    else runs.push({ r: Math.floor(k / 1000) - 500, c: (k % 1000) - 500, len: 1 })
    prev = k
  }
  return runs
}

/** Notes get paler and softer the closer they are to the words. */
export function noteLook(run: Run, layout: Layout) {
  const stage = stageFor(layout), color = rowColor(run.r)
  const near = (n: Run) => Math.min(1, Math.max(0, distance(n, layout, stage)))
  const tints = Array.from({ length: run.len + 1 }, (_, i) => {
    const t = near({ r: run.r, c: run.c + i, len: 0 })
    const strength = stage.faintest + (1 - stage.faintest) * t * t * (3 - 2 * t)
    return `color-mix(in srgb, ${color} ${Math.round(strength * 100)}%, #fff)`
  })
  const blur = stage.blur * (1 - near(run)) ** 1.4
  return {
    background: new Set(tints).size === 1 ? tints[0] : `linear-gradient(to right, ${tints.join(', ')})`,
    filter: blur > 0.25 ? `blur(${blur.toFixed(1)}px)` : undefined,
  }
}
