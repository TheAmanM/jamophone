import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppContext, defaultSettings, useRoute, type AppState } from './app-state'
import { EXAMPLE_ID, blankProject, sampleProjects } from './sample'
import { uid, type Layer, type Project } from './model'
import { Welcome } from './Welcome'
import { Projects } from './Projects'
import { Editor } from './Editor'
import { Dialogs } from './Dialogs'

interface Toast { text: string; action?: { label: string; run: () => void } }
interface History { past: Layer[][]; future: Layer[][] }
const NO_HISTORY: History = { past: [], future: [] }

/** Undo brings back notes and layers, but leaves the mix and view as they are now. */
const restore = (saved: Layer[], now: Layer[]) => saved.map((s) => {
  const n = now.find((l) => l.id === s.id)
  return n ? { ...n, cells: s.cells } : s
})

export function App() {
  const { route, go, leaveTo } = useRoute()
  const [projects, setProjects] = useState<Project[]>(sampleProjects)
  const [currentId, setCurrentId] = useState(EXAMPLE_ID)
  const [history, setHistory] = useState<History>(NO_HISTORY)
  const [settings, set] = useState(defaultSettings)
  const [note, setNote] = useState<Toast | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const made = useRef(0)

  /* A layer's address also says which project it lives in. */
  const project = projects.find((p) => p.layers.some((l) => l.id === route.layer)) ?? projects.find((p) => p.id === currentId) ?? projects[0]
  if (project.id !== currentId) { setCurrentId(project.id); setHistory(NO_HISTORY) }
  const patchProject = useCallback((id: string, patch: Partial<Project>) =>
    setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch, edited: 'Edited just now' } : p))), [])
  const setLayers = useCallback((fn: (l: Layer[]) => Layer[]) =>
    setProjects((ps) => ps.map((p) => (p.id === project.id ? { ...p, layers: fn(p.layers) } : p))), [project.id])
  const toast = useCallback((text: string, action?: Toast['action']) => setNote({ text, action }), [])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 5000)
    return () => clearTimeout(t)
  }, [note])

  const openProject = (id: string) => { setCurrentId(id); setHistory(NO_HISTORY); go('editor') }

  const state: AppState = {
    route, go, leaveTo, closeDialog: () => leaveTo(route.base),
    openDialog: (name, arg) => go([route.base, name, arg].filter(Boolean).join('/'), !!route.dialog),
    projects, project, patchProject, openProject, setLayers, toast, settings,
    newProject: () => {
      const p = blankProject(++made.current)
      setProjects((ps) => [p, ...ps])
      openProject(p.id)
    },
    duplicateProject: (id) => {
      const from = projects.find((p) => p.id === id)!
      const copy = { ...from, id: uid(), name: `${from.name} copy`, edited: 'Edited just now', layers: from.layers.map((l) => ({ ...l, id: `${l.instrument}-${uid()}` })) }
      setProjects((ps) => ps.flatMap((p) => (p.id === id ? [p, copy] : [p])))
      toast(`Duplicated “${from.name}”`)
    },
    deleteProject: (id) => {
      const at = projects.findIndex((p) => p.id === id), gone = projects[at]
      const rest = projects.filter((p) => p.id !== id)
      setProjects(rest.length ? rest : [blankProject(++made.current)])
      toast(`Deleted “${gone.name}”`, { label: 'Undo', run: () => setProjects((ps) => [...ps.slice(0, at), gone, ...ps.slice(at)]) })
    },
    openFile: () => file.current?.click(),
    patchLayer: (id, patch) => setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l))),
    checkpoint: () => setHistory((h) => ({ past: [...h.past.slice(-49), project.layers], future: [] })),
    undo: () => {
      const last = history.past.at(-1)
      if (!last) return
      setHistory({ past: history.past.slice(0, -1), future: [project.layers, ...history.future] })
      setLayers((now) => restore(last, now))
    },
    redo: () => {
      const [next, ...future] = history.future
      if (!next) return
      setHistory({ past: [...history.past, project.layers], future })
      setLayers((now) => restore(next, now))
    },
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    setSettings: (patch) => set((s) => ({ ...s, ...patch })),
  }

  const layerName = project.layers.find((l) => l.id === route.layer)?.name
  const title = useMemo(() => ({ welcome: 'Music Lab', projects: 'Projects, Music Lab', editor: `${layerName ? `${layerName}, ` : ''}${project.name}, Music Lab` })[route.screen], [route.screen, project.name, layerName])
  useEffect(() => { document.title = title }, [title])

  return (
    <AppContext.Provider value={state}>
      {route.screen === 'welcome' && <Welcome />}
      {route.screen === 'projects' && <Projects />}
      {route.screen === 'editor' && <Editor key={project.id} />}
      <Dialogs />
      <input ref={file} type="file" hidden accept=".musiclab,.mid,.midi" onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) toast(`This prototype can’t read files yet, so “${f.name}” wasn’t opened.`)
        e.target.value = ''
      }} />
      <div className="toast-area" role="status">
        {note && <div className="toast">{note.text}{note.action && <button type="button" onClick={() => { note.action!.run(); setNote(null) }}>{note.action.label}</button>}</div>}
      </div>
    </AppContext.Provider>
  )
}
