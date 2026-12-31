import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Layer, Project } from './model'

export type Screen = 'welcome' | 'projects' | 'editor'
export type DialogName = 'add-instrument' | 'sound' | 'export' | 'settings' | 'shortcuts' | 'rename' | 'delete'

export interface Route {
  screen: Screen
  projectId?: string
  layer?: string
  dialog?: DialogName
  arg?: string
  base: string
}

const SCREENS: Screen[] = ['welcome', 'projects', 'editor']
const DIALOGS: DialogName[] = ['add-instrument', 'sound', 'export', 'settings', 'shortcuts', 'rename', 'delete']

const here = () => location.hash.replace(/^#\/?/, '')

export const editorPath = (id: string) => `editor/project/${id}`

function parse(home: Screen): Route {
  const parts = here().split('/')
  const screen = parts[0] as Screen
  if (!SCREENS.includes(screen)) return { screen: home, base: home }
  const projectId = screen === 'editor' && parts[1] === 'project' ? parts[2] ?? '' : undefined
  const offset = projectId === undefined ? 1 : 3
  const layer = screen === 'editor' && parts[offset] === 'layer' ? parts[offset + 1] ?? '' : undefined
  const end = layer === undefined ? offset : offset + 2
  const [dialog, arg] = parts.slice(end)
  return {
    screen, projectId, layer, base: parts.slice(0, end).join('/'),
    dialog: DIALOGS.includes(dialog as DialogName) ? (dialog as DialogName) : undefined,
    arg: arg || undefined,
  }
}

export function useRoute(home: Screen) {
  const [route, setRoute] = useState(() => parse(home))
  const scoped = useCallback((path: string) => route.projectId && (path === 'editor' || path.startsWith('editor/layer/'))
    ? path.replace('editor', editorPath(route.projectId)) : path, [route.projectId])
  useEffect(() => {
    const on = () => setRoute(parse(home))
    addEventListener('popstate', on)
    addEventListener('hashchange', on)
    return () => { removeEventListener('popstate', on); removeEventListener('hashchange', on) }
  }, [home])
  const go = useCallback((path: string, replace = false) => {
    path = scoped(path)
    if (path === here()) return
    if (replace) history.replaceState(history.state, '', `#/${path}`)
    else history.pushState({ from: here() || home }, '', `#/${path}`)
    setRoute(parse(home))
  }, [home, scoped])
  const leaveTo = useCallback((path: string) => {
    path = scoped(path)
    const state: unknown = history.state
    if (state && typeof state === 'object' && 'from' in state && state.from === path) history.back()
    else { history.replaceState(null, '', `#/${path}`); setRoute(parse(home)) }
  }, [home, scoped])
  return { route, go, leaveTo }
}

export interface Settings {
  follow: boolean
  allNoteNames: boolean
  hop: boolean
  master: number
  preview: boolean
  metronome: boolean
  countIn: boolean
  output: string
  deck: boolean
  shortcutHints: boolean
}

export const defaultSettings: Settings = {
  follow: true, allNoteNames: false, hop: true, master: 100, preview: false,
  metronome: false, countIn: false, output: '', deck: true, shortcutHints: true,
}

export interface AppState {
  route: Route
  go: (path: string, replace?: boolean) => void
  leaveTo: (path: string) => void
  openDialog: (name: DialogName, arg?: string) => void
  closeDialog: () => void
  projects: Project[]
  saveStatus: string
  project: Project
  patchProject: (id: string, patch: Partial<Project>) => void
  openProject: (id: string) => void
  openExample: () => void
  importProject: (project: Project) => void
  newProject: () => void
  duplicateProject: (id: string) => void
  deleteProject: (id: string) => void
  setLayers: (fn: (layers: Layer[]) => Layer[]) => void
  patchLayer: (id: string, patch: Partial<Layer>) => void
  checkpoint: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  settings: Settings
  setSettings: (patch: Partial<Settings>) => void
  toast: (text: string, action?: { label: string; run: () => void }) => void
}

export const AppContext = createContext<AppState | null>(null)
export function useApp() {
  const app = useContext(AppContext)
  if (!app) throw new Error('useApp requires an AppContext provider')
  return app
}
