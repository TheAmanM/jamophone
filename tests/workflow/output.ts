import { expect, type Page } from '@playwright/test'
import { ruler } from './editor'

// Observe the final connections. Always forward the original call and return
// value, leaving the actual destination and playback path intact.
export async function observeOutput(page: Page) {
  const tap = await page.evaluateHandle(() => {
    const meters = new Map<AudioContext, { input: ChannelSplitterNode; left: AnalyserNode; right: AnalyserNode }>()
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, source: AudioNode, args) {
        const result = Reflect.apply(connect, source, args)
        const context = source.context
        if (context instanceof AudioContext && args[0] === context.destination) {
          let meter = meters.get(context)
          if (!meter) {
            const input = context.createChannelSplitter(2)
            const channel = (index: number) => {
              const analyser = new AnalyserNode(context, { fftSize: 8192, smoothingTimeConstant: 0 })
              input.connect(analyser, index)
              return analyser
            }
            meter = { input, left: channel(0), right: channel(1) }
            meters.set(context, meter)
          }
          Reflect.apply(connect, source, [meter.input, args[1] ?? 0])
        }
        return result
      },
    })
    return meters
  })

  return async function measure(steps: RegExp) {
    const playhead = ruler(page)
    // Measure only samples rendered after this action and its short fader ramp.
    // The audio clock must advance through an entire new FFT window.
    const earliest = await tap.evaluate(meters => {
      for (const [context, meter] of meters) {
        if (context.state === 'running') return context.currentTime + 0.025 + meter.left.fftSize / context.sampleRate
      }
      return 0
    })
    const capture = () => playhead.evaluate((element, { meters, steps, earliest }) => {
      const step = element.getAttribute('aria-valuenow')
      if (step === null || !steps.test(step)) return null
      const active = [...meters].filter(([context]) => context.state === 'running')
      if (active.length !== 1) throw Error(`Expected one running destination, found ${active.length}`)
      const [[context, meter]] = active
      if (context.currentTime < earliest) return null
      function sample(channel: AnalyserNode) {
        const pcm = new Float32Array(channel.fftSize)
        channel.getFloatTimeDomainData(pcm)
        const rms = Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length)
        const bins = new Float32Array(channel.frequencyBinCount)
        channel.getFloatFrequencyData(bins)
        const peak = bins.indexOf(Math.max(...bins))
        return { rms, hz: peak * context.sampleRate / channel.fftSize }
      }
      return { step: Number(step), seconds: context.currentTime, left: sample(meter.left), right: sample(meter.right) }
    }, { meters: tap, steps, earliest })
    let sample: Awaited<ReturnType<typeof capture>>
    await expect.poll(async () => sample = await capture(), { intervals: [30] }).not.toBeNull()
    return sample!
  }
}
