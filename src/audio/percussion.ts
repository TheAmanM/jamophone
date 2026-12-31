import { rowLabel, type Layer } from '../model'
import type { MusicalEvent } from '../notes'
import type { Strike, Voice } from './voice'

type Hit = Extract<MusicalEvent, { kind: 'hit' }>

// Synthesize each one-shot once. Buffer sources resample the same waveform for
// the device and OfflineAudioContext, even when their sample rates differ.
const rate = 44100
const samples = new Map<string, AudioBuffer>()

class Drum {
  pcm = new Float32Array(0)
  private seed = 1

  constructor(private attack: number, private release: number) {}

  // Times in milliseconds. Fade the last few samples to true silence.
  private mix(ms: number, level: number, sample: () => number, delay = 0, attack = 0.6) {
    const start = Math.round(delay * rate / 1000)
    // Stretch the decay, keeping tuning and the timing of rolls intact.
    const length = Math.round(ms * rate / 1000 * (.2 + this.release * .02))
    if (this.pcm.length < start + length) {
      const longer = new Float32Array(start + length)
      longer.set(this.pcm)
      this.pcm = longer
    }
    const fade = this.attack <= 8 ? .2 + (attack - .2) * this.attack / 8 : attack + ((this.attack - 8) / 92) ** 2 * 100
    const rise = Math.min(length / 3, fade * rate / 1000)
    const decay = Math.exp(-5 / length)
    for (let i = 0; i < length; i++) {
      this.pcm[start + i] += sample() * level * Math.min(1, i / rise, (length - i - 1) / 64)
      if (i >= rise) level *= decay
    }
  }

  // A head starts under tension, then drops rapidly towards its resting pitch.
  tone(hz: number, ms: number, level: number, bend = 0) {
    let phase = 0
    const fall = Math.exp(-1 / (0.012 * rate))
    this.mix(ms, level, () => {
      phase += 2 * Math.PI * (hz + bend) / rate
      bend *= fall
      return Math.sin(phase)
    })
  }

  // Seeded white noise through a band-pass biquad. Compensate for bandwidth
  // so narrow rattles and broad splashes have comparable energy.
  noise(hz: number, q: number, ms: number, level: number, delay = 0, attack = 0.6) {
    const angle = 2 * Math.PI * hz / rate
    const alpha = Math.sin(angle) / (2 * q)
    const b = alpha / (1 + alpha)
    const a1 = 2 * Math.cos(angle) / (1 + alpha)
    const a2 = (alpha - 1) / (1 + alpha)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    this.mix(ms, level / Math.sqrt(b), () => {
      this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
      const x = this.seed / 0x80000000 - 1
      const y = b * (x - x2) + a1 * y1 + a2 * y2
      x2 = x1
      x1 = x
      y2 = y1
      y1 = y
      return y
    }, delay, attack)
  }
}

function kit(d: Drum, row: string, preset: string) {
  const electronic = preset === 'Electronic'
  const dusty = preset === 'Dusty'
  const tune = dusty ? 0.86 : electronic ? 1.2 : 1
  const brightness = dusty ? 0.56 : electronic ? 1.24 : 1
  switch (row) {
    case 'Kick':
      d.tone(electronic ? 45 : 58 * tune, electronic ? 630 : 295, 0.22, electronic ? 230 : 130)
      d.tone(114 * tune, 135, electronic ? 0.015 : 0.05, 84)
      d.noise(2800 * brightness, 1, 28, 0.055)
      break
    case 'Snare':
      d.tone(181 * tune, 185, 0.115, 65)
      d.tone(323 * tune, 114, 0.052, 46)
      d.noise(3250 * brightness, 0.7, electronic ? 320 : 235, 0.105)
      break
    case 'Clap':
      for (const delay of [0, 10, 21, 34]) d.noise(1140 * brightness, 1.4, 31, 0.119, delay)
      d.noise(1700 * brightness, 0.85, electronic ? 390 : 224, 0.078, 34)
      break
    case 'Tom':
      d.tone(109 * tune, 393, 0.17, electronic ? 170 : 51)
      d.tone(174 * tune, 249, 0.07, 62)
      d.noise(1560 * brightness, 0.9, 51, 0.048)
      break
    default: {
      const crash = row === 'Crash'
      const length = crash ? 1350 : row === 'Open hat' ? 543 : 89
      d.noise(8100 * brightness, 1.8, length, 0.06)
      d.noise((crash ? 2900 : 5580) * brightness, 2.6, length * 0.7, 0.048)
      // Inharmonic metal resonances, more prominent on the drum machine.
      for (const hz of [3161, 4283, 5747, 7321]) {
        d.tone(hz * brightness, length * 0.65, electronic ? 0.024 : 0.009)
      }
      if (crash) d.noise(4700 * brightness, 1.5, 1100, 0.05, 0, 34)
    }
  }
  if (dusty) {
    // Darken and saturate the whole kit like an overdriven tape recording.
    let previous = 0
    for (let i = 0; i < d.pcm.length; i++) {
      previous = 0.58 * previous + 0.42 * d.pcm[i]
      d.pcm[i] = 0.21 * Math.tanh(previous * 7)
    }
  }
}

function bongo(d: Drum, row: string, preset: string) {
  const slap = row.endsWith('slap')
  const low = row.startsWith('Low')
  const hz = low ? 208 : 332
  const sustain = low ? 1 : 0.75
  d.tone(hz, (slap ? 102 : 289) * sustain, slap ? 0.066 : 0.155, 48)
  d.tone(hz * 1.59, (slap ? 122 : 188) * sustain, 0.068, 62)
  d.tone(hz * 2.14, 93 * sustain, slap ? 0.094 : 0.032, 83)
  d.noise(hz * 6, 1.1, (slap ? 98 : 37) * sustain, slap ? 0.096 : 0.048)
  if (preset === 'Room') {
    // Short, uneven reflections of the actual strike.
    const dry = d.pcm
    const room = new Float32Array(dry.length + Math.ceil(rate * 0.19))
    room.set(dry)
    for (const ms of [17, 29, 48, 78, 112, 151, 189]) {
      const offset = Math.round(ms * rate / 1000)
      const gain = 0.4 * Math.exp(-ms / 80)
      for (let i = 0; i < dry.length; i++) room[offset + i] += gain * dry[i]
    }
    d.pcm = room
  }
}

function shaker(d: Drum, row: string, preset: string) {
  const egg = preset === 'Egg'
  const tambourine = preset === 'Tambourine'
  const roll = row === 'Roll'
  const accent = row === 'Accent'
  const hz = egg ? 3750 : tambourine ? 8200 : 6200
  const level = accent ? 0.09 : roll ? 0.043 : 0.057
  const length = egg ? 84 : tambourine ? 283 : 145
  for (const delay of roll ? [0, 39, 80, 118, 159, 197] : [0]) {
    d.noise(hz, egg ? 1.3 : 2.1, length, level, delay, accent ? 1 : 5)
    d.noise(hz * 0.62, 3, length * 0.7, level * 0.67, delay + 8, 4)
    if (tambourine) {
      for (const ring of [3880, 5310, 6890]) d.noise(ring, 58, 310, level * 0.49, delay)
    }
  }
  if (accent) d.noise(hz * 0.47, 1.2, 42, 0.064)
}

function sampleFor(layer: Layer, hit: number) {
  const row = rowLabel(layer, hit)
  const { preset, attack, release } = layer.sound
  const key = [layer.instrument, preset, row, attack, release].join('/')
  const cached = samples.get(key)
  if (cached) return cached

  const drum = new Drum(attack, release)
  if (layer.instrument === 'bongos') bongo(drum, row, preset)
  else if (layer.instrument === 'maracas') shaker(drum, row, preset)
  else kit(drum, row, preset)
  const buffer = new AudioBuffer({ length: drum.pcm.length, sampleRate: rate, numberOfChannels: 1 })
  buffer.copyToChannel(drum.pcm, 0)
  // Bound the cache even when sweeping a slider while playing.
  if (samples.size >= 96) samples.delete(samples.keys().next().value!)
  samples.set(key, buffer)
  return buffer
}

export function playHit({ output, layer, event, when }: Strike<Hit>): Voice {
  const context = output.context
  const source = context.createBufferSource()
  source.buffer = sampleFor(layer, event.hit)
  const gate = context.createGain()
  source.connect(gate).connect(output)
  let ended = false
  source.onended = () => {
    ended = true
    source.disconnect()
    gate.disconnect()
  }
  // The cell locates the attack. Let the tail overlap later strikes.
  source.start(when)
  return {
    get ended() { return ended },
    cancel() {
      const now = context.currentTime
      if (now <= when) return source.stop(now)
      gate.gain.setValueAtTime(1, now)
      gate.gain.linearRampToValueAtTime(0, now + 0.005)
      source.stop(now + 0.005)
    },
  }
}
