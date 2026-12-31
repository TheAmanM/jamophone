import { STEPS_PER_BAR, type Project } from '../model'
import { musicalEvents } from '../notes'
import { Mixer } from './mixer'

const RATE = 48_000
const FRAME_BYTES = 4 // two signed 16-bit samples
type Progress = (message: string) => void

const stepSeconds = (project: Project) => 60 / project.bpm / 4

export function wavDuration(project: Project, loops: number) {
  return project.bars * STEPS_PER_BAR * loops * stepSeconds(project)
}

const yieldToUI = () => new Promise<void>(resolve => setTimeout(resolve, 0))

async function render(project: Project, master: number, loops: number, signal: AbortSignal, progress: Progress) {
  const frames = Math.round(wavDuration(project, loops) * RATE)
  const context = new OfflineAudioContext(2, frames, RATE)
  const mixer = new Mixer(context, project.layers, master)
  const events = musicalEvents(project)
  const steps = project.bars * STEPS_PER_BAR
  const stepTime = stepSeconds(project)

  // Use one graph across every wrap so releases and room tails carry through.
  // Two seconds is an exact number of 128-frame render quanta at 48 kHz.
  // On engines without offline suspension, queue the full score before starting.
  const windowFrames = typeof context.suspend === 'function' ? RATE * 2 : frames
  const disconnect = () => mixer.master.disconnect()
  signal.addEventListener('abort', disconnect)
  let rendering: Promise<AudioBuffer> | undefined
  let next = 0
  try {
    for (let start = 0; ; start += windowFrames) {
      signal.throwIfAborted()
      const stop = Math.min(start + windowFrames, frames)
      while (next < events.length * loops) {
        const event = events[next % events.length]
        const index = Math.floor(next / events.length) * steps + event.start
        if (index * stepTime >= stop / RATE) break
        mixer.play(event, index * stepTime, (index + event.duration) * stepTime)
        next++
        if (next % 256 === 0) {
          await yieldToUI()
          signal.throwIfAborted()
        }
      }
      const checkpoint = stop < frames ? context.suspend(stop / RATE) : undefined
      if (!rendering) rendering = context.startRendering()
      else await context.resume()
      if (!checkpoint) return await rendering
      await Promise.race([checkpoint, rendering])
      signal.throwIfAborted()
      progress(`Rendering ${Math.floor(100 * stop / frames)}%`)
    }
  } finally {
    // Offline contexts have no close(). On cancellation stop scheduling and
    // drain the disconnected graph so the browser can release the buffer.
    signal.removeEventListener('abort', disconnect)
    disconnect()
    if (rendering && context.state === 'suspended') await context.resume()
  }
}

function header(frames: number) {
  const view = new DataView(new ArrayBuffer(44))
  const dataSize = frames * FRAME_BYTES
  const tag = (at: number, text: string) => new Uint8Array(view.buffer, at, 4).set(new TextEncoder().encode(text))
  tag(0, 'RIFF')
  view.setUint32(4, dataSize + 36, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 2, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * FRAME_BYTES, true)
  view.setUint16(32, FRAME_BYTES, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, dataSize, true)
  return view.buffer
}

const pcm = (sample: number) => Math.max(-32768, Math.min(32767, Math.round(sample * 32768)))

export async function renderWav(project: Project, master: number, loops: number, signal: AbortSignal, progress: Progress) {
  const audio = await render(project, master, loops, signal, progress)
  signal.throwIfAborted()
  const left = audio.getChannelData(0), right = audio.getChannelData(1)
  const parts: BlobPart[] = [header(audio.length)]
  const chunk = RATE * 4
  for (let start = 0; start < audio.length; start += chunk) {
    progress(`Encoding ${Math.floor(100 * start / audio.length)}%`)
    await yieldToUI()
    signal.throwIfAborted()
    const count = Math.min(chunk, audio.length - start)
    const view = new DataView(new ArrayBuffer(count * FRAME_BYTES))
    for (let i = 0; i < count; i++) {
      const frame = start + i
      // Only taper the last 3 ms of the file, never the internal loop joins.
      const gain = Math.min(1, (audio.length - 1 - frame) / (RATE * .003))
      view.setInt16(i * FRAME_BYTES, pcm(left[frame] * gain), true)
      view.setInt16(i * FRAME_BYTES + 2, pcm(right[frame] * gain), true)
    }
    parts.push(new Blob([view.buffer]))
  }
  return new Blob(parts, { type: 'audio/wav' })
}
