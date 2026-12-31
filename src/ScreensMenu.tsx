import { LayoutGrid } from 'lucide-react'
import { useApp, type DialogName } from './app-state'
import { Menu } from './ui'

const dialogs: [DialogName, string][] = [
  ['add-instrument', 'Add instrument'], ['sound', 'Sound settings'], ['export', 'Export'],
  ['settings', 'Settings'], ['shortcuts', 'Keyboard shortcuts'], ['rename', 'Rename project'], ['delete', 'Delete project'],
]

/** Prototype-only: jump to any screen or dialog while reviewing. */
export function ScreensMenu() {
  const { route, go, newProject } = useApp()
  const screen = (s: typeof route.screen, label: string) => ({ label, current: route.screen === s, onSelect: () => go(s) })
  return (
    <Menu label="All screens" className="screens-btn" items={[
      { heading: 'Screens' },
      screen('welcome', 'Welcome'), screen('projects', 'Projects'), screen('editor', 'Editor'),
      { label: 'Editor, empty project', onSelect: newProject },
      { heading: 'Dialogs' },
      ...dialogs.map(([d, label]) => ({ label, onSelect: () => go(d === 'rename' || d === 'delete' ? 'projects' : 'editor', d) })),
    ]}>
      <LayoutGrid size={14} aria-hidden /> All screens
    </Menu>
  )
}
