import { uid, type Project } from './model'
import { decodeProject, encodeProject, type ProjectDocument } from './project-document'

export interface Library {
  projects: Project[]
  currentId: string
  revisions: Map<string, string>
}

// Only the stored envelope carries a revision. Backups stay portable, and a
// pre-revision document ('') is distinct from a missing project (undefined).
type Stored = ProjectDocument & { revision?: string }
const revisionOf = (doc?: Stored) => doc && (doc.revision ?? '')

export class Conflict {
  constructor(readonly id: string, readonly latest: Project | undefined, readonly revision: string | undefined) {}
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
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'project.id' })
      request.result.createObjectStore('metadata')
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
    const projects = documents.result.map(decodeProject)
    const currentId = projects.find((p) => p.id === current.result)?.id ?? projects[0]?.id ?? ''
    const revisions = new Map<string, string>()
    for (const doc of documents.result) revisions.set(doc.project.id, revisionOf(doc)!)
    return { projects, currentId, revisions }
  } finally {
    db.close()
  }
}

/** Check and write each touched row in the same serialized transaction.
 * A stale edit or delete aborts the whole batch, including the selection. */
export async function commitLibrary(previous: Library, next: Omit<Library, 'revisions'>): Promise<Library> {
  const before = new Map(previous.projects.map((p) => [p.id, p]))
  const after = new Map(next.projects.map((p) => [p.id, p]))
  const touched = new Set([...before.keys(), ...after.keys()])
  const revisions = new Map(previous.revisions)
  const db = await openDatabase()
  try {
    const transaction = db.transaction(stores, 'readwrite', { durability: 'strict' })
    const projects = transaction.objectStore('projects')
    let conflict: { id: string; doc?: Stored } | undefined
    for (const id of touched) {
      const project = after.get(id)
      if (project === before.get(id)) continue
      const request = projects.get(id)
      request.onsuccess = () => {
        if (revisionOf(request.result) !== previous.revisions.get(id)) {
          conflict = { id, doc: request.result }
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
      throw new Conflict(id, doc && decodeProject(doc), revisionOf(doc))
    })
    return { ...next, revisions }
  } finally {
    db.close()
  }
}
