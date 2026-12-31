import type { Layer } from '../model'
import type { MusicalEvent } from '../notes'
import { playVoice } from './voice'

interface Channel {
  layer: Layer
  volume: number
  input: GainNode
  panner: StereoPannerNode
}

// A short fade also covers rapid slider changes and changes of solo group.
function ramp(param: AudioParam, value: number, now: number) {
  const current = param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(current, now)
  param.linearRampToValueAtTime(value, now + 0.008)
}

/** For offline rendering, omit auditionId and call play for each timed event.
 * Live voices stay in phase behind closed faders when switching Layer / All. */
export class Mixer {
  readonly master: GainNode
  private channels = new Map<string, Channel>()
  private level: number

  constructor(private context: BaseAudioContext, layers: Layer[], master: number, auditionId?: string) {
    this.master = context.createGain()
    this.level = master
    this.master.gain.value = master / 100
    this.master.connect(context.destination)
    this.update(layers, master, auditionId)
  }

  update(layers: Layer[], master: number, auditionId?: string) {
    const now = this.context.currentTime
    if (this.level !== master) ramp(this.master.gain, master / 100, now)
    this.level = master
    const solo = layers.some(l => l.solo)
    const next = new Map<string, Channel>()
    for (const layer of layers) {
      const audible = auditionId === undefined ? !layer.mute && (!solo || layer.solo) : layer.id === auditionId
      const volume = audible ? layer.volume / 100 : 0
      const pan = layer.sound.pan / 100
      let channel = this.channels.get(layer.id)
      if (!channel) {
        const input = this.context.createGain()
        const panner = this.context.createStereoPanner()
        input.gain.value = volume
        panner.pan.value = pan
        input.connect(panner).connect(this.master)
        channel = { input, panner, layer, volume }
      } else {
        if (channel.volume !== volume) ramp(channel.input.gain, volume, now)
        if (channel.layer.sound.pan !== layer.sound.pan) ramp(channel.panner.pan, pan, now)
        channel.layer = layer
        channel.volume = volume
      }
      next.set(layer.id, channel)
    }
    for (const [id, channel] of this.channels) {
      if (next.has(id)) continue
      // Scheduler cancels the sources. Let their gates finish before detaching.
      ramp(channel.input.gain, 0, now)
      setTimeout(() => channel.panner.disconnect(), 40)
    }
    this.channels = next
  }

  play(event: MusicalEvent, when: number, end: number) {
    const { input, layer } = this.channels.get(event.layerId)!
    return playVoice({ layer, event, output: input, when, end })
  }
}
