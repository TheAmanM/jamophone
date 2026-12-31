import { writeFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, setNumber, test } from './workflow/editor'

// Tap the real output on an empty song, before any instruments create gain
// nodes. Measure frames from the Play click, independently of UI frame rates.
async function recorder(page: Page) {
  await createSong(page)
  await button(page, 'Play').click()
  await button(page, 'Pause').click()
  const cdp = await page.context().newCDPSession(page)
  const proto = await cdp.send('Runtime.evaluate', { expression: 'GainNode.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId! })
  const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId!, awaitPromise: true,
    functionDeclaration: `async function () {
      if (this.length !== 1) throw Error('Expected one master gain')
      const [master] = this, ctx = master.context
      const url = URL.createObjectURL(new Blob([\`
        registerProcessor('capture', class extends AudioWorkletProcessor {
          process([channels]) {
            this.port.postMessage([currentFrame, channels[0] || new Float32Array(128)])
            return true
          }
        })
      \`], { type: 'text/javascript' }))
      await ctx.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const tap = new AudioWorkletNode(ctx, 'capture', { numberOfOutputs: 0 })
      master.connect(tap)
      return {
        arm(seconds, event) {
          this.audio = new Promise(resolve => {
            document.addEventListener(event, () => {
              const rate = ctx.sampleRate, start = Math.round(ctx.currentTime * rate)
              const pcm = new Int16Array(Math.ceil(seconds * rate))
              tap.port.onmessage = ({ data: [frame, samples] }) => {
                if (frame < start) return
                for (let i = 0; i < samples.length; i++) pcm[frame - start + i] = samples[i] * 32767
                if (frame - start + samples.length < pcm.length) return
                tap.port.onmessage = null
                let bytes = ''
                for (const byte of new Uint8Array(pcm.buffer)) bytes += String.fromCharCode(byte)
                resolve({ rate, data: btoa(bytes) })
              }
            }, { once: true, capture: true })
          })
        }
      }
    }`,
  })
  expect(exceptionDetails).toBeUndefined()
  return async (name: string, seconds: number, preview?: () => Promise<void>) => {
    await button(page, 'Back to start').click()
    const call = (expression: string) => cdp.send('Runtime.callFunctionOn', {
      objectId: result.objectId!, functionDeclaration: 'function () { return ' + expression + ' }',
      awaitPromise: true, returnByValue: true,
    })
    await call(`this.arm(${seconds}, '${preview ? 'pointerdown' : 'click'}')`)
    if (preview) await preview()
    else await button(page, 'Play').click()
    const { rate, data } = (await call('this.audio')).result.value
    if (!preview) await button(page, 'Pause').click()
    const pcm = Buffer.from(data, 'base64')
    const header = Buffer.from('RIFF....WAVEfmt \x10\0\0\0\x01\0\x01\0........\x02\0\x10\0data....')
    header.writeUInt32LE(pcm.length + 36, 4)
    header.writeUInt32LE(rate, 24)
    header.writeUInt32LE(rate * 2, 28)
    header.writeUInt32LE(pcm.length, 40)
    const path = test.info().outputPath(name + '.wav')
    await writeFile(path, Buffer.concat([header, pcm]))
    await test.info().attach(name + '.wav', { path, contentType: 'audio/wav' })
    return { rate: Number(rate), samples: new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2) }
  }
}

// Allow the transport a short lead on Play. Measure the rhythm from the
// first audible attack so startup latency cannot mask drift between hits.
function firstStrike(samples: Int16Array, rate: number, step: number) {
  const first = samples.findIndex(v => Math.abs(v) > 260)
  expect(first).toBeGreaterThanOrEqual(Math.floor(step))
  expect(first - step).toBeLessThan(rate * 0.05)
  return first
}

const instruments = [
  { name: 'Drum kit', presets: ['Studio', 'Dusty', 'Electronic'], rows: ['Kick', 'Snare', 'Clap', 'Tom', 'Hat', 'Open hat', 'Crash'] },
  { name: 'Bongos', presets: ['Dry', 'Room'], rows: ['Low', 'Low slap', 'High', 'High slap'] },
  { name: 'Shakers', presets: ['Maracas', 'Egg', 'Tambourine'], rows: ['Shake', 'Accent', 'Roll'] },
]

for (const { name, presets, rows } of instruments) {
  test(`${name} rows and presets sound distinct and strike on time`, async ({ page }) => {
    test.setTimeout(60_000)
    const record = await recorder(page)
    await setNumber(page, 'Loop', 1)
    await setNumber(page, 'Tempo', 60)
    await (await addLayer(page, name)).click()
    for (const [i, row] of rows.entries()) await draw(page, row, i * 2 + 1)
    const sounds = new Map<string, number[]>()
    for (const preset of presets) {
      await button(page, 'Sound').click()
      await page.getByRole('radio', { name: preset, exact: true }).check()
      await button(page, 'Done').click()
      const { samples, rate } = await record(preset, rows.length * 0.5 + 0.15)
      const first = firstStrike(samples, rate, rate / 4)
      for (const [i, row] of rows.entries()) {
        const label = preset + ' ' + row
        const beat = first + Math.round(0.5 * i * rate)
        const from = beat - Math.round(0.05 * rate)
        const start = from + samples.subarray(from).findIndex(v => Math.abs(v) > 260)
        expect(Math.abs(start - beat) / rate, label).toBeLessThan(0.005)
        // Compare amplitude, high frequencies and drum pitch in 10 ms slices.
        const shape: number[] = []
        for (let j = 0; j < 35; j++) {
          const window = samples.subarray(start + Math.round(j * rate / 100), start + Math.round((j + 1) * rate / 100))
          shape.push(Math.sqrt(window.reduce((s, v) => s + v * v, 0) / window.length))
          for (const lag of [1, Math.round(rate * 0.003)]) {
            const difference = window.subarray(lag).reduce((s, v, k) => s + (v - window[k]) ** 2, 0)
            shape.push(Math.sqrt(difference / (window.length - lag)))
          }
        }
        expect(Math.max(...shape), label).toBeGreaterThan(180)
        for (const [other, previous] of sounds) {
          const difference = shape.reduce((s, v, k) => s + Math.abs(v - previous[k]), 0)
          const total = shape.reduce((s, v, k) => s + v + previous[k], 0)
          expect(difference / total, label + ' vs ' + other).toBeGreaterThan(0.04)
        }
        sounds.set(label, shape)
      }
    }
  })
}

test('a drawn tambourine roll and its sequenced hit use the same sound', async ({ page }) => {
  const record = await recorder(page)
  await button(page, 'Settings').click()
  await page.getByRole('switch', { name: 'Hear notes as I draw' }).check()
  await button(page, 'Done').click()
  await setNumber(page, 'Tempo', 120)
  await (await addLayer(page, 'Shakers')).click()
  await button(page, 'Sound').click()
  await page.getByRole('radio', { name: 'Tambourine' }).check()
  await button(page, 'Done').click()
  const preview = await record('Preview', 0.7, () => draw(page, 'Roll', 1))
  const playback = await record('Sequenced', 0.7)
  const strike = (pcm: Int16Array) => {
    const start = pcm.findIndex(v => Math.abs(v) > 260)
    expect(start).toBeGreaterThanOrEqual(0)
    return pcm.subarray(start, start + Math.round(playback.rate * 0.4))
  }
  const heard = strike(preview.samples), played = strike(playback.samples)
  const error = heard.reduce((s, v, k) => s + (v - played[k]) ** 2, 0)
  expect(error / played.reduce((s, v) => s + v * v, 0)).toBeLessThan(0.01)
})

test('fast kicks retrigger under overlapping cymbals at 220 bpm', async ({ page }) => {
  const record = await recorder(page)
  await setNumber(page, 'Loop', 1)
  await setNumber(page, 'Tempo', 220)
  await (await addLayer(page, 'Drum kit')).click()
  await draw(page, 'Kick', 1, 12)
  await draw(page, 'Crash', 5)
  await draw(page, 'Crash', 9)
  const { samples, rate } = await record('Fast repeats', 1)
  const step = rate * 15 / 220
  const onset = firstStrike(samples, rate, step)
  // Match the initial kick against every expected attack in the mixed signal.
  const first = samples.subarray(onset, onset + Math.round(rate * 0.02))
  const energy = first.reduce((s, v) => s + v * v, 0)
  for (let i = 1; i <= 12; i++) {
    const start = onset + Math.round(step * (i - 1))
    let match = 0, offset = 0
    const radius = Math.round(rate * 0.005)
    for (let delta = -radius; delta <= radius; delta++) {
      const score = first.reduce((s, v, k) => s + samples[start + delta + k] * v, 0) / energy
      if (score > match) { match = score; offset = delta }
    }
    expect(match, 'kick ' + i).toBeGreaterThan(0.7)
    expect(Math.abs(offset) / rate, 'kick time ' + i).toBeLessThan(0.002)
    const hit = samples.subarray(start, start + first.length)
    const treble = hit.reduce((s, v, k) => s + Math.abs(v - (hit[k - 1] ?? v)), 0) / hit.length
    if (i === 5 || i === 9) expect(treble).toBeGreaterThan(300)
    if (i === 6 || i === 10) expect(treble).toBeGreaterThan(200)
  }
})
