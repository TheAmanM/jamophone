import { LayoutGrid } from 'lucide-react'
import { useApp, type DialogName } from './app-state'
import { isDrum, type Layer } from './model'
import { EXAMPLE_ID } from './sample'
import { Menu, type MenuItem } from './ui'

const dialogs: [DialogName, string][] = [
  ['add-instrument', 'Add instrument'], ['sound', 'Sound settings'], ['export', 'Export'],
  ['settings', 'Settings'], ['shortcuts', 'Keyboard shortcuts'], ['rename', 'Rename project'], ['delete', 'Delete project'],
]

/** Prototype-only: jump to any screen or dialog while reviewing. */
export function ScreensMenu() {
  const { route, go, newProject, project, projects } = useApp()
  const sample = projects.find((p) => p.id === EXAMPLE_ID) ?? project
  const layerScreen = (label: string, want: (l: Layer) => boolean): MenuItem => {
    const l = project.layers.find(want) ?? sample.layers.find(want)
    return { label, disabled: !l, current: !!l && route.layer === l.id, onSelect: () => go(`editor/layer/${l!.id}`) }
  }
  return (
    <Menu label="All screens" className="screens-btn" items={[
      { heading: 'Screens' },
      { label: 'Welcome', current: route.base === 'welcome', onSelect: () => go('welcome') },
      { label: 'Projects', current: route.base === 'projects', onSelect: () => go('projects') },
      { label: 'Arrangement', current: route.base === 'editor', onSelect: () => go('editor') },
      { label: 'Arrangement, empty project', onSelect: newProject },
      layerScreen('Layer, piano roll', (l) => !isDrum(l)),
      layerScreen('Layer, drum grid', isDrum),
      { heading: 'Dialogs' },
      ...dialogs.map(([d, label]) => ({ label, onSelect: () => go(`${d === 'rename' || d === 'delete' ? 'projects' : 'editor'}/${d}`) })),
    ]}>
      <LayoutGrid size={14} aria-hidden /> <span>All screens</span>
    </Menu>
  )
}
