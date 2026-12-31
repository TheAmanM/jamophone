import { uid, type Project } from './model'
import { decodeProject, encodeProject } from './project-document'

const MAX_BYTES = 5 * 1024 * 1024
// Even a small document can contain thousands of empty instrument strips.
const MAX_LAYERS = 128

function checkSize(bytes: number) {
  if (bytes > MAX_BYTES) throw new Error('Project files can be up to 5 MB.')
}

function checkLayers(layers: number) {
  if (layers > MAX_LAYERS) throw new Error(`Project files can have up to ${MAX_LAYERS} layers.`)
}

export async function readProjectFile(file: File, projects: Project[]): Promise<Project> {
  checkSize(file.size)
  let document
  try {
    const bytes = await file.arrayBuffer()
    document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Can’t read this file. Choose a Jamophone project.')
  }
  if (Array.isArray(document?.project?.layers)) checkLayers(document.project.layers.length)
  const project = decodeProject(document)

  const names = new Set(projects.map((p) => p.name))
  let name = project.name
  for (let n = 1; names.has(name); n++) {
    const suffix = n === 1 ? ' copy' : ` copy ${n}`
    name = project.name.slice(0, 40 - suffix.length).trimEnd() + suffix
  }
  // Layer links are global, so a fresh project ID alone would still point into the original.
  return {
    ...project, id: uid(), name, editedAt: Date.now(),
    layers: project.layers.map((layer) => ({ ...layer, id: `${layer.instrument}-${uid()}` })),
  }
}

export function downloadProject(project: Project) {
  checkLayers(project.layers.length)
  const file = new Blob([JSON.stringify(encodeProject(project))], { type: 'application/json' })
  checkSize(file.size)
  downloadFile(project, file, 'jamophone.json')
}

export function downloadFile(project: Project, file: Blob, extension: 'jamophone.json' | 'wav') {
  const link = document.createElement('a')
  const name = project.name.replace(/[\\/:*?"<>|]/g, '-')
  link.download = `${name}.${extension}`
  link.href = URL.createObjectURL(file)
  link.click()
  // Let the browser start the download before releasing the backing blob.
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}
