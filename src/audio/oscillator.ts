import type { Voice } from './voice'

/** A separate fade keeps cancellation independent of the voice's own envelope. */
export function oscillator(output: AudioNode, when: number) {
  const context = output.context
  const source = context.createOscillator()
  const envelope = context.createGain()
  const gate = context.createGain()
  source.connect(envelope).connect(gate).connect(output)
  let ended = false
  source.onended = () => {
    ended = true
    source.disconnect()
    envelope.disconnect()
    gate.disconnect()
  }
  const voice: Voice = {
    get ended() { return ended },
    cancel() {
      const now = context.currentTime
      if (now <= when) return source.stop(now)
      gate.gain.setValueAtTime(1, now)
      gate.gain.linearRampToValueAtTime(0, now + 0.005)
      source.stop(now + 0.005)
    },
  }
  return { source, level: envelope.gain, voice }
}
