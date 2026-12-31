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
const LOOPS = [1, 2, 4, 8].map((value) => ({ value, label: `${value}×` }))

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
      setError(
        !wav && e instanceof Error
          ? e.message
          : 'Couldn’t export the file. Try fewer loops or download the project.',
      )
    }
  }

  return (
    <Dialog
      title={`Export ${project.name}`}
      onClose={() => {
        cancel()
        onClose()
      }}
      footer={
        <>
          {wav && (
            <p className="m-0 min-w-0" role="status">
              {progress || `${seconds} s · Stereo`}
            </p>
          )}
          <button
            type="button"
            data-primary={!progress ? '' : undefined}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-background px-4 py-0 font-medium whitespace-nowrap text-foreground inset-ring inset-ring-input select-none hover:enabled:bg-accent disabled:cursor-default disabled:opacity-40 data-primary:bg-primary data-primary:text-primary-foreground data-primary:inset-ring-0 data-primary:hover:enabled:bg-primary/90"
            onClick={progress ? cancel : download}
          >
            {progress ? 'Cancel' : wav ? 'Download WAV' : 'Download project'}
          </button>
        </>
      }
    >
      <fieldset
        className="m-0 mb-3.5 grid min-w-0 list-none grid-cols-2 gap-2 border-0 p-0 max-md:grid-cols-1"
        disabled={!!progress}
      >
        <legend className="sr-only">File format</legend>
        {FORMATS.map((f) => (
          <label
            key={f.id}
            data-unready-set={f.disabled ? '' : undefined}
            className="group relative flex cursor-pointer items-center gap-3 rounded-xl p-3.5 inset-ring inset-ring-input hover:bg-accent has-checked:inset-ring-3 has-checked:inset-ring-foreground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-focus-visible:outline-solid data-unready-set:cursor-default! data-unready-set:opacity-50"
          >
            <input
              className="absolute top-0 right-0 bottom-0 left-0 m-0 size-full cursor-pointer opacity-0 select-text group-data-unready-set:cursor-default!"
              type="radio"
              name="format"
              disabled={f.disabled}
              checked={format === f.id}
              onChange={() => {
                setFormat(f.id)
                setError('')
              }}
            />
            <f.icon className="group-data-unready-set:cursor-default!" size={20} aria-hidden />
            <span className="group-data-unready-set:cursor-default!">
              <strong className="font-medium group-data-unready-set:cursor-default!">{f.id}</strong>
              <small className="block text-muted-foreground group-data-unready-set:cursor-default!">
                {f.about}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      {wav ? (
        <fieldset
          className="m-0 flex min-h-12 min-w-0 list-none items-center justify-between gap-5 border-0 p-0"
          disabled={!!progress}
        >
          <span>Loops</span>
          <Segmented label="Loops" options={LOOPS} value={loops} onChange={setLoops} />
        </fieldset>
      ) : (
        <p className="m-0 mt-5 min-w-0 text-muted-foreground">
          Choose “Import from file” in Jamophone to edit a separate copy of this project.
        </p>
      )}
      {error && (
        <p className="m-0 min-w-0" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
