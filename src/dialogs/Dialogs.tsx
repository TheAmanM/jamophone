import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useApp } from '../app-state'
import {
  COLORS,
  INSTRUMENTS,
  instrumentOf,
  makeLayer,
  nextColor,
  type Family,
  type InstrumentId,
  type Layer,
  type Project,
  type Sound,
} from '../model'
import { attackTime, releaseTime } from '../audio/envelope'
import { pitchedPreset } from '../audio/pitched-presets'
import { keycaps, keysFor, type ShortcutId } from '../shortcuts'
import { useOutputs } from '../audio/output'
import { Illustration } from '../components/Illustration'
import { Dialog, Keycap, Range, Segmented, Switch, vars } from '../components/ui'
import { ExportDialog } from './ExportDialog'

export function Dialogs() {
  const { route, go, projects, project, closeDialog, settings, setSettings } = useApp()
  const open = route.dialog,
    inEditor = route.screen === 'editor' && projects.length > 0
  // Keep watching the chosen output after the sheet closes, so unplugging
  // it also returns an active transport to the system default.
  const outputs = useOutputs(open === 'settings' || !!settings.output)
  useEffect(() => {
    if (settings.output && outputs && !outputs.some((d) => d.deviceId === settings.output))
      setSettings({ output: '' })
  }, [outputs, settings.output, setSettings])
  const target = projects.find((p) => p.id === route.arg)
  const layer = inEditor ? project.layers.find((l) => l.id === route.arg) : undefined
  const dialog =
    open === 'settings' ? (
      <AppSettings onClose={closeDialog} outputs={outputs ?? []} />
    ) : open === 'shortcuts' ? (
      <Shortcuts
        layer={inEditor ? project.layers.find((l) => l.id === route.layer) : undefined}
        onClose={closeDialog}
      />
    ) : open === 'add-instrument' && inEditor ? (
      <AddInstrument onClose={closeDialog} />
    ) : open === 'sound' && layer ? (
      <SoundSettings layer={layer} onClose={closeDialog} />
    ) : open === 'export' && target ? (
      <ExportDialog key={target.id} project={target} onClose={closeDialog} />
    ) : open === 'rename' && target ? (
      <Rename key={target.id} p={target} onClose={closeDialog} />
    ) : open === 'delete' && target ? (
      <Delete p={target} onClose={closeDialog} />
    ) : null

  /* An address can name something that is gone, such as after a refresh. */
  const stale = !!open && !dialog
  useEffect(() => {
    if (stale) go(route.base, true)
  }, [stale, route.base, go])
  return dialog
}

type Close = { onClose: () => void }

const familyColors: Record<Family, string> = {
  Keys: COLORS[0].hex,
  Strings: COLORS[1].hex,
  Wind: COLORS[2].hex,
  Drums: COLORS[3].hex,
}

function AddInstrument({ onClose }: Close) {
  const { project, setLayers, checkpoint } = useApp()
  const [family, setFamily] = useState<Family | 'All'>('All')
  const [picked, setPicked] = useState<InstrumentId>(INSTRUMENTS[0].id)
  const color = nextColor(project.layers)
  const shown = INSTRUMENTS.filter((i) => family === 'All' || i.family === family)
  const pick = instrumentOf(picked)

  const add = () => {
    checkpoint()
    const twins = project.layers.filter((l) => l.instrument === picked).length
    setLayers((ls) => [
      ...ls,
      makeLayer(picked, color, { name: twins ? `${pick.name} ${twins + 1}` : pick.name }),
    ])
    onClose()
  }

  return (
    <Dialog
      title="Add instrument"
      onClose={onClose}
      size="wide"
      footer={
        <>
          <p className="m-0 min-w-0">
            {pick.sounds.length} sounds: {pick.sounds.join(', ').toLowerCase()}
          </p>
          <button
            type="button"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground select-none hover:enabled:bg-primary/90 disabled:cursor-default disabled:opacity-40"
            onClick={add}
          >
            Add {pick.name.toLowerCase()}
          </button>
        </>
      }
    >
      <Segmented
        label="Instrument family"
        value={family}
        onChange={(f) => {
          setFamily(f)
          if (f !== 'All') setPicked(INSTRUMENTS.find((i) => i.family === f)!.id)
        }}
        options={(['All', 'Keys', 'Strings', 'Wind', 'Drums'] as const).map((v) => ({
          value: v,
          label: v,
          color: v === 'All' ? undefined : familyColors[v],
        }))}
      />
      <fieldset
        data-ui="picker"
        className="m-0 mt-3.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 min-h-96 min-w-0 list-none content-start gap-1.5 border-0 p-0"
      >
        <legend className="sr-only">Instrument</legend>
        {shown.map((i) => (
          <label
            className="group relative grid h-40 cursor-pointer content-end justify-items-center rounded-xl px-2 py-3 text-center hover:bg-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-focus-visible:outline-solid"
            key={i.id}
            style={vars({
              '--c': familyColors[i.family],
              ...(i.id === picked
                ? {
                    background: 'color-mix(in srgb, var(--c) 15%, var(--color-background))',
                    boxShadow: 'inset 0 0 0 2px var(--c)',
                  }
                : {}),
            })}
            onDoubleClick={add}
          >
            <input
              className="absolute top-0 right-0 bottom-0 left-0 m-0 size-full cursor-pointer opacity-0 select-text"
              type="radio"
              name="instrument"
              checked={i.id === picked}
              onChange={() => setPicked(i.id)}
            />
            <Illustration
              className="mb-2 origin-bottom transition-transform duration-160 group-hover:-translate-y-1 group-hover:-rotate-3"
              id={i.id}
              size={68}
            />
            <strong className="text-sm font-medium">{i.name}</strong>
            <small className="text-muted-foreground">{i.about}</small>
          </label>
        ))}
      </fieldset>
    </Dialog>
  )
}

function fadeText(layer: Layer, value: number, attack: boolean) {
  if (instrumentOf(layer.instrument).hits) return value + '%'
  const { envelope } = pitchedPreset(layer)
  const seconds = attack ? attackTime(value, envelope[0]) : releaseTime(value, envelope[3])
  return seconds < 0.1 ? Math.round(seconds * 1000) + ' ms' : seconds.toFixed(2) + ' s'
}

const KNOBS: {
  key: keyof Omit<Sound, 'preset'>
  label: string
  min?: number
  text: (n: number, layer: Layer) => string
}[] = [
  { key: 'tone', label: 'Tone', text: (n) => (n < 35 ? 'Dark' : n > 65 ? 'Bright' : 'Natural') },
  { key: 'attack', label: 'Fade in', text: (n, l) => fadeText(l, n, true) },
  { key: 'release', label: 'Fade out', text: (n, l) => fadeText(l, n, false) },
  { key: 'space', label: 'Room', text: (n) => (n === 0 ? 'Dry' : `${n}%`) },
  {
    key: 'pan',
    label: 'Left / right',
    min: -100,
    text: (n) => (n === 0 ? 'Center' : `${Math.abs(n)}% ${n < 0 ? 'left' : 'right'}`),
  },
]

function SoundSettings({ layer, onClose }: Close & { layer: Layer }) {
  const { patchLayer, project } = useApp()
  const inst = instrumentOf(layer.instrument)
  const set = (s: Partial<Sound>) => patchLayer(layer.id, { sound: { ...layer.sound, ...s } })
  const { attack, release } = layer.sound
  const a = 8 + attack * 0.9,
    r = 292 - release * 1.1
  return (
    <Dialog
      className="my-4 mr-4 ml-auto w-96"
      title={`${layer.name} sound`}
      onClose={onClose}
      size="side"
      style={vars({ '--c': layer.color })}
      footer={
        <button
          type="button"
          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground select-none hover:enabled:bg-primary/90 disabled:cursor-default disabled:opacity-40"
          onClick={onClose}
        >
          Done
        </button>
      }
    >
      <div className="mb-5 flex items-center gap-5 border-0 border-b border-solid border-border px-0 pt-1.5 pb-4">
        <Illustration id={layer.instrument} size={104} />
        <svg
          className="min-w-0 flex-1 h-20"
          viewBox="0 0 300 74"
          role="img"
          aria-label="How a note fades in and out"
          preserveAspectRatio="none"
        >
          <path
            d={`M8 70 Q${a - (a - 8) * 0.4} 12 ${a} 10 L${r} 18 Q${r + (292 - r) * 0.25} 66 292 70Z`}
            fill="var(--c)"
            stroke="var(--c)"
            strokeWidth="6"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <fieldset className="m-0 flex min-w-0 list-none flex-wrap gap-2 border-0 p-0">
        <legend className="float-left mb-2 w-full p-0 font-medium">Sound</legend>
        {inst.sounds.map((s) => (
          <label className="group relative cursor-pointer" key={s}>
            <input
              className="peer absolute top-0 right-0 bottom-0 left-0 m-0 size-full cursor-pointer opacity-0 select-text"
              type="radio"
              name="preset"
              checked={layer.sound.preset === s}
              onChange={() => set({ preset: s })}
            />
            <span className="block rounded-lg px-3.5 py-1.5 inset-ring inset-ring-input group-hover:bg-accent peer-checked:bg-primary peer-checked:text-primary-foreground peer-checked:inset-ring-0 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-ring peer-focus-visible:outline-solid">
              {s}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="m-0 mx-0 mt-5 mb-3.5 flex min-w-0 list-none flex-wrap gap-2 border-0 p-0">
        <legend className="float-left mb-2 w-full p-0 font-medium">Layer color</legend>
        {COLORS.map((c) => {
          const user = project.layers.find((l) => l.color === c.hex && l.id !== layer.id)
          return (
            <label
              className="relative grid h-8 w-9 cursor-pointer place-items-center rounded-md text-foreground has-checked:ring-2 has-checked:ring-4 has-checked:ring-background has-checked:ring-foreground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-focus-visible:outline-solid has-disabled:cursor-default has-disabled:opacity-25"
              key={c.hex}
              style={{ background: c.hex }}
              data-tip={user ? `${c.name}, used by ${user.name}` : c.name}
            >
              <input
                className="absolute top-0 right-0 bottom-0 left-0 m-0 size-full cursor-pointer opacity-0 select-text"
                type="radio"
                name="color"
                aria-label={c.name}
                disabled={!!user}
                checked={layer.color === c.hex}
                onChange={() => patchLayer(layer.id, { color: c.hex })}
              />
              {layer.color === c.hex && <Check size={18} aria-hidden />}
            </label>
          )
        })}
      </fieldset>
      <div>
        <div className="flex h-10 items-center gap-3">
          <span className="w-20 flex-none">Volume</span>
          <Range
            label="Volume"
            value={layer.volume}
            onChange={(volume) => patchLayer(layer.id, { volume })}
          />
          <output className="w-20 flex-none text-right text-xs whitespace-nowrap text-muted-foreground">
            {layer.volume}%
          </output>
        </div>
        {KNOBS.map((k) => {
          const v = layer.sound[k.key],
            text = k.text(v, layer)
          return (
            <div className="flex h-10 items-center gap-3" key={k.key}>
              <span className="w-20 flex-none">{k.label}</span>
              <Range
                label={k.label}
                min={k.min}
                value={v}
                text={text}
                onChange={(n) => set({ [k.key]: n })}
              />
              <output className="w-20 flex-none text-right text-xs whitespace-nowrap text-muted-foreground">
                {text}
              </output>
            </div>
          )
        })}
      </div>
    </Dialog>
  )
}

function AppSettings({ onClose, outputs }: Close & { outputs: MediaDeviceInfo[] }) {
  const { settings: s, setSettings: set, openDialog } = useApp()
  return (
    <Dialog
      title="Settings"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="cursor-pointer rounded-md border-0 bg-background/0 px-2 py-1.5 font-medium text-muted-foreground select-none hover:enabled:bg-accent hover:enabled:text-accent-foreground disabled:cursor-default disabled:opacity-40"
            onClick={() => openDialog('shortcuts')}
          >
            Keyboard shortcuts
          </button>
          <button
            type="button"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground select-none hover:enabled:bg-primary/90 disabled:cursor-default disabled:opacity-40"
            onClick={onClose}
          >
            Done
          </button>
        </>
      }
    >
      <section className="not-first:mt-5 not-first:border-0 not-first:border-t not-first:border-solid not-first:border-border not-first:pt-5">
        <h3 className="m-0 min-w-0 font-sans text-base leading-snug font-semibold">Editor</h3>
        <Switch
          label="Follow the playhead"
          hint="Scrolls along when zoomed in"
          checked={s.follow}
          onChange={(follow) => set({ follow })}
        />
        <Switch
          label="Name every key"
          hint="Otherwise only the Cs are named"
          checked={s.allNoteNames}
          onChange={(allNoteNames) => set({ allNoteNames })}
        />
        <Switch label="Instruments hop as they play" checked={s.hop} onChange={(hop) => set({ hop })} />
        <Switch
          label="Show keyboard shortcut hints"
          checked={s.shortcutHints}
          onChange={(shortcutHints) => set({ shortcutHints })}
        />
      </section>
      <section className="not-first:mt-5 not-first:border-0 not-first:border-t not-first:border-solid not-first:border-border not-first:pt-5">
        <h3 className="m-0 min-w-0 font-sans text-base leading-snug font-semibold">Sound</h3>
        <div className="flex min-h-12 items-center justify-between gap-5">
          <span>Master volume</span>
          <div data-zoom="" className="flex items-center justify-end gap-1">
            <Range
              label="Master volume"
              value={s.master}
              text={`${s.master}%`}
              onChange={(master) => set({ master })}
            />
            <output>{s.master}%</output>
          </div>
        </div>
        <Switch label="Hear notes as I draw" checked={s.preview} onChange={(preview) => set({ preview })} />
        <label className="flex min-h-12 items-center justify-between gap-5">
          <span>Play through</span>
          <select
            className="h-9 rounded-lg border border-solid border-input bg-background px-2.5 py-0"
            style={{ maxWidth: '60%' }}
            disabled={!outputs.length}
            value={s.output}
            onChange={(e) => set({ output: e.target.value })}
          >
            <option value="">System default</option>
            {outputs.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label}
              </option>
            ))}
          </select>
        </label>
        <Switch label="Metronome" checked={s.metronome} onChange={(metronome) => set({ metronome })} />
        <Switch label="Count in for one bar" checked={s.countIn} onChange={(countIn) => set({ countIn })} />
      </section>
    </Dialog>
  )
}

/** Rows list shortcuts, or spell out keys that only make sense as a group. */
const HELP: { title: string; arrangement?: boolean; rows: [string, ShortcutId[] | string][] }[] = [
  {
    title: 'Playing',
    rows: [
      ['Play or pause', ['play']],
      ['Back to the start', ['rewind']],
      ['Mute the layer', ['mute']],
      ['Solo the layer', ['solo']],
    ],
  },
  {
    title: 'Playing by hand',
    rows: [
      ['Shift the octave', ['octaveDown', 'octaveUp']],
      ['Record or stop and keep', ['record']],
      ['Cancel recording', ['back']],
      ['Capture what you played', ['capture']],
      ['Show or hide the keys', ['deck']],
    ],
  },
  {
    title: 'Arrangement',
    arrangement: true,
    rows: [
      ['Choose a layer', ['previousRow', 'nextRow']],
      ['Open its notes', ['openLayer']],
      ['Move it up or down', ['moveUp', 'moveDown']],
      ['Add instrument', ['addInstrument']],
    ],
  },
  {
    title: 'Drawing notes',
    rows: [
      ['Draw', ['draw']],
      ['Select', ['select']],
      ['Erase', ['erase']],
      ['Quarter, eighth or sixteenth', ['quarter', 'eighth', 'sixteenth']],
      ['Ghost notes', ['ghosts']],
    ],
  },
  {
    title: 'In a layer',
    rows: [
      ['Back to the arrangement', ['back']],
      ['Previous or next instrument', ['previousLayer', 'nextLayer']],
      ['Play one layer or all', ['scope']],
      ['Instrument sound', ['sound']],
      ['Settings', ['settings']],
    ],
  },
  {
    title: 'Tempo and loop, in a layer',
    rows: [
      ['Slower or faster', ['slower', 'faster']],
      ['Type a tempo', ['tempo']],
      ['One bar shorter or longer', ['shorter', 'longer']],
    ],
  },
  {
    title: 'Selected notes',
    rows: [
      ['Select every note', ['selectAll']],
      ['Move', 'arrows'],
      ['Copy', ['copy']],
      ['Paste at cursor', ['paste']],
      ['Duplicate', ['duplicate']],
      ['Delete', ['remove']],
      ['Deselect or cancel drag', ['back']],
    ],
  },
  {
    title: 'Resize one note',
    rows: [
      ['Move the start', 'alt shift ←/→'],
      ['Move the end', 'shift ←/→'],
    ],
  },
  {
    title: 'Anywhere',
    rows: [
      ['Undo', ['undo']],
      ['Redo', ['redo']],
    ],
  },
  {
    title: 'View',
    rows: [
      ['Zoom in or out', ['zoomIn', 'zoomOut']],
      ['Fit the loop', ['zoomFit']],
      ['This list', ['help']],
    ],
  },
]

function Shortcuts({ layer, onClose }: Close & { layer?: Layer }) {
  /* Shared modifiers are shown once: Alt ↑ ↓. */
  const caps = (keys: ShortcutId[] | string, open?: Layer) => [
    ...new Set(typeof keys === 'string' ? keycaps(keys) : keys.flatMap((id) => keycaps(keysFor(id, open)))),
  ]
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} size="wide">
      <div data-ui="shortcuts" className="grid md:grid-cols-2 gap-x-12 gap-y-5">
        {HELP.map(({ title, arrangement, rows }) => (
          <section key={title}>
            <h3 className="m-0 min-w-0 font-sans text-base leading-snug font-semibold">{title}</h3>
            <dl className="m-0 min-w-0">
              {rows.map(([what, keys]) => (
                <div className="flex min-h-8 items-center justify-between" key={what}>
                  <dt>{what}</dt>
                  <dd className="m-0 flex min-w-0 gap-1">
                    {caps(keys, arrangement ? undefined : layer).map((k) => (
                      <Keycap key={k}>{k}</Keycap>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="m-0 mt-5 min-w-0 text-muted-foreground">
        In a layer, letters play even with the keyboard hidden. Hold Shift for any shortcut whose letter plays
        a note. Shift+D draws.
      </p>
      <p className="m-0 mt-5 min-w-0 text-muted-foreground">
        Use the arrows to move the cursor. Press Enter to draw, select or erase with the active tool. Drag
        either edge of a pitched note to resize it. In Draw mode, Shift-click or press Shift+Enter inside a
        note to split it. Repeat to join it. In Select mode, click an empty step to place the paste cursor.
      </p>
    </Dialog>
  )
}

function Rename({ p, onClose }: Close & { p: Project }) {
  const { patchProject } = useApp()
  const [name, setName] = useState(p.name)
  return (
    <Dialog
      className="w-96"
      title="Rename project"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-background px-4 py-0 font-medium whitespace-nowrap text-foreground inset-ring inset-ring-input select-none hover:enabled:bg-accent disabled:cursor-default disabled:opacity-40"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="rename"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-primary px-4 py-0 font-medium whitespace-nowrap text-primary-foreground select-none hover:enabled:bg-primary/90 disabled:cursor-default disabled:opacity-40"
            disabled={!name.trim()}
          >
            Rename
          </button>
        </>
      }
    >
      <form
        id="rename"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          patchProject(p.id, { name: name.trim() })
          onClose()
        }}
      >
        <label className="grid gap-2">
          <span>Project name</span>
          <input
            className="h-11 rounded-lg border border-solid border-input px-3 py-0 text-base select-text"
            autoFocus
            value={name}
            maxLength={40}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </form>
    </Dialog>
  )
}

function Delete({ p, onClose }: Close & { p: Project }) {
  const { deleteProject, leaveTo } = useApp()
  return (
    <Dialog
      className="w-96"
      title={`Delete “${p.name}”?`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-background px-4 py-0 font-medium whitespace-nowrap text-foreground inset-ring inset-ring-input select-none hover:enabled:bg-accent disabled:cursor-default disabled:opacity-40"
            onClick={onClose}
          >
            Keep it
          </button>
          <button
            type="button"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-destructive px-4 py-0 font-medium whitespace-nowrap text-destructive-foreground select-none hover:bg-destructive/90 hover:enabled:bg-accent disabled:cursor-default disabled:opacity-40"
            onClick={() => {
              deleteProject(p.id)
              leaveTo('projects')
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p className="m-0 min-w-0">
        Its {p.layers.length} {p.layers.length === 1 ? 'layer' : 'layers'} and all the notes go with it.
      </p>
    </Dialog>
  )
}
