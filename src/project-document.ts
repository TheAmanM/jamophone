import {
  HIGHEST, INSTRUMENTS, LOWEST, MAX_BARS, MAX_BPM, MIN_BPM, STEPS_PER_BAR, pitchOf, stepOf,
  type Layer, type Project, type Sound,
} from './model'

type LayerDocument = Omit<Layer, 'cells' | 'retriggers'> & { cells: number[]; retriggers: number[] }

/** The same JSON-compatible value goes in IndexedDB and in editable backups. */
export interface ProjectDocument {
  version: 2
  project: Omit<Project, 'layers'> & { layers: LayerDocument[] }
}

export function encodeProject(project: Project): ProjectDocument {
  const layers = project.layers.map(({ cells, retriggers, ...layer }) => ({
    ...layer, cells: [...cells], retriggers: [...retriggers],
  }))
  return { version: 2, project: { ...project, layers } }
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid Jamophone project')
}

function record(value: unknown): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
}

function integer(value: unknown, min = 0, max = 100): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max)
  return value
}

function id(value: unknown): string {
  check(typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value))
  return value
}

function name(value: unknown): string {
  check(typeof value === 'string' && value.trim())
  return value
}

function sound(value: unknown, presets: string[]): Sound {
  record(value)
  const { preset, tone, attack, release, space, pan } = value
  check(typeof preset === 'string' && presets.includes(preset))
  return {
    preset, tone: integer(tone), attack: integer(attack), release: integer(release),
    space: integer(space), pan: integer(pan, -100),
  }
}

function cells(value: unknown, low: number, high: number): Set<number> {
  const steps = MAX_BARS * STEPS_PER_BAR
  check(Array.isArray(value) && value.length <= (high - low + 1) * steps)
  const result = new Set<number>()
  for (const c of value) {
    check(typeof c === 'number' && Number.isSafeInteger(c) && pitchOf(c) >= low && pitchOf(c) <= high && stepOf(c) < steps)
    result.add(c)
  }
  check(result.size === value.length)
  return result
}

function decodeLayer(value: unknown, version: number): Layer {
  record(value)
  const instrument = INSTRUMENTS.find((i) => i.id === value.instrument)
  check(instrument)
  const { mute, solo, color } = value
  check(typeof mute === 'boolean' && typeof solo === 'boolean')
  check(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
  const notes = instrument.hits ? cells(value.cells, 0, instrument.hits.length - 1) : cells(value.cells, LOWEST, HIGHEST)
  // Version 1 stored only filled cells. Adjacent pitched cells were always sustained.
  const retriggers = version === 1 ? new Set<number>() : cells(value.retriggers, LOWEST, HIGHEST)
  for (const c of retriggers) check(!instrument.hits && stepOf(c) > 0 && notes.has(c) && notes.has(c - 1))
  return {
    id: id(value.id), name: name(value.name), instrument: instrument.id, color, mute, solo,
    volume: integer(value.volume), sound: sound(value.sound, instrument.sounds), cells: notes, retriggers,
  }
}

export function decodeProject(document: unknown, options?: { checkLayers: (count: number) => void }): Project {
  record(document)
  const { version, project } = document
  if (version !== 1 && version !== 2) throw new Error('Unsupported Jamophone project version')
  record(project)
  check(Array.isArray(project.layers))
  options?.checkLayers(project.layers.length)
  const layers = project.layers.map((layer) => decodeLayer(layer, version))
  check(new Set(layers.map((layer) => layer.id)).size === layers.length)
  return {
    id: id(project.id), name: name(project.name), bpm: integer(project.bpm, MIN_BPM, MAX_BPM),
    bars: integer(project.bars, 1, MAX_BARS), layers,
    editedAt: project.editedAt === undefined ? undefined : integer(project.editedAt, 0, Number.MAX_SAFE_INTEGER),
  }
}
