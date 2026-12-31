import { uid, type Project } from './model'
import { decodeProject, encodeProject } from './project-document'
import { EXAMPLE } from './sample'
import midnightGroove from './midnight-groove.jamophone.json'

export interface Library {
  projects: Project[]
  currentId: string
  revisions: Map<string, string>
}

function revisionOf(doc: unknown) {
  if (doc === undefined) return undefined
  if (doc && typeof doc === 'object' && 'revision' in doc && typeof doc.revision === 'string') return doc.revision
  return ''
}

export class Conflict extends Error {
  constructor(readonly id: string, readonly latest: Project | undefined, readonly revision: string | undefined) {
    super('Project changed in another tab')
  }
}

export function copyProject(source: Project, projects: Project[], label = 'copy'): Project {
  let name = ''
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? ` ${label}` : ` ${label} ${n}`
    name = source.name.slice(0, 40 - suffix.length).trimEnd() + suffix
    if (!projects.some((p) => p.name === name)) break
  }
  const copy = structuredClone(source)
  for (const layer of copy.layers) layer.id = `${layer.instrument}-${uid()}`
  return { ...copy, id: uid(), name, editedAt: Date.now() }
}

const stores = ['projects', 'metadata']

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('jamophone', 1)
    request.onupgradeneeded = (event) => {
      if (event.oldVersion !== 0) return
      const projects = request.result.createObjectStore('projects', { keyPath: 'project.id' })
      const metadata = request.result.createObjectStore('metadata')
      for (const project of [EXAMPLE, decodeProject(midnightGroove)]) {
        projects.add({ ...encodeProject(project), revision: uid() })
      }
      metadata.put(EXAMPLE.id, 'currentId')
    }
    request.onerror = () => reject(request.error)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other Jamophone tabs and retry'))
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Storage transaction aborted'))
  })
}

export async function readLibrary(): Promise<Library> {
  const db = await openDatabase()
  try {
    const transaction = db.transaction(stores)
    const documents = transaction.objectStore('projects').getAll()
    const current = transaction.objectStore('metadata').get('currentId')
    await completed(transaction)
    const rows: unknown[] = documents.result
    const projects = rows.map((doc) => decodeProject(doc))
    const currentId = projects.find((p) => p.id === current.result)?.id ?? projects[0]?.id ?? ''
    const revisions = new Map<string, string>()
    projects.forEach((project, i) => revisions.set(project.id, revisionOf(rows[i]) ?? ''))
    return { projects, currentId, revisions }
  } finally {
    db.close()
  }
}

export async function commitLibrary(previous: Library, next: Omit<Library, 'revisions'>): Promise<Library> {
  const before = new Map(previous.projects.map((p) => [p.id, p]))
  const after = new Map(next.projects.map((p) => [p.id, p]))
  const touched = new Set([...before.keys(), ...after.keys()])
  const revisions = new Map(previous.revisions)
  const db = await openDatabase()
  try {
    const transaction = db.transaction(stores, 'readwrite', { durability: 'strict' })
    const projects = transaction.objectStore('projects')
    let conflict: { id: string; doc?: unknown } | undefined
    for (const id of touched) {
      const project = after.get(id)
      if (project === before.get(id)) continue
      const request = projects.get(id)
      request.onsuccess = () => {
        const doc: unknown = request.result
        if (revisionOf(doc) !== previous.revisions.get(id)) {
          conflict = { id, doc }
          transaction.abort()
          return
        }
        if (project) {
          const revision = uid()
          revisions.set(id, revision)
          projects.put({ ...encodeProject(project), revision })
        } else {
          revisions.delete(id)
          projects.delete(id)
        }
      }
    }
    if (next.currentId !== previous.currentId) transaction.objectStore('metadata').put(next.currentId, 'currentId')
    await completed(transaction).catch((error) => {
      if (!conflict) throw error
      const { id, doc } = conflict
      throw new Conflict(id, doc === undefined ? undefined : decodeProject(doc), revisionOf(doc))
    })
    return { ...next, revisions }
  } finally {
    db.close()
  }
}
