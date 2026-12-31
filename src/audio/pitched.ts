import { attackTime, releaseTime } from './envelope'
import { oscillator } from './oscillator'
import { pitchedPreset } from './pitched-presets'
import type { MusicalEvent } from '../notes'
import type { Strike, Voice } from './voice'

type Note = Extract<MusicalEvent, { kind: 'note' }>

// Reuse each band-limited wavetable within its live or offline context.
const waves = new WeakMap<BaseAudioContext, Map<number[], PeriodicWave>>()
function waveform(context: BaseAudioContext, harmonics: number[]) {
  let bank = waves.get(context)
  if (!bank) waves.set(context, bank = new Map<number[], PeriodicWave>())
  let wave = bank.get(harmonics)
  if (!wave) {
    const sine = new Float32Array([0, ...harmonics])
    wave = context.createPeriodicWave(new Float32Array(sine.length), sine)
    bank.set(harmonics, wave)
  }
  return wave
}

export function playNote({ output, layer, event, when, end }: Strike<Note>): Voice {
  const context = output.context
  const preset = pitchedPreset(layer)
  const [attack, decay, sustain, release] = preset.envelope
  const frequency = 440 * 2 ** ((event.pitch - 69) / 12)
  const wave = waveform(context, preset.harmonics)
  const gate = context.createGain()
  gate.connect(output)
  const parts: (ReturnType<typeof oscillator> & { expires?: number })[] = []

  function part(hz: number, gain: number, rise: number, fall: number, hold: number) {
    const node = oscillator(gate, when)
    const { source, level } = node
    source.frequency.value = hz
    // Even the slowest pad needs a clear attack on a single fast sixteenth.
    const peak = when + Math.min(attackTime(layer.sound.attack, rise), (end - when) / 2)
    level.setValueAtTime(0, when)
    level.linearRampToValueAtTime(gain, peak)
    level.setTargetAtTime(gain * hold, peak, fall)
    // Stop a spent strike at -78 dB even if the key is held for many bars.
    parts.push({ ...node, expires: hold === 0 ? peak + 9 * fall : undefined })
    return source
  }

  const body = part(frequency, preset.unison ? .069 : .095, attack, decay, sustain)
  body.setPeriodicWave(wave)
  if (preset.bend) {
    body.detune.setValueAtTime(preset.bend, when)
    body.detune.setTargetAtTime(0, when, .018)
  }
  if (preset.unison) {
    const second = part(frequency, .038, attack, decay, sustain)
    second.setPeriodicWave(wave)
    second.detune.value = preset.unison
  }
  if (preset.vibrato) {
    const depth = context.createGain()
    depth.gain.setValueAtTime(0, when)
    depth.gain.linearRampToValueAtTime(preset.vibrato, when + .32)
    depth.connect(body.detune)
    const lfo = oscillator(depth, when)
    lfo.source.frequency.value = 5.2
    parts.push(lfo)
    body.addEventListener('ended', () => depth.disconnect())
  }
  for (const [ratio, gain, fall] of preset.strikes ?? []) {
    // High notes can put a tine or mallet resonance above Nyquist.
    if (frequency * ratio < context.sampleRate / 2) {
      part(frequency * ratio, .095 * gain, .002, fall, 0)
    }
  }

  // Retime only key-up. Attack, decay and modulation continue through edits.
  function endAt(time: number, value = layer.sound.release) {
    const tail = releaseTime(value, release)
    gate.gain.cancelScheduledValues(when)
    gate.gain.setValueAtTime(1, time)
    gate.gain.linearRampToValueAtTime(0, time + tail)
    for (const { source, voice, expires } of parts) {
      if (!voice.ended) source.stop(Math.min(time + tail, expires ?? Infinity))
    }
  }
  body.addEventListener('ended', () => gate.disconnect())
  for (const { source } of parts) source.start(when)
  endAt(end)
  return {
    get ended() { return parts.every(part => part.voice.ended) },
    cancel() { for (const { voice } of parts) if (!voice.ended) voice.cancel() },
    endAt,
  }
}
