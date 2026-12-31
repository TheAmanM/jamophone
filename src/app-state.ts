import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Layer, Project } from './model'

export type Screen = 'welcome' | 'projects' | 'editor'
export type DialogName = 'add-instrument' | 'sound' | 'export' | 'settings' | 'shortcuts' | 'rename' | 'delete'

export interface Route { screen: Screen; dialog?: DialogName; arg?: string }

const SCREENS: Screen[] = ['welcome', 'projects', 'editor']
export const DIALOGS: DialogName[] = ['add-instrument', 'sound', 'export', 'settings', 'shortcuts', 'rename', 'delete']

/** Every screen and dialog has its own address, e.g. #/editor/export */
const parse = (): Route => {
  const [screen, dialog, arg] = location.hash.replace(/^#\/?/, '').split('/')
  return {
    screen: SCREENS.includes(screen as Screen) ? (screen as Screen) : 'editor',
    dialog: DIALOGS.includes(dialog as DialogName) ? (dialog as DialogName) : undefined,
    arg: arg || undefined,
  }
}

export function useRoute() {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const on = () => setRoute(parse())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  const go = useCallback((screen: Screen, dialog?: DialogName, arg?: string) => {
    location.hash = '/' + [screen, dialog, arg].filter(Boolean).join('/')
  }, [])
  return { route, go }
}

export interface Settings {
  output: string
  metronome: boolean
  countIn: boolean
  previewNotes: boolean
  follow: boolean
  allNoteNames: boolean
  chordNames: boolean
  hop: boolean
}

export const defaultSettings: Settings = {
  output: 'System default', metronome: false, countIn: false, previewNotes: true,
  follow: true, allNoteNames: false, chordNames: true, hop: true,
}

export interface AppState {
  route: Route
  go: (screen: Screen, dialog?: DialogName, arg?: string) => void
  closeDialog: () => void
  projects: Project[]
  project: Project
  patchProject: (id: string, patch: Partial<Project>) => void
  openProject: (id: string) => void
  newProject: () => void
  duplicateProject: (id: string) => void
  deleteProject: (id: string) => void
  openFile: () => void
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
