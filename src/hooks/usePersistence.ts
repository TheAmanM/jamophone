import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { defaultSettings, type Settings } from '../app-state'
import { commitLibrary, Conflict, copyProject, readLibrary, type Library } from '../library'

const settingsKey = 'jamophone.settings'

function readSettings(): Settings {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(settingsKey) ?? 'null')
    if (!data || typeof data !== 'object') return defaultSettings
    const values = data as Record<string, unknown>
    const settings = { ...defaultSettings }
    for (const key of Object.keys(settings) as (keyof Settings)[]) {
      const value = values[key]
      if (key === 'master' && (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100)) continue
      if (typeof value === typeof settings[key]) Object.assign(settings, { [key]: value })
    }
    return settings
  } catch {
    return defaultSettings
  }
}

export function usePreferences() {
  const [settings, setSettings] = useState(readSettings)
  const [failed, setFailed] = useState(false)
  const latest = useRef(settings)

  function save() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify(latest.current))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  function set(patch: Partial<Settings>) {
    latest.current = { ...latest.current, ...patch }
    setSettings(latest.current)
    save()
  }

  return { settings, set, failed, retry: save }
}

type Write = { previous: Library; next: Omit<Library, 'revisions'> }

const empty: Library = { projects: [], currentId: '', revisions: new Map() }

export function useLibrary(initial: Library | null, browsing: boolean, onConflict: (id: string, copy?: string) => void) {
  const [projects, setProjects] = useState((initial ?? empty).projects)
  const [currentId, setCurrentId] = useState((initial ?? empty).currentId)
  const [committed, setCommitted] = useState(initial)
  const [phase, setPhase] = useState<'idle' | 'failed' | Write>(initial ? 'idle' : 'failed')
  const baseline = committed ?? empty
  const dirty = projects !== baseline.projects || currentId !== baseline.currentId
  const pending = dirty || typeof phase === 'object'

  if (phase === 'idle' && committed && dirty) {
    setPhase({ previous: committed, next: { projects, currentId } })
  }

  const channel = useRef<BroadcastChannel | null>(null)
  useLayoutEffect(() => {
    try {
      channel.current = new BroadcastChannel('jamophone.projects')
    } catch {
      return
    }
    return () => { channel.current?.close(); channel.current = null }
  }, [])
  const watching = browsing && !!committed && !dirty && phase === 'idle'
  useLayoutEffect(() => {
    if (!watching) return
    let generation = 0
    const load = async () => {
      const seq = ++generation
      const loaded = await readLibrary().catch(() => null)
      if (seq !== generation || !loaded) return
      setCommitted(loaded)
      setProjects(loaded.projects)
      setCurrentId(loaded.currentId)
    }
    const refresh = () => void load()
    const updates = channel.current
    updates?.addEventListener('message', refresh)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      generation++
      updates?.removeEventListener('message', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [watching])

  const resolveConflict = useEffectEvent((conflict: Conflict, previous: Library) => {
    const { id, latest, revision } = conflict
    const local = projects.find((p) => p.id === id)
    const copy = local && local !== previous.projects.find((p) => p.id === id)
      ? copyProject(local, projects, 'recovered') : undefined
    const replace = (list: Library['projects']) => list.filter((p) => p.id !== id).concat(latest ?? [])
    const revisions = new Map(previous.revisions)
    if (revision === undefined) revisions.delete(id)
    else revisions.set(id, revision)
    setCommitted({ ...previous, projects: replace(previous.projects), revisions })
    setProjects(replace(projects).concat(copy ?? []))
    if (copy && currentId === id) setCurrentId(copy.id)
    setPhase('idle')
    onConflict(id, copy?.id)
  })

  useLayoutEffect(() => {
    if (typeof phase !== 'object') return
    const { previous, next } = phase
    commitLibrary(previous, next).then(
      (saved) => {
        setCommitted(saved)
        setPhase('idle')
        if (next.projects !== previous.projects) channel.current?.postMessage(null)
      },
      (error: unknown) => {
        if (error instanceof Conflict) resolveConflict(error, previous)
        else setPhase('failed')
      },
    )
  }, [phase])

  async function retry() {
    setPhase('idle')
    if (committed) return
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
