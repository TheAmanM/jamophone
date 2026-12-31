import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, grid, ruler, setNumber, test } from './workflow/editor'

// Attach a silent meter to Chromium's real Web Audio output before adding layers.
// No application imports, synthetic clock, or replacement audio APIs.
async function listen(page: Page, stereo = false) {
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await button(page, 'Play').click()
  await button(page, 'Pause').click()
  await button(page, 'Back to start').click()
  const cdp = await page.context().newCDPSession(page)
  const proto = await cdp.send('Runtime.evaluate', { expression: 'GainNode.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId! })
  const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId!, awaitPromise: true,
    functionDeclaration: `async function () {
      if (this.length !== 1) throw Error('Expected one master gain on the empty project')
      const [master] = this, context = master.context
      const url = URL.createObjectURL(new Blob([\`
        registerProcessor('meter', class extends AudioWorkletProcessor {
          last = [-Infinity, -Infinity]
          process([channels]) {
            for (let ch = 0; ch < ${stereo ? 2 : 1}; ch++) {
              const data = channels[ch] || []
              for (let i = 0; i < data.length; i++) {
                if (Math.abs(data[i]) < 0.003) continue
                const time = (currentFrame + i) / sampleRate
                if (time - this.last[ch] > 0.03) this.port.postMessage({ time, ch })
                this.last[ch] = time
              }
              if (currentTime - this.last[ch] > 0.03 && Number.isFinite(this.last[ch])) {
                this.port.postMessage({ time: null, ch })
                this.last[ch] = -Infinity
              }
            }
            return true
          }
        })
      \`], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const meter = new AudioWorkletNode(context, 'meter', { numberOfOutputs: 0 })
      const record = { meter, context, times: [], channels: [], sounding: [false, false], steps: [] }
      meter.port.onmessage = e => {
        const { time, ch } = e.data
        record.sounding[ch] = time !== null
        if (time !== null) {
          record.times.push(time)
          record.channels.push(ch)
          const ruler = document.querySelector('[data-ui~="view"]:not([inert]) [data-ui~="ruler"]')
          record.steps.push(Number(ruler.getAttribute('aria-valuenow')))
        }
      }
      master.connect(meter)
      return record
    }`,
  })
  expect(exceptionDetails).toBeUndefined()
  const read = async (expression: string) => {
    const reply = await cdp.send('Runtime.callFunctionOn', {
      objectId: result.objectId!, returnByValue: true, awaitPromise: true,
      functionDeclaration: 'function () { return ' + expression + ' }',
    })
    expect(reply.exceptionDetails).toBeUndefined()
    return reply.result.value
  }
  return {
    times: async (): Promise<number[]> => read('this.times'),
    steps: async (): Promise<number[]> => read('this.steps'),
    channels: async (): Promise<number[]> => read('this.channels'),
    sounding: async (): Promise<boolean> => read('this.sounding.some(Boolean)'),
    suspend: () => read('this.context.suspend()'),
  }
}

for (const bpm of [150, 220]) {
  test(`20 audible wraps at ${bpm} bpm`, async ({ page }) => {
    test.setTimeout(60_000)
    // Meter the instruments separately. A kick tail can still be ringing
    // when the piano attacks at 220 bpm, leaving no gap in a mono mix.
    const audio = await listen(page, true)
    await setNumber(page, 'Tempo', bpm)
    for (const [instrument, key, start, pan] of [['Piano', 'C4', 0, 'Home'], ['Drum kit', 'Kick', 4, 'End']] as const) {
      await (await addLayer(page, instrument)).click()
      for (const step of [start, start + 8]) await draw(page, key, step)
      await button(page, 'Sound').click()
      await page.getByRole('slider', { name: 'Left / right' }).press(pan)
      await button(page, 'Done').click()
      await button(page, 'Back to the arrangement').click()
    }
    await button(page, 'Play').click()
    await expect.poll(async () => (await audio.times()).length, { timeout: 40_000 }).toBeGreaterThanOrEqual(81)
    await button(page, 'Pause').click()
    const times = await audio.times()
    expect(await audio.channels()).toEqual(times.map((_, i) => i % 2))
    const errors = times.map((time, i) => Math.abs(time - times[0] - i * 60 / bpm))
    const worst = Math.max(...errors)
    console.log(bpm, 'bpm, maximum onset error (ms)', (1000 * worst).toFixed(2))
    expect(worst).toBeLessThan(0.015)
    const steps = await audio.steps()
    expect(steps.length).toBeGreaterThanOrEqual(81)
    // The UI can trail the rendering thread by a frame at a beat boundary.
    const matched = steps.filter((step, i) => [15, 0, 1].includes((step + 16 - i % 4 * 4) % 16))
    expect(matched.length / steps.length).toBeGreaterThan(0.95)
  })
}

test('recover after the browser suspends audio', async ({ page }) => {
  const audio = await listen(page)
  await (await addLayer(page, 'Piano')).click()
  await draw(page, 'C4', 0, 15)
  await button(page, 'Play').click()
  await expect.poll(audio.times).toHaveLength(1)
  await audio.suspend()
  await expect(page.getByRole('status')).toContainText('press Play')
  const stopped = await ruler(page).getAttribute('aria-valuenow')
  await button(page, 'Play').click()
  await expect(button(page, 'Pause')).toBeVisible()
  await expect(ruler(page)).not.toHaveAttribute('aria-valuenow', stopped!)
})

test('change tempo, edit, pause, resume, scrub and restart a sustained note', async ({ page }) => {
  const audio = await listen(page)
  await setNumber(page, 'Tempo', 40)
  await (await addLayer(page, 'Piano')).click()
  await draw(page, 'C4', 0, 15)
  await button(page, 'Play').click()
  await expect.poll(audio.sounding).toBe(true)
  await setNumber(page, 'Tempo', 60)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', /^[2-9]$/)
  expect(await audio.times()).toHaveLength(1)
  await grid(page).press('Control+a')
  await page.keyboard.press('Delete')
  await expect.poll(audio.sounding).toBe(false)
  await button(page, 'Undo').click()
  await expect.poll(audio.sounding).toBe(true)
  await button(page, 'Pause').click()
  const paused = await ruler(page).getAttribute('aria-valuenow')
  await expect.poll(audio.sounding).toBe(false)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', paused!)
  await page.keyboard.press('Space')
  await expect.poll(audio.sounding).toBe(true)

  const box = (await ruler(page).boundingBox())!
  await page.mouse.move(box.x + box.width * 0.76, box.y + box.height / 2)
  await page.mouse.down()
  await expect.poll(audio.sounding).toBe(false)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '12')
  await page.mouse.up()
  await expect.poll(audio.sounding).toBe(true)
  await button(page, 'Back to start').click()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', /^[01]$/)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', /^[2-4]$/)
  expect(await audio.sounding()).toBe(true)
  await button(page, 'Pause').click()
  await expect.poll(audio.sounding).toBe(false)
})
