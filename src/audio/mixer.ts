import type { Layer } from '../model'
import type { MusicalEvent } from '../notes'
import { effects, HEADROOM, mixBus, ramp } from './effects'
import { playVoice } from './voice'

interface Channel {
  layer: Layer
  volume: number
  fader: GainNode
  fx: ReturnType<typeof effects>
  panner: StereoPannerNode
}

/** For offline rendering, omit auditionId and call play for each timed event.
 * Live voices stay in phase behind closed faders when switching Layer / All. */
export class Mixer {
  readonly master: GainNode
  readonly bus: WaveShaperNode
  private channels = new Map<string, Channel>()
  private level: number

  constructor(private context: BaseAudioContext, layers: Layer[], master: number, auditionId?: string) {
    this.master = context.createGain()
    this.bus = mixBus(context, this.master)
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
      const volume = audible ? layer.volume / 100 / HEADROOM : 0
      const pan = layer.sound.pan / 100
      let channel = this.channels.get(layer.id)
      if (!channel) {
        const fader = this.context.createGain()
        const panner = this.context.createStereoPanner()
        fader.gain.value = volume
        panner.pan.value = pan
        fader.connect(panner).connect(this.bus)
        channel = { fader, panner, layer, volume, fx: effects(this.context, fader, layer.sound) }
      } else {
        if (channel.volume !== volume) ramp(channel.fader.gain, volume, now)
        if (channel.layer.sound.pan !== layer.sound.pan) ramp(channel.panner.pan, pan, now)
        channel.fx.update(layer.sound, now)
        channel.layer = layer
        channel.volume = volume
      }
      next.set(layer.id, channel)
    }
    for (const [id, channel] of this.channels) {
      if (next.has(id)) continue
      // Scheduler cancels the sources. Let their gates finish before detaching.
      ramp(channel.fader.gain, 0, now)
      setTimeout(() => channel.panner.disconnect(), 40)
    }
    this.channels = next
  }

  sound(id: string) { return this.channels.get(id)?.layer.sound }

  clearRoom() {
    for (const channel of this.channels.values()) {
      channel.fx.dispose()
      channel.fx = effects(this.context, channel.fader, channel.layer.sound)
    }
  }

  play(event: MusicalEvent, when: number, end: number) {
    const { fx, layer } = this.channels.get(event.layerId)!
    return playVoice({ layer, event, output: fx.input, when, end })
  }
}
