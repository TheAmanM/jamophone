import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, grid, saved, setNumber, test } from './workflow/editor'

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })

async function listen(page: Page) {
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await setNumber(page, 'Tempo', 40)
  for (const name of ['Play', 'Pause', 'Back to start']) await button(page, name).click()
  const cdp = await page.context().newCDPSession(page)
  const proto = await cdp.send('Runtime.evaluate', { expression: 'GainNode.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId! })
  const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId!, awaitPromise: true,
    functionDeclaration: `async function () {
      if (this.length !== 1) throw Error('Expected one master gain')
      const [master] = this, context = master.context
      const url = URL.createObjectURL(new Blob([\`
        registerProcessor('stereo-levels', class extends AudioWorkletProcessor {
          last = -Infinity
          strikes = 0
          edge = 0
          previous = [0, 0]
          silent = [0, 0]
          process([channels]) {
            const peak = [0, 0]
            for (let i = 0; i < 128; i++) {
              const left = Math.abs(channels[0]?.[i] || 0), right = Math.abs(channels[1]?.[i] || 0)
              for (let channel = 0; channel < 2; channel++) {
                const value = channel === 0 ? left : right
                peak[channel] = Math.max(peak[channel], value)
                if (value === 0) {
                  if (++this.silent[channel] === 8) this.edge = Math.max(this.edge, this.previous[channel])
                } else {
                  if (this.silent[channel] >= 8) this.edge = Math.max(this.edge, value)
                  this.silent[channel] = 0
                  this.previous[channel] = value
                }
              }
              if (Math.max(left, right) > 0.001) {
                if (currentFrame + i - this.last > sampleRate * 0.06) this.strikes++
                this.last = currentFrame + i
              }
            }
            this.port.postMessage({ peak, strikes: this.strikes, edge: this.edge, time: currentTime })
            return true
          }
        })
      \`], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const meter = new AudioWorkletNode(context, 'stereo-levels', { numberOfOutputs: 0 })
      master.connect(meter)
      function sample(duration) {
        const start = context.currentTime + 0.025, peaks = [0, 0]
        return new Promise(resolve => {
          meter.port.onmessage = ({ data }) => {
            if (data.time < start) return
            for (const i of [0,1]) peaks[i] = Math.max(peaks[i], data.peak[i])
            if (data.time >= start + duration) resolve({ peaks, strikes: data.strikes, edge: data.edge })
          }
        })
      }
      return { context, sample }
    }`,
  })
  expect(exceptionDetails).toBeUndefined()
  async function read(expression: string) {
    const reply = await cdp.send('Runtime.callFunctionOn', {
      objectId: result.objectId!, returnByValue: true, awaitPromise: true,
      functionDeclaration: `function () { return this.${expression} }`,
    })
    expect(reply.exceptionDetails).toBeUndefined()
    return reply.result.value
  }
  return {
    sample: (seconds = 0.08): Promise<{ peaks: number[]; strikes: number; edge: number }> => read(`sample(${seconds})`),
    state: () => read('context.state'),
  }
}

test('soloing the last layer clears all solos and preserves mutes across reloads', async ({ page }) => {
  await createSong(page)
  await addLayer(page, 'Piano')
  await addLayer(page, 'Synth')
  await addLayer(page, 'Drum kit')
  await button(page, 'Mute Piano').click()
  await button(page, 'Solo Piano').click()
  await button(page, 'Solo Synth').click()
  const active = page.getByRole('button', { name: /^Solo /, pressed: true })
  await expect(active).toHaveCount(2)
  await button(page, 'Solo Drum kit').click()
  await expect(active).toHaveCount(0)
  await saved(page)
  await page.reload()
  await expect(button(page, 'Mute Piano')).toHaveAttribute('aria-pressed', 'true')
  await expect(active).toHaveCount(0)
})

test('live stereo mix, layer isolation, ghost notes and removing sounding layers', async ({ page }) => {
  const { sample, state } = await listen(page)
  const click = (name: string | RegExp) => button(page, name).click()
  async function channels(left: boolean, right: boolean) {
    const { peaks } = await sample()
    for (const [i, heard] of [left, right].entries()) {
      if (heard) expect(peaks[i]).toBeGreaterThan(0.001)
      else expect(peaks[i]).toBeLessThan(0.00001)
    }
  }
  for (const [name, side] of [['Piano', 'Home'], ['Synth', 'End']]) {
    await (await addLayer(page, name)).click()
    await draw(page, 'C4', 0, 15)
    await click('Sound')
    await slider(page, 'Left / right').press(side)
    await click('Done')
    await click('Back to the arrangement')
  }
  await click('Play')
  await channels(true, true)
  await click('Solo Synth')
  await channels(false, true)
  await click('Mute Piano')
  await click(/^Edit Piano,/)
  await expect(grid(page).locator('[data-ghost]')).toHaveCount(1)
  await channels(true, false)
  await click('Ghost notes')
  await channels(true, false)
  await click('Switch to Synth')
  await channels(false, true)
  await click('Switch to Piano')
  await page.keyboard.press('Shift+L')
  await channels(false, true)
  await click('Back to the arrangement')
  await expect(button(page, 'Mute Piano')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Solo Synth')).toHaveAttribute('aria-pressed', 'true')
  await click('Solo Synth')
  await channels(false, true)
  await click('Mute Piano')
  await slider(page, 'Synth volume').press('Home')
  await channels(true, false)
  await click('Piano sound settings')
  await slider(page, 'Left / right').press('End')
  await channels(false, true)
  await click('Done')
  await click('Settings')
  await slider(page, 'Master volume').press('Home')
  await channels(false, false)
  await slider(page, 'Master volume').press('End')
  await channels(false, true)
  await click('Done')
  await click('Piano options')
  await page.getByRole('menuitem', { name: 'Remove layer' }).click()
  expect((await sample(0.4)).peaks).toEqual([0, 0])
  await click('Undo')
  await channels(false, true)
  await click('Pause')
  await channels(false, false)
  expect((await sample()).edge).toBeLessThan(0.001)
  await click('Play')
  await channels(false, true)
  await click('All projects')
  await expect.poll(state).toBe('closed')
})

test('one preview per drawing gesture, none for erasing, undo or disabled previews', async ({ page }) => {
  const { sample } = await listen(page)
  const count = async (n: number) => expect((await sample(0.4)).strikes).toBe(n)
  await (await addLayer(page, 'Piano')).click()
  await draw(page, 'C4', 0)
  await count(0)
  await button(page, 'Settings').click()
  await page.getByText('Hear notes as I draw').click()
  await button(page, 'Done').click()
  await draw(page, 'C4', 3, 12)
  await count(1)
  await draw(page, 'C4', 6)
  await button(page, 'Undo').click()
  await count(1)
  await grid(page).press('ArrowUp')
  await grid(page).press('Enter')
  await count(2)
  await button(page, 'Back to the arrangement').click()
  await (await addLayer(page, 'Drum kit')).click()
  await draw(page, 'Kick', 0)
  await count(3)
  await draw(page, 'Kick', 0)
  await count(3)
  await button(page, 'Settings').click()
  await slider(page, 'Master volume').press('Home')
  await button(page, 'Done').click()
  await draw(page, 'Snare', 2)
  await count(3)
  await page.reload()
  await button(page, 'Settings').click()
  await expect(slider(page, 'Master volume')).toHaveValue('0')
  await expect(page.getByRole('switch', { name: 'Hear notes as I draw' })).toBeChecked()
})
