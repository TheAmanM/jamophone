import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Layer, Project } from './model'

export type Screen = 'welcome' | 'projects' | 'editor'
export type DialogName = 'add-instrument' | 'sound' | 'export' | 'settings' | 'shortcuts' | 'rename' | 'delete'

export interface Route {
  screen: Screen
  /** The layer whose notes are open, from #/editor/layer/:layerId */
  layer?: string
  dialog?: DialogName
  arg?: string
  /** This address without its dialog. */
  base: string
}

const SCREENS: Screen[] = ['welcome', 'projects', 'editor']
const DIALOGS: DialogName[] = ['add-instrument', 'sound', 'export', 'settings', 'shortcuts', 'rename', 'delete']

const here = () => location.hash.replace(/^#\/?/, '')

/** Every screen, layer and dialog has its own address, e.g. #/editor/layer/piano-1/sound */
const parse = (): Route => {
  const parts = here().split('/')
  const screen = SCREENS.includes(parts[0] as Screen) ? (parts[0] as Screen) : 'welcome'
  const layer = screen === 'editor' && parts[1] === 'layer' && parts[2] ? decodeURIComponent(parts[2]) : undefined
  const [dialog, arg] = parts.slice(layer ? 3 : 1)
  return {
    screen, layer, base: layer ? `editor/layer/${layer}` : screen,
    dialog: DIALOGS.includes(dialog as DialogName) ? (dialog as DialogName) : undefined,
    arg: arg || undefined,
  }
}

/**
 * Each history entry remembers the address it was opened from. Leaving a layer or dialog
 * steps back when that is where we came from, so Back and Forward never pile up duplicates.
 */
export function useRoute() {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const on = () => setRoute(parse())
    addEventListener('popstate', on)
    addEventListener('hashchange', on)
    return () => { removeEventListener('popstate', on); removeEventListener('hashchange', on) }
  }, [])
  const go = useCallback((path: string, replace = false) => {
    if (path === here()) return
    if (replace) history.replaceState(history.state, '', `#/${path}`)
    else history.pushState({ from: here() || 'welcome' }, '', `#/${path}`)
    setRoute(parse())
  }, [])
  const leaveTo = useCallback((path: string) => {
    if (history.state?.from === path) history.back()
    else { history.replaceState(null, '', `#/${path}`); setRoute(parse()) }
  }, [])
  return { route, go, leaveTo }
}

export interface Settings {
  follow: boolean
  allNoteNames: boolean
  hop: boolean
}

export const defaultSettings: Settings = {
  follow: true, allNoteNames: false, hop: true,
}

export interface AppState {
  route: Route
  /** Open an address. With replace, it takes the place of the current one in history. */
  go: (path: string, replace?: boolean) => void
  /** Close the current address and return to this one. */
  leaveTo: (path: string) => void
  /** Open a dialog over whatever is showing. */
  openDialog: (name: DialogName, arg?: string) => void
  closeDialog: () => void
  projects: Project[]
  saveStatus: string
  /** The open project. The editor and its dialogs only show when there is one. */
  project: Project
  patchProject: (id: string, patch: Partial<Project>) => void
  openProject: (id: string) => void
  /** Open the example, bringing it back first if it was deleted. */
  openExample: () => void
  importProject: (project: Project) => void
  newProject: () => void
  duplicateProject: (id: string) => void
  deleteProject: (id: string) => void
  setLayers: (fn: (layers: Layer[]) => Layer[]) => void
  patchLayer: (id: string, patch: Partial<Layer>) => void
  /** Remember the current notes and layers so the next change can be undone. */
  checkpoint: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  settings: Settings
  setSettings: (patch: Partial<Settings>) => void
  toast: (text: string, action?: { label: string; run: () => void }) => void
}

export const AppContext = createContext<AppState>(null!)
export const useApp = () => useContext(AppContext)
