import type { Project } from './model'
import { decodeProject, encodeProject } from './project-document'

export interface Library {
  projects: Project[]
  currentId: string
}

const stores = ['projects', 'metadata']

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('music-lab', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'project.id' })
      request.result.createObjectStore('metadata')
    }
    request.onerror = () => reject(request.error)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other Music Lab tabs and retry'))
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
    return { projects, currentId }
  } finally {
    db.close()
  }
}

/** Submit changes and the current selection atomically. Unchanged projects stay untouched. */
export async function commitLibrary(previous: Library, next: Library): Promise<void> {
  const before = new Map(previous.projects.map((p) => [p.id, p]))
  const changed = next.projects.filter((p) => before.get(p.id) !== p).map(encodeProject)
  const ids = new Set(next.projects.map((p) => p.id))
  const db = await openDatabase()
  try {
    const transaction = db.transaction(stores, 'readwrite', { durability: 'strict' })
    const projects = transaction.objectStore('projects')
    try {
      for (const key of before.keys()) if (!ids.has(key)) projects.delete(key)
      for (const doc of changed) {
        if (before.has(doc.project.id)) projects.put(doc)
        else projects.add(doc)
      }
      transaction.objectStore('metadata').put(next.currentId, 'currentId')
    } catch (error) {
      transaction.abort()
      throw error
    }
    await completed(transaction)
  } finally {
    db.close()
  }
}
