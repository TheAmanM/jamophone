import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, setNumber, test } from './workflow/editor'

// Tap the empty project's master before adding channels, as in the transport
// checks. Keep the destination connected and record actual rendered samples.
async function listen(page: Page) {
  await createSong(page)
  await setNumber(page, 'Tempo', 120)
  await button(page, 'Play').click()
  await button(page, 'Pause').click()
  await button(page, 'Back to start').click()
  const cdp = await page.context().newCDPSession(page)
  const proto = await cdp.send('Runtime.evaluate', { expression: 'GainNode.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId! })
  const tap = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId!, awaitPromise: true,
    functionDeclaration: `async function () {
      if (this.length !== 1) throw Error('Expected only the empty master')
      const [master] = this, context = master.context
      const url = URL.createObjectURL(new Blob([\`
        registerProcessor('recorder', class extends AudioWorkletProcessor {
          process([channels]) {
            this.port.postMessage([currentFrame, channels[0] ?? new Float32Array(128)])
            return true
          }
        })
      \`], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const recorder = new AudioWorkletNode(context, 'recorder', { numberOfOutputs: 0 })
      const record = {
        rate: context.sampleRate, samples: null,
        arm(start) {
          this.samples = []
          this.clickFrame = null
          if (start !== 'click') return
          document.addEventListener('click', () => {
            this.clickFrame = Math.round(context.currentTime * this.rate)
          }, { capture: true, once: true })
        },
      }
      recorder.port.onmessage = ({ data: [frame, block] }) => {
        const samples = record.samples
        if (!samples) return
        if (!samples.length) {
          if (!block.some(v => Math.abs(v) > .0001)) return
          record.firstFrame = frame
        }
        samples.push(...block)
      }
      master.connect(recorder)
      return record
    }`,
  })
  expect(tap.exceptionDetails).toBeUndefined()
  // A loaded editor should still play every preset with no sound files available.
  await page.context().setOffline(true)
  const read = async (expression: string) => {
    const response = await cdp.send('Runtime.callFunctionOn', {
      objectId: tap.result.objectId!, returnByValue: true,
      functionDeclaration: 'function () { return ' + expression + ' }',
    })
    expect(response.exceptionDetails).toBeUndefined()
    return response.result.value
  }
  const rate: number = await read('this.rate')
  return async (action: () => Promise<void>, seconds = .46, start: 'onset' | 'click' = 'onset') => {
    await read(`this.arm('${start}')`)
    await action()
    // Audio blocks can arrive late. Align the samples by their render frames.
    await expect.poll(() => read('this.samples.length'), { intervals: [50], message: 'audible onset' }).toBeGreaterThan(0)
    const offset: number = start === 'click' ? await read('this.clickFrame - this.firstFrame') : 0
    if (start === 'click') expect(offset).toBeGreaterThanOrEqual(rate * .05)
    await expect.poll(() => read('this.samples.length'), { intervals: [50] }).toBeGreaterThan(offset + rate * seconds)
    const samples: number[] = await read('this.samples')
    await read('this.samples = null')
    return (from: number, to: number) => samples.slice(offset + Math.round(from * rate), offset + Math.round(to * rate))
  }
}

function rms(samples: number[]) {
  return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
}

// Magnitude at a particular pitch, independent of starting phase.
function amplitude(samples: number[], seconds: number, hz: number) {
  let real = 0, imag = 0
  const step = 2 * Math.PI * hz * seconds / samples.length
  samples.forEach((v, i) => {
    real += v * Math.cos(step * i)
    imag += v * Math.sin(step * i)
  })
  return Math.hypot(real, imag) * 2 / samples.length
}

const instruments = ['Piano', 'Synth', 'Marimba', 'Bells', 'Strings', 'Guitar', 'Bass', 'Flute', 'Trumpet']
for (const instrument of instruments) {
  test(`${instrument} presets have distinct sounds and match their drawn previews`, async ({ page }) => {
    const record = await listen(page)
    await button(page, 'Settings').click()
    await page.getByRole('switch', { name: 'Hear notes as I draw' }).check()
    await button(page, 'Done').click()
    // "Strings" is both a family and an instrument.
    await button(page, 'Add instrument').click()
    await page.getByRole('group', { name: 'Instrument', exact: true })
      .locator('label').filter({ has: page.getByText(instrument, { exact: true }) }).click()
    await button(page, 'Add ' + instrument.toLowerCase()).click()
    await button(page, `Edit ${instrument}, 0 notes in this loop`).click()
    await page.locator('[data-ui~="keys"]').getByText('C4', { exact: true }).scrollIntoViewIfNeeded()
    await button(page, 'Sound').click()
    const choices = page.getByRole('group', { name: 'Sound', exact: true }).locator('label')
    const presets = await choices.allTextContents()
    expect(presets).toHaveLength(['Piano', 'Synth'].includes(instrument) ? 4 : 3)
    const sounds: number[][] = []
    for (const name of presets) {
      await choices.getByRole('radio', { name, exact: true }).check()
      await button(page, 'Done').click()
      const preview = await record(() => draw(page, 'C4', 0))
      const playback = await record(() => button(page, 'Play').click())
      await button(page, 'Pause').click()
      await button(page, 'Back to start').click()

      // Measure the first sixteenth, then listen for a clean release.
      const signature = (sample: typeof playback) => {
        expect(rms(sample(0, .07)), name).toBeGreaterThan(.002)
        expect(rms(sample(.41, .46)), name).toBeLessThan(.0001)
        const tone = sample(.02, .12)
        const partials = Array.from({ length: 9 }, (_, i) => amplitude(tone, .1, 261.626 * (i + 1)))
        expect(partials[0], name).toBeGreaterThan(.002)
        return partials.map(v => v / partials[0])
      }
      const heard = signature(playback)
      const distance = (other: number[]) => Math.hypot(...other.map((v, i) => v - heard[i]))
      expect(distance(signature(preview)), name).toBeLessThan(.06)
      for (const previous of sounds) expect(distance(previous), name).toBeGreaterThan(.1)
      sounds.push(heard)
      await page.locator('[data-ui~="view"]:not([inert])').getByRole('button', { name: 'Undo', exact: true }).click()
      if (sounds.length < presets.length) await button(page, 'Sound').click()
    }
  })
}

test('sustain a chord across the keyboard, then silence all voices on pause', async ({ page }) => {
  const record = await listen(page)
  await button(page, 'Settings').click()
  await page.getByRole('switch', { name: /Name every key/ }).check()
  await button(page, 'Done').click()
  await (await addLayer(page, 'Piano')).click()
  for (const key of ['C1', 'E4', 'B7']) {
    await page.locator('[data-ui~="keys"]').getByText(key, { exact: true }).scrollIntoViewIfNeeded()
    await draw(page, key, 0, 15)
  }
  const playback = await record(() => button(page, 'Play').click(), .9)
  const chord = playback(.5, .9)
  for (const hz of [32.7, 329.63, 3951.07]) expect(amplitude(chord, .4, hz)).toBeGreaterThan(.003)
  // Hold the mouse down longer than the silence window to exercise late clicks.
  const paused = await record(() => button(page, 'Pause').click({ delay: 250 }), .25, 'click')
  await expect(button(page, 'Play')).toBeVisible()
  expect(rms(paused(-.05, 0))).toBeGreaterThan(.002)
  expect(rms(paused(.15, .25))).toBeLessThan(.0001)
})
