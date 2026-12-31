import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  const [settings, set] = useState(readSettings)
  const [failed, setFailed] = useState(false)
  const saved = useRef(settings)

  function save() {
    if (settings === saved.current) return
    try {
      localStorage.setItem(settingsKey, JSON.stringify(settings))
      saved.current = settings
      // oxlint-disable-next-line react/set-state-in-effect -- Report the synchronous localStorage write result.
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  useLayoutEffect(save, [settings])
  return { settings, set, failed, retry: save }
}

const empty: Library = { projects: [], currentId: '', revisions: new Map() }

export function useLibrary(initial: Library | null, browsing: boolean, onConflict: (id: string, copy?: string) => void) {
  const [projects, setProjects] = useState((initial ?? empty).projects)
  const [currentId, setCurrentId] = useState((initial ?? empty).currentId)
  const [committed, setCommitted] = useState(initial)
  const [phase, setPhase] = useState<'idle' | 'writing' | 'failed' | Conflict>(initial ? 'idle' : 'failed')
  const baseline = committed ?? empty
  const dirty = projects !== baseline.projects || currentId !== baseline.currentId
  const pending = dirty || phase === 'writing'

  // Refresh a resting library, never an open editor, active dialog or unsaved draft.
  const channel = useRef<BroadcastChannel | null>(null)
  useLayoutEffect(() => {
    try {
      channel.current = new BroadcastChannel('jamophone.projects')
    } catch {
      // Restricted contexts can still refresh on focus.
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

  // Resolve against the latest local render, including edits made during the
  // failed transaction. A stale delete must leave the newer version intact.
  useLayoutEffect(() => {
    if (!(phase instanceof Conflict) || !committed) return
    const { id, latest, revision } = phase
    const local = projects.find((p) => p.id === id)
    const copy = local && local !== committed.projects.find((p) => p.id === id)
      ? copyProject(local, projects, 'recovered') : undefined
    const replace = (list: Library['projects']) => list.filter((p) => p.id !== id).concat(latest ?? [])
    const revisions = new Map(committed.revisions)
    if (revision === undefined) revisions.delete(id)
    else revisions.set(id, revision)
    // oxlint-disable-next-line react/set-state-in-effect -- Reconcile the failed transaction with edits made while it was pending.
    setCommitted({ ...committed, projects: replace(committed.projects), revisions })
    setProjects(replace(projects).concat(copy ?? []))
    if (copy && currentId === id) setCurrentId(copy.id)
    setPhase('idle')
    onConflict(id, copy?.id)
  }, [phase, committed, projects, currentId, onConflict])

  // One transaction at a time. While it runs the editor may keep changing any project.
  // Advancing the baseline on completion flushes just the remaining differences.
  useLayoutEffect(() => {
    if (phase !== 'idle' || !committed || !dirty) return
    // oxlint-disable-next-line react/set-state-in-effect -- Lock the write queue before another edit can start a transaction.
    setPhase('writing')
    const next = { projects, currentId }
    commitLibrary(committed, next).then((saved) => {
      setCommitted(saved)
      setPhase('idle')
      if (projects !== committed.projects) channel.current?.postMessage(null)
    }, (error) => setPhase(error instanceof Conflict ? error : 'failed'))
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
