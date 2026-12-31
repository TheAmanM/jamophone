import { expect, type Page } from '@playwright/test'
import { ruler } from './editor'

// Observe the final connections. Always forward the original call and return
// value, leaving the actual destination and playback path intact.
export async function observeOutput(page: Page) {
  const tap = await page.evaluateHandle(() => {
    const meters = new Map<AudioContext, AnalyserNode>()
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, source: AudioNode, args) {
        const result = Reflect.apply(connect, source, args)
        const context = source.context
        if (context instanceof AudioContext && args[0] === context.destination) {
          let meter = meters.get(context)
          if (!meter) {
            meter = new AnalyserNode(context, { fftSize: 8192, smoothingTimeConstant: 0 })
            meters.set(context, meter)
          }
          Reflect.apply(connect, source, [meter, args[1] ?? 0])
        }
        return result
      },
    })
    return meters
  })

  return async function measure(steps: RegExp) {
    const playhead = ruler(page)
    const capture = () => playhead.evaluate((element, { meters, steps }) => {
      const step = element.getAttribute('aria-valuenow')
      if (step === null || !steps.test(step)) return null
      const active = [...meters].filter(([context]) => context.state === 'running')
      if (active.length !== 1) throw Error(`Expected one running destination, found ${active.length}`)
      const [[context, meter]] = active
      const pcm = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(pcm)
      const rms = Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length)
      const bins = new Float32Array(meter.frequencyBinCount)
      meter.getFloatFrequencyData(bins)
      const peak = bins.indexOf(Math.max(...bins))
      return {
        step, seconds: context.currentTime, rms,
        hz: peak * context.sampleRate / meter.fftSize,
      }
    }, { meters: tap, steps })
    let sample: Awaited<ReturnType<typeof capture>>
    await expect.poll(async () => sample = await capture(), { intervals: [30] }).not.toBeNull()
    return sample!
  }
}
