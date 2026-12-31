import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { defaultSettings, type Settings } from './app-state'
import { commitLibrary, readLibrary, type Library } from './library'

const settingsKey = 'music-lab.settings'

function readSettings(): Settings {
  try {
    const data = JSON.parse(localStorage.getItem(settingsKey) ?? 'null')
    const settings = { ...defaultSettings }
    for (const key of Object.keys(settings) as (keyof Settings)[]) {
      if (typeof data?.[key] === typeof settings[key]) Object.assign(settings, { [key]: data[key] })
    }
    return settings
  } catch {
    return defaultSettings
  }
}

export function usePreferences() {
  const [settings, set] = useState(readSettings)
  const [failed, setFailed] = useState(false)
  const saved = useRef(settings)

  function save() {
    if (settings === saved.current) return
    try {
      localStorage.setItem(settingsKey, JSON.stringify(settings))
      saved.current = settings
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  useLayoutEffect(save, [settings])
  return { settings, set, failed, retry: save }
}

const empty: Library = { projects: [], currentId: '' }

export function useLibrary(initial: Library | null) {
  const [projects, setProjects] = useState((initial ?? empty).projects)
  const [currentId, setCurrentId] = useState((initial ?? empty).currentId)
  const [committed, setCommitted] = useState(initial)
  const [phase, setPhase] = useState<'idle' | 'writing' | 'failed'>(initial ? 'idle' : 'failed')
  const baseline = committed ?? empty
  const dirty = projects !== baseline.projects || currentId !== baseline.currentId
  const pending = dirty || phase === 'writing'

  // One transaction at a time. While it runs the editor may keep changing any project.
  // Advancing the baseline on completion flushes just the remaining differences.
  useLayoutEffect(() => {
    if (phase !== 'idle' || !committed || !dirty) return
    setPhase('writing')
    const next = { projects, currentId }
    commitLibrary(committed, next).then(() => {
      setCommitted(next)
      setPhase('idle')
    }, () => setPhase('failed'))
  }, [projects, currentId, phase, committed, dirty])

  async function retry() {
    setPhase('idle')
    if (committed) return
    // After a failed initial read, recover the existing library before writing any new songs.
    try {
      const loaded = await readLibrary()
      setCommitted(loaded)
      setProjects((local) => local.length ? [...local, ...loaded.projects] : loaded.projects)
      setCurrentId((id) => id || loaded.currentId)
    } catch {
      setPhase('failed')
    }
  }

  useEffect(() => {
    if (!pending) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])

  return {
    projects, setProjects, currentId, setCurrentId, retry,
    unavailable: !committed, failed: phase === 'failed', saving: pending || !committed,
  }
}
