import { useCallback, useEffect, useRef, useState } from 'react'
import { AppContext, editorPath, useRoute, type AppState } from './app-state'
import { copyProject, readLibrary, type Library } from './library'
import { useLibrary, usePreferences } from './hooks/usePersistence'
import { EXAMPLE, blankProject } from './sample'
import { uid, type Layer, type Project } from './model'
import { restoreLayers } from './notes'
import { Welcome } from './views/Welcome'
import { Projects } from './views/Projects'
import { Editor } from './views/editor/Editor'
import { Dialogs } from './dialogs/Dialogs'

interface Toast {
  text: string
  action?: { label: string; run: () => void }
}
interface History {
  past: Layer[][]
  future: Layer[][]
}
const NO_HISTORY: History = { past: [], future: [] }

export function App() {
  const [initial, setInitial] = useState<Library | null>()
  useEffect(() => {
    readLibrary().then(setInitial, () => setInitial(null))
  }, [])
  // Resolve layer links and dialogs only once their projects have loaded.
  if (initial === undefined)
    return (
      <span className="sr-only" role="status">
        Opening projects…
      </span>
    )
  return <Workspace initial={initial} />
}

function Workspace({ initial }: { initial: Library | null }) {
  const { route, go, leaveTo } = useRoute('welcome')
  const [history, setHistory] = useState<History>(NO_HISTORY)
  const preferences = usePreferences()
  const { settings, set } = preferences
  const [note, setNote] = useState<Toast | null>(null)
  const made = useRef(0)

  const toast = useCallback((text: string, action?: Toast['action']) => setNote({ text, action }), [])
  const library = useLibrary(initial, route.screen !== 'editor' && !route.dialog, (id, copy) => {
    if (copy && route.projectId === id) {
      setHistory(NO_HISTORY)
      go(editorPath(copy), true)
    }
    toast(
      copy
        ? 'Another tab changed this project. Your edits are in a recovered copy.'
        : 'Another tab changed this project. The newer version was kept.',
    )
  })
  const { projects, setProjects, currentId, setCurrentId } = library

  // Older links named only the layer or the last selection. Pin them to a
  // project before navigating away so history never follows another song.
  const current = projects.find((p) => p.id === currentId) ?? projects[0]
  const target =
    route.projectId !== undefined
      ? projects.find((p) => p.id === route.projectId)
      : route.layer !== undefined
        ? projects.find((p) => p.layers.some((l) => l.id === route.layer))
        : current
  const project = target ?? current ?? EXAMPLE
  const selected = projects.length ? project.id : ''
  if (selected !== currentId) {
    setCurrentId(selected)
    setHistory(NO_HISTORY)
  }
  const targetId = target?.id
  const screen = route.screen === 'editor' && !targetId ? 'projects' : route.screen
  if (screen !== 'editor' && history !== NO_HISTORY) setHistory(NO_HISTORY)
  useEffect(() => {
    if (route.screen !== 'editor' || library.unavailable) return
    if (!targetId) go('projects', true)
    else if (route.projectId === undefined) {
      const base = editorPath(targetId) + (route.layer ? `/layer/${route.layer}` : '')
      go([base, route.dialog, route.arg].filter(Boolean).join('/'), true)
    }
  }, [route, targetId, go, library.unavailable])

  const patchProject = useCallback(
    (id: string, patch: Partial<Project>) =>
      setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch, editedAt: Date.now() } : p))),
    [setProjects],
  )
  const setLayers = useCallback(
    (fn: (l: Layer[]) => Layer[]) =>
      setProjects((ps) =>
        ps.map((p) => (p.id === project.id ? { ...p, layers: fn(p.layers), editedAt: Date.now() } : p)),
      ),
    [project.id, setProjects],
  )

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 5000)
    return () => clearTimeout(t)
  }, [note])

  const openProject = (id: string) => {
    setCurrentId(id)
    setHistory(NO_HISTORY)
    go(editorPath(id))
  }

  const state: AppState = {
    route,
    go,
    leaveTo,
    closeDialog: () => leaveTo(route.base),
    openDialog: (name, arg) => go([route.base, name, arg].filter(Boolean).join('/'), !!route.dialog),
    projects,
    project,
    patchProject,
    openProject,
    setLayers,
    toast,
    settings,
    saveStatus: library.failed ? 'Unsaved changes' : library.saving ? 'Saving…' : 'Saved in this browser',
    openExample: () => {
      // A failed read may be hiding an edited example. Keep temporary IDs distinct.
      const example = library.unavailable
        ? {
            ...EXAMPLE,
            id: uid(),
            layers: EXAMPLE.layers.map((l) => ({ ...l, id: `${l.instrument}-${uid()}` })),
          }
        : EXAMPLE
      if (!projects.some((p) => p.id === example.id)) setProjects((ps) => [...ps, example])
      openProject(example.id)
    },
    importProject: (p) => {
      setProjects((ps) => [p, ...ps])
      openProject(p.id)
    },
    newProject: () => {
      let p: Project
      do {
        p = blankProject(++made.current)
      } while (projects.some((existing) => existing.name === p.name))
      setProjects((ps) => [p, ...ps])
      openProject(p.id)
    },
    duplicateProject: (id) => {
      const from = projects.find((p) => p.id === id)!
      const copy = copyProject(from, projects)
      setProjects((ps) => [copy, ...ps])
      toast(`Duplicated “${from.name}”`)
    },
    deleteProject: (id) => {
      const gone = projects.find((p) => p.id === id)!
      setProjects((ps) => ps.filter((p) => p.id !== id))
      toast(`Deleted “${gone.name}”`, {
        label: 'Undo',
        run: () =>
          setProjects((ps) => (ps.some((p) => p.id === id) ? [copyProject(gone, ps), ...ps] : [gone, ...ps])),
      })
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
  const title = {
    welcome: 'Jamophone',
    projects: 'Projects, Jamophone',
    editor: `${layerName ? `${layerName}, ` : ''}${project.name}, Jamophone`,
  }[screen]
  useEffect(() => {
    document.title = title
  }, [title])

  return (
    <AppContext.Provider value={state}>
      {screen === 'welcome' && <Welcome />}
      {screen === 'projects' && <Projects />}
      {screen === 'editor' && <Editor key={project.id} />}
      {screen === route.screen && <Dialogs />}
      <div className="fixed bottom-16 group-has-data-open:bottom-52 group-has-data-open:max-md:bottom-40 left-1/2 z-90 -translate-x-1/2" role="status">
        {screen === 'editor' && <span className="sr-only">{state.saveStatus}</span>}
        {library.failed && (
          <div className="flex items-center gap-3.5 rounded-lg bg-primary px-4 py-3 text-primary-foreground shadow-lg">
            {library.unavailable
              ? 'Can’t open saved projects. Changes will stay in this tab.'
              : 'Changes haven’t been saved. Keep this tab open.'}
            <button
              className="cursor-pointer border-0 bg-background/0 p-0 font-semibold text-primary-foreground underline underline-offset-3 select-none focus-visible:outline-background disabled:cursor-default disabled:opacity-40"
              type="button"
              onClick={() => void library.retry()}
            >
              Retry
            </button>
          </div>
        )}
        {preferences.failed && (
          <div className="flex items-center gap-3.5 rounded-lg bg-primary px-4 py-3 text-primary-foreground shadow-lg">
            Settings haven’t been saved.
            <button
              className="cursor-pointer border-0 bg-background/0 p-0 font-semibold text-primary-foreground underline underline-offset-3 select-none focus-visible:outline-background disabled:cursor-default disabled:opacity-40"
              type="button"
              onClick={preferences.retry}
            >
              Retry
            </button>
          </div>
        )}
        {note && (
          <div className="flex items-center gap-3.5 rounded-lg bg-primary px-4 py-3 text-primary-foreground shadow-lg">
            {note.text}
            {note.action && (
              <button
                className="cursor-pointer border-0 bg-background/0 p-0 font-semibold text-primary-foreground underline underline-offset-3 select-none focus-visible:outline-background disabled:cursor-default disabled:opacity-40"
                type="button"
                onClick={() => {
                  note.action!.run()
                  setNote(null)
                }}
              >
                {note.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </AppContext.Provider>
  )
}
