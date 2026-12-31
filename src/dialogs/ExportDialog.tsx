import { useEffect, useRef, useState } from 'react'
import { FileMusic, Music, Package, Volume2 } from 'lucide-react'
import { useApp } from '../app-state'
import { renderWav, wavDuration } from '../audio/wav'
import type { Project } from '../model'
import { downloadFile, downloadProject } from '../project-file'
import { Dialog, Segmented } from '../components/ui'

const FORMATS = [
  { id: 'WAV', about: 'Best quality audio', icon: Volume2 },
  { id: 'MP3', about: 'Small, easy to share', icon: Music, disabled: true },
  { id: 'MIDI', about: 'Notes for other music apps', icon: FileMusic, disabled: true },
  { id: 'Project', about: 'Open it again in Jamophone', icon: Package },
]
const LOOPS = [1, 2, 4, 8].map(value => ({ value, label: `${value}×` }))

export function ExportDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { settings } = useApp()
  const [format, setFormat] = useState('WAV')
  const [loops, setLoops] = useState(1)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const job = useRef<AbortController | null>(null)
  const wav = format === 'WAV'
  const seconds = Math.round(wavDuration(project, loops) * 10) / 10

  function cancel() {
    job.current?.abort()
    job.current = null
    setProgress('')
  }
  useEffect(() => () => job.current?.abort(), [])

  async function download() {
    if (job.current) return
    setError('')
    const controller = new AbortController()
    job.current = controller
    try {
      if (wav) {
        setProgress('Rendering 0%')
        const file = await renderWav(project, settings.master, loops, controller.signal, setProgress)
        if (controller.signal.aborted) return
        downloadFile(project, file, 'wav')
      } else {
        downloadProject(project)
      }
      onClose()
    } catch (e) {
      if (controller.signal.aborted) return
      job.current = null
      setProgress('')
      setError(!wav && e instanceof Error ? e.message : 'Couldn’t export the file. Try fewer loops or download the project.')
    }
  }

  return (
    <Dialog title={`Export ${project.name}`} onClose={() => { cancel(); onClose() }}
      footer={<>
        {wav && <p role="status">{progress || `${seconds} s · Stereo`}</p>}
        <button type="button" className={progress ? 'btn' : 'btn primary'} onClick={progress ? cancel : download}>
          {progress ? 'Cancel' : wav ? 'Download WAV' : 'Download project'}
        </button>
      </>}>
      <fieldset className="formats" disabled={!!progress}><legend className="sr-only">File format</legend>
        {FORMATS.map((f) => (
          <label key={f.id} className={f.disabled ? 'unready-set' : undefined}>
            <input type="radio" name="format" disabled={f.disabled} checked={format === f.id}
              onChange={() => { setFormat(f.id); setError('') }} />
            <f.icon size={20} aria-hidden /><span><strong>{f.id}</strong><small>{f.about}</small></span>
          </label>
        ))}
      </fieldset>
      {wav ? (
        <fieldset className="setting" disabled={!!progress}>
          <span>Loops</span>
          <Segmented label="Loops" options={LOOPS} value={loops} onChange={setLoops} />
        </fieldset>
      ) : <p className="notice">Choose “Import from file” in Jamophone to edit a separate copy of this project.</p>}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
