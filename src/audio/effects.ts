import type { Sound } from '../model'

export function ramp(param: AudioParam, value: number, now: number) {
  const current = param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(current, now)
  param.linearRampToValueAtTime(value, now + .008)
}

// Leave headroom at the summing node. Restore unity below the knee and
// smoothly bound dense chords without a compressor's lookahead latency.
export const HEADROOM = 8
const curve = Float32Array.from({ length: 16385 }, (_, i) => {
  const x = (i / 8192 - 1) * HEADROOM
  const excess = Math.max(0, Math.abs(x) - .65)
  return excess === 0 ? x : Math.sign(x) * (.65 + .3 * Math.tanh(excess / .3))
})

export function mixBus(context: BaseAudioContext, master: GainNode) {
  const bus = context.createWaveShaper()
  bus.curve = curve
  bus.connect(master)
  return bus
}

// Early reflections grow into a larger room as the send increases. Fixed,
// uneven delay times avoid pitch bends while dragging the Room slider.
const reflections = [.007, .013, .019, .043, .071, .113, .173]
function amount(space: number, index: number) {
  return (index < 3 ? (space / 100) ** 2 : Math.max(0, (space - 25) / 75)) * .25 * .87 ** index
}

export function effects(context: BaseAudioContext, output: GainNode, sound: Sound) {
  const tone = context.createBiquadFilter()
  const cutoff = (value: number) => Math.min(context.sampleRate * .48, 240 * 2 ** (value / 8))
  tone.frequency.value = cutoff(sound.tone)
  tone.Q.value = -3
  const shelf = context.createBiquadFilter()
  shelf.type = 'highshelf'
  shelf.frequency.value = 1800
  shelf.gain.value = (sound.tone - 55) * .15
  tone.connect(shelf).connect(output)

  const taps = reflections.map((time, i) => {
    const delay = context.createDelay(.2)
    const wet = context.createGain()
    delay.delayTime.value = time
    wet.gain.value = amount(sound.space, i)
    shelf.connect(delay).connect(wet).connect(output)
    return wet
  })
  return {
    input: tone,
    update(next: Sound, now: number) {
      if (sound.tone !== next.tone) {
        ramp(tone.frequency, cutoff(next.tone), now)
        ramp(shelf.gain, (next.tone - 55) * .15, now)
      }
      if (sound.space !== next.space) {
        taps.forEach((wet, i) => ramp(wet.gain, amount(next.space, i), now))
      }
      sound = next
    },
    dispose() {
      // Fade the old returns on pause/seek, leaving the new ones empty.
      for (const wet of taps) ramp(wet.gain, 0, context.currentTime)
      setTimeout(() => {
        shelf.disconnect()
        taps.forEach(wet => wet.disconnect())
      }, 40)
    },
  }
}
