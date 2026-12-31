import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppContext, useRoute, type AppState } from './app-state'
import { readLibrary, type Library } from './library'
import { useLibrary, usePreferences } from './use-persistence'
import { EXAMPLE, blankProject } from './sample'
import { uid, type Layer, type Project } from './model'
import { restoreLayers } from './notes'
import { Welcome } from './Welcome'
import { Projects } from './Projects'
import { Editor } from './Editor'
import { Dialogs } from './Dialogs'

interface Toast { text: string; action?: { label: string; run: () => void } }
interface History { past: Layer[][]; future: Layer[][] }
const NO_HISTORY: History = { past: [], future: [] }

export function App() {
  const [initial, setInitial] = useState<Library | null>()
  useEffect(() => {
    readLibrary().then(setInitial, () => setInitial(null))
  }, [])
  // Resolve layer links and dialogs only once their projects have loaded.
  if (initial === undefined) return <span className="sr-only" role="status">Opening projects…</span>
  return <Workspace initial={initial} />
}

function Workspace({ initial }: { initial: Library | null }) {
  const { route, go, leaveTo } = useRoute()
  const library = useLibrary(initial)
  const { projects, setProjects, currentId, setCurrentId } = library
  const [history, setHistory] = useState<History>(NO_HISTORY)
  const preferences = usePreferences()
  const { settings, set } = preferences
  const [note, setNote] = useState<Toast | null>(null)
  const made = useRef(0)

  /* A layer's address also says which project it lives in. */
  const project = projects.find((p) => p.layers.some((l) => l.id === route.layer)) ?? projects.find((p) => p.id === currentId) ?? projects[0] ?? EXAMPLE
  const selected = projects.length ? project.id : ''
  if (selected !== currentId) { setCurrentId(selected); setHistory(NO_HISTORY) }
  const screen = route.screen === 'editor' && !projects.length ? 'projects' : route.screen
  useEffect(() => { if (screen !== route.screen) go(screen, true) }, [screen, route.screen, go])

  const patchProject = useCallback((id: string, patch: Partial<Project>) =>
    setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch, editedAt: Date.now() } : p))), [])
  const setLayers = useCallback((fn: (l: Layer[]) => Layer[]) =>
    setProjects((ps) => ps.map((p) => (p.id === project.id ? { ...p, layers: fn(p.layers), editedAt: Date.now() } : p))), [project.id])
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
    saveStatus: library.failed ? 'Unsaved changes' : library.saving ? 'Saving…' : 'Saved in this browser',
    openExample: () => {
      // A failed read may be hiding an edited example. Keep temporary IDs distinct.
      const example = library.unavailable ? { ...EXAMPLE, id: uid(), layers: EXAMPLE.layers.map((l) => ({ ...l, id: `${l.instrument}-${uid()}` })) } : EXAMPLE
      if (!projects.some((p) => p.id === example.id)) setProjects((ps) => [...ps, example])
      openProject(example.id)
    },
    importProject: (p) => {
      setProjects((ps) => [p, ...ps])
      openProject(p.id)
    },
    newProject: () => {
      let p: Project
      do { p = blankProject(++made.current) } while (projects.some((existing) => existing.name === p.name))
      setProjects((ps) => [p, ...ps])
      openProject(p.id)
    },
    duplicateProject: (id) => {
      const from = projects.find((p) => p.id === id)!
      const copy = { ...from, id: uid(), name: `${from.name} copy`, editedAt: Date.now(), layers: from.layers.map((l) => ({ ...l, id: `${l.instrument}-${uid()}` })) }
      setProjects((ps) => ps.flatMap((p) => (p.id === id ? [p, copy] : [p])))
      toast(`Duplicated “${from.name}”`)
    },
    deleteProject: (id) => {
      const at = projects.findIndex((p) => p.id === id), gone = projects[at]
      setProjects(projects.filter((p) => p.id !== id))
      toast(`Deleted “${gone.name}”`, { label: 'Undo', run: () => setProjects((ps) => [...ps.slice(0, at), gone, ...ps.slice(at)]) })
    },
    patchLayer: (id, patch) => setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l))),
    checkpoint: () => setHistory((h) => ({ past: [...h.past.slice(-49), project.layers], future: [] })),
    undo: () => {
      const last = history.past.at(-1)
      if (!last) return
      setHistory({ past: history.past.slice(0, -1), future: [project.layers, ...history.future] })
      setLayers((now) => restoreLayers(last, now))
    },
    redo: () => {
      const [next, ...future] = history.future
      if (!next) return
      setHistory({ past: [...history.past, project.layers], future })
      setLayers((now) => restoreLayers(next, now))
    },
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    setSettings: (patch) => set((s) => ({ ...s, ...patch })),
  }

  const layerName = project.layers.find((l) => l.id === route.layer)?.name
  const title = useMemo(() => ({ welcome: 'Music Lab', projects: 'Projects, Music Lab', editor: `${layerName ? `${layerName}, ` : ''}${project.name}, Music Lab` })[screen], [screen, project.name, layerName])
  useEffect(() => { document.title = title }, [title])

  return (
    <AppContext.Provider value={state}>
      {screen === 'welcome' && <Welcome />}
      {screen === 'projects' && <Projects />}
      {screen === 'editor' && <Editor key={project.id} />}
      <Dialogs />
      <div className="toast-area" role="status">
        {screen === 'editor' && <span className="sr-only">{state.saveStatus}</span>}
        {library.failed && <div className="toast">
          {library.unavailable ? 'Can’t open saved projects. Changes will stay in this tab.' : 'Changes haven’t been saved. Keep this tab open.'}
          <button type="button" onClick={library.retry}>Retry</button>
        </div>}
        {preferences.failed && <div className="toast">Settings haven’t been saved.<button type="button" onClick={preferences.retry}>Retry</button></div>}
        {note && <div className="toast">{note.text}{note.action && <button type="button" onClick={() => { note.action!.run(); setNote(null) }}>{note.action.label}</button>}</div>}
      </div>
    </AppContext.Provider>
  )
}
