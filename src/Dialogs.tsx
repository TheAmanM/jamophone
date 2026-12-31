import { useEffect, useState } from 'react'
import { Check, FileMusic, Music, Package, Volume2 } from 'lucide-react'
import { useApp } from './app-state'
import { COLORS, INSTRUMENTS, instrumentOf, makeLayer, nextColor, type Family, type InstrumentId, type Layer, type Project, type Sound } from './model'
import { Illustration } from './Illustration'
import { Dialog, Pattern, Range, Segmented, Switch, vars } from './ui'

export function Dialogs() {
  const { route, projects, project, closeDialog } = useApp()
  const target = projects.find((p) => p.id === route.arg) ?? project
  const layer = project.layers.find((l) => l.id === (route.arg ?? route.layer)) ?? project.layers[0]
  switch (route.dialog) {
    case 'add-instrument': return <AddInstrument onClose={closeDialog} />
    case 'sound': return layer ? <SoundSettings layer={layer} onClose={closeDialog} /> : <AddInstrument onClose={closeDialog} />
    case 'export': return <Export p={target} onClose={closeDialog} />
    case 'settings': return <AppSettings onClose={closeDialog} />
    case 'shortcuts': return <Shortcuts onClose={closeDialog} />
    case 'rename': return <Rename key={target.id} p={target} onClose={closeDialog} />
    case 'delete': return <Delete p={target} onClose={closeDialog} />
    default: return null
  }
}

type Close = { onClose: () => void }

function AddInstrument({ onClose }: Close) {
  const { project, setLayers, checkpoint } = useApp()
  const [family, setFamily] = useState<Family | 'All'>('All')
  const [picked, setPicked] = useState<InstrumentId>('synth')
  const color = nextColor(project.layers)
  const shown = INSTRUMENTS.filter((i) => family === 'All' || i.family === family)
  const pick = instrumentOf(picked)

  const add = () => {
    checkpoint()
    const twins = project.layers.filter((l) => l.instrument === picked).length
    setLayers((ls) => [...ls, makeLayer(picked, color, { name: twins ? `${pick.name} ${twins + 1}` : pick.name })])
    onClose()
  }

  return (
    <Dialog title="Add instrument" onClose={onClose} className="wide" style={vars({ '--c': color })}
      footer={<><p>{pick.sounds.length} sounds: {pick.sounds.join(', ').toLowerCase()}</p><button type="button" className="btn primary" onClick={add}>Add {pick.name.toLowerCase()}</button></>}>
      <Segmented label="Instrument family" value={family} onChange={(f) => { setFamily(f); if (f !== 'All') setPicked(INSTRUMENTS.find((i) => i.family === f)!.id) }}
        options={(['All', 'Keys', 'Strings', 'Wind', 'Drums'] as const).map((v) => ({ value: v, label: v }))} />
      <fieldset className="picker">
        <legend className="sr-only">Instrument</legend>
        {shown.map((i) => (
          <label key={i.id} onDoubleClick={add}>
            <input type="radio" name="instrument" checked={i.id === picked} onChange={() => setPicked(i.id)} />
            <Illustration id={i.id} size={68} /><strong>{i.name}</strong><small>{i.about}</small>
          </label>
        ))}
      </fieldset>
    </Dialog>
  )
}

const KNOBS: { key: keyof Omit<Sound, 'preset'>; label: string; min?: number; text: (n: number) => string }[] = [
  { key: 'tone', label: 'Tone', text: (n) => (n < 35 ? 'Dark' : n > 65 ? 'Bright' : 'Natural') },
  { key: 'attack', label: 'Fade in', text: (n) => `${(n * 0.02).toFixed(2)} s` },
  { key: 'release', label: 'Fade out', text: (n) => `${(n * 0.03).toFixed(2)} s` },
  { key: 'space', label: 'Room', text: (n) => (n === 0 ? 'Dry' : `${n}%`) },
  { key: 'pan', label: 'Left / right', min: -100, text: (n) => (n === 0 ? 'Center' : `${Math.abs(n)}% ${n < 0 ? 'left' : 'right'}`) },
]

function SoundSettings({ layer, onClose }: Close & { layer: Layer }) {
  const { patchLayer, project } = useApp()
  const inst = instrumentOf(layer.instrument)
  const set = (s: Partial<Sound>) => patchLayer(layer.id, { sound: { ...layer.sound, ...s } })
  const { attack, release } = layer.sound
  const a = 8 + attack * 0.9, r = 292 - release * 1.1
  return (
    <Dialog title={`${layer.name} sound`} onClose={onClose} className="side" style={vars({ '--c': layer.color })}
      footer={<button type="button" className="btn primary" onClick={onClose}>Done</button>}>
      <div className="sound-stage">
        <Illustration id={layer.instrument} size={104} />
        <svg viewBox="0 0 300 74" role="img" aria-label="How a note fades in and out" preserveAspectRatio="none">
          <path d={`M8 70 Q${a - (a - 8) * 0.4} 12 ${a} 10 L${r} 18 Q${r + (292 - r) * 0.25} 66 292 70Z`} fill="var(--c)" stroke="var(--c)" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      </div>
      <fieldset className="chips"><legend>Sound</legend>
        {inst.sounds.map((s) => <label key={s}><input type="radio" name="preset" checked={layer.sound.preset === s} onChange={() => set({ preset: s })} /><span>{s}</span></label>)}
      </fieldset>
      <fieldset className="swatches"><legend>Layer color</legend>
        {COLORS.map((c) => {
          const user = project.layers.find((l) => l.color === c.hex && l.id !== layer.id)
          return <label key={c.hex} style={{ background: c.hex }} data-tip={user ? `${c.name}, used by ${user.name}` : c.name}>
            <input type="radio" name="color" aria-label={c.name} disabled={!!user} checked={layer.color === c.hex} onChange={() => patchLayer(layer.id, { color: c.hex })} />
            {layer.color === c.hex && <Check size={18} aria-hidden />}</label>
        })}
      </fieldset>
      <div className="knobs">
        <div><span>Volume</span><Range label="Volume" value={layer.volume} onChange={(volume) => patchLayer(layer.id, { volume })} /><output>{layer.volume}%</output></div>
        {KNOBS.map((k) => {
          const v = layer.sound[k.key]
          return <div key={k.key}><span>{k.label}</span><Range label={k.label} min={k.min} value={v} text={k.text(v)} onChange={(n) => set({ [k.key]: n })} /><output>{k.text(v)}</output></div>
        })}
      </div>
    </Dialog>
  )
}

const FORMATS = [
  { id: 'WAV', about: 'Best quality audio', icon: Volume2 },
  { id: 'MP3', about: 'Small, easy to share', icon: Music },
  { id: 'MIDI', about: 'Notes for other music apps', icon: FileMusic },
  { id: 'Project', about: 'Open it again in Music Lab', icon: Package },
]

function Export({ p, onClose }: Close & { p: Project }) {
  const [format, setFormat] = useState('WAV')
  const [repeats, setRepeats] = useState(2)
  const [stems, setStems] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const busy = progress !== null && progress < 100, done = progress === 100
  const audio = format === 'WAV' || format === 'MP3'
  const seconds = Math.round((p.bars * 4 * 60 / p.bpm) * (audio ? repeats : 1))

  useEffect(() => {
    if (!busy) return
    const t = setTimeout(() => setProgress((n) => Math.min(100, (n ?? 0) + 5)), 70)
    return () => clearTimeout(t)
  }, [progress, busy])

  if (progress !== null) return (
    <Dialog title={done ? 'Export finished' : `Exporting ${p.name}`} onClose={onClose}
      footer={done ? <button type="button" className="btn primary" onClick={onClose}>Done</button> : <button type="button" className="btn" onClick={() => setProgress(null)}>Cancel export</button>}>
      <div className="export-run">
        <div className="export-pattern" style={vars({ '--p': `${progress}%` })}><Pattern layers={p.layers} bars={p.bars} /></div>
        <progress max={100} value={progress} aria-label="Export progress" />
        <p role="status">{done ? 'This is a preview of the export flow. No file was saved.' : `${progress}% mixed`}</p>
      </div>
    </Dialog>
  )

  return (
    <Dialog title={`Export ${p.name}`} onClose={onClose}
      footer={<><p>{seconds} seconds{stems && audio ? `, ${p.layers.length} files` : ''}</p><button type="button" className="btn primary" disabled={!p.layers.length} onClick={() => setProgress(0)}>Export {format === 'Project' ? 'project file' : format}</button></>}>
      <fieldset className="formats"><legend className="sr-only">File type</legend>
        {FORMATS.map((f) => <label key={f.id}><input type="radio" name="format" checked={format === f.id} onChange={() => setFormat(f.id)} /><f.icon size={20} aria-hidden /><span><strong>{f.id}</strong><small>{f.about}</small></span></label>)}
      </fieldset>
      {audio && <>
        <div className="setting"><span>Play the loop</span><Segmented label="Play the loop" value={repeats} onChange={setRepeats} options={[1, 2, 4, 8].map((n) => ({ value: n, label: n === 1 ? 'Once' : `${n} times` }))} /></div>
        <Switch label="One file per layer" hint="For mixing in another app" checked={stems} onChange={setStems} />
      </>}
      {!p.layers.length && <p className="notice">Add an instrument before exporting.</p>}
    </Dialog>
  )
}

function AppSettings({ onClose }: Close) {
  const { settings: s, setSettings: set, openDialog } = useApp()
  return (
    <Dialog title="Settings" onClose={onClose} footer={<><button type="button" className="text-btn" onClick={() => openDialog('shortcuts')}>Keyboard shortcuts</button><button type="button" className="btn primary" onClick={onClose}>Done</button></>}>
      <section className="settings"><h3>Sound</h3>
        <label className="setting"><span>Play through</span><select value={s.output} onChange={(e) => set({ output: e.target.value })}><option>System default</option><option>Headphones</option><option>Built-in speakers</option></select></label>
        <Switch label="Hear notes as I draw" checked={s.previewNotes} onChange={(previewNotes) => set({ previewNotes })} />
        <Switch label="Metronome" checked={s.metronome} onChange={(metronome) => set({ metronome })} />
        <Switch label="Count in for one bar" checked={s.countIn} onChange={(countIn) => set({ countIn })} />
      </section>
      <section className="settings"><h3>Editor</h3>
        <Switch label="Follow the playhead" hint="Scrolls along when zoomed in" checked={s.follow} onChange={(follow) => set({ follow })} />
        <Switch label="Name every key" hint="Otherwise only the Cs are named" checked={s.allNoteNames} onChange={(allNoteNames) => set({ allNoteNames })} />
        <Switch label="Chord names in the timeline" checked={s.chordNames} onChange={(chordNames) => set({ chordNames })} />
        <Switch label="Instruments hop as they play" checked={s.hop} onChange={(hop) => set({ hop })} />
      </section>
    </Dialog>
  )
}

const KEYS: [string, [string, string[]][]][] = [
  ['Playing', [['Play or pause', ['Space']], ['Back to the start', ['Home']], ['Mute the layer', ['M']], ['Solo the layer', ['S']], ['Play one layer or all', ['L']]]],
  ['Arrangement', [['Choose a layer', ['↑', '↓']], ['Open its notes', ['Enter']], ['Move it up or down', ['Alt', '↑', '↓']], ['Add instrument', ['A']]]],
  ['Drawing notes', [['Back to the arrangement', ['Esc']], ['Draw', ['D']], ['Select', ['V']], ['Erase', ['E']], ['Ghost notes', ['G']]]],
  ['Selected notes', [['Select every note', ['Ctrl', 'A']], ['Move', ['Arrow keys']], ['Delete', ['Delete']], ['Deselect', ['Esc']]]],
  ['Anywhere', [['Undo', ['Ctrl', 'Z']], ['Redo', ['Ctrl', 'Shift', 'Z']]]],
  ['View', [['Zoom in or out', ['+', '−']], ['Fit the loop', ['0']], ['This list', ['?']]]],
]

function Shortcuts({ onClose }: Close) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} className="wide">
      <div className="shortcuts">
        {KEYS.map(([group, list]) => <section key={group}><h3>{group}</h3><dl>{list.map(([what, keys]) => <div key={what}><dt>{what}</dt><dd>{keys.map((k) => <kbd key={k}>{k}</kbd>)}</dd></div>)}</dl></section>)}
      </div>
      <p className="notice">Click a layer to open it. To draw without a mouse, move around its grid with the arrow keys and press Enter to add or remove a note.</p>
    </Dialog>
  )
}

function Rename({ p, onClose }: Close & { p: Project }) {
  const { patchProject } = useApp()
  const [name, setName] = useState(p.name)
  return (
    <Dialog title="Rename project" onClose={onClose} className="small"
      footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" form="rename" className="btn primary" disabled={!name.trim()}>Rename</button></>}>
      <form id="rename" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; patchProject(p.id, { name: name.trim() }); onClose() }}>
        <label className="field"><span>Project name</span><input autoFocus value={name} maxLength={40} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} /></label>
      </form>
    </Dialog>
  )
}

function Delete({ p, onClose }: Close & { p: Project }) {
  const { deleteProject, leaveTo } = useApp()
  return (
    <Dialog title={`Delete “${p.name}”?`} onClose={onClose} className="small"
      footer={<><button type="button" className="btn" onClick={onClose}>Keep it</button><button type="button" className="btn danger" onClick={() => { deleteProject(p.id); leaveTo('projects') }}>Delete</button></>}>
      <p>Its {p.layers.length} {p.layers.length === 1 ? 'layer' : 'layers'} and all the notes go with it.</p>
    </Dialog>
  )
}
