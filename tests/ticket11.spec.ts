import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, ruler, setNumber, test } from './workflow/editor'

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const toggle = (page: Page, name: string) => page.getByRole('switch', { name, exact: true })

// Branch from the empty project's only gain, leaving the real speakers
// connected. Collect peak, energy and sample-to-sample jumps per audio block.
type Block = { time: number; peak: number; rms: number; jump: number }
async function meter(page: Page) {
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await setNumber(page, 'Tempo', 200)
  for (const name of ['Play', 'Pause', 'Back to start']) await button(page, name).click()
  const cdp = await page.context().newCDPSession(page)
  const proto = await cdp.send('Runtime.evaluate', { expression: 'GainNode.prototype' })
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId! })
  const tap = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId!, awaitPromise: true,
    functionDeclaration: `async function () {
      if (this.length !== 1) throw Error('Expected one empty master')
      const [master] = this, context = master.context, blocks = []
      const url = URL.createObjectURL(new Blob([\`
        registerProcessor('levels', class extends AudioWorkletProcessor {
          previous = 0
          process([channels]) {
            let peak = 0, sum = 0, jump = 0
            for (const x of channels[0] || []) {
              peak = Math.max(peak, Math.abs(x))
              sum += x*x
              jump = Math.max(jump, Math.abs(x - this.previous))
              this.previous = x
            }
            this.port.postMessage({ time: currentTime, peak, jump, rms: Math.sqrt(sum / 128) })
            return true
          }
        })
      \`], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const meter = new AudioWorkletNode(context, 'levels', { numberOfOutputs: 0 })
      meter.port.onmessage = ({data}) => blocks.push(data)
      master.connect(meter)
      const capture = { blocks, context, start: 0, arm() {
        this.start = context.currentTime
        const mark = () => {
          this.start = context.currentTime
          document.removeEventListener('keydown', mark, true)
          document.removeEventListener('click', mark, true)
        }
        document.addEventListener('click', mark, true)
        document.addEventListener('keydown', mark, true)
      } }
      return capture
    }`,
  })
  expect(tap.exceptionDetails).toBeUndefined()
  async function read(expression: string) {
    const result = await cdp.send('Runtime.callFunctionOn', {
      objectId: tap.result.objectId!, returnByValue: true,
      functionDeclaration: 'function () { return this.' + expression + ' }',
    })
    expect(result.exceptionDetails).toBeUndefined()
    return result.result.value
  }
  return async (duration: number, action?: () => Promise<void>, duringCount?: () => Promise<void>): Promise<Block[]> => {
    if (action) {
      await read('arm()')
      await action()
    }
    const start = await read(action ? 'start' : 'context.currentTime')
    const until = (time: number) => expect.poll(() => read('blocks.at(-1)?.time'), { intervals: [50] }).toBeGreaterThan(start + time)
    if (duringCount) {
      await until(.45)
      await duringCount()
    }
    await until(duration)
    const data: Block[] = await read('blocks.splice(0)')
    return data.filter(b => b.time >= start && b.time < start + duration)
  }
}

function onsets(data: Block[]) {
  const attacks: number[] = []
  let last = -Infinity
  for (const { time, peak } of data) {
    if (peak < .002) continue
    if (time - last > .06) attacks.push(time)
    last = time
  }
  return attacks.map(t => t - attacks[0])
}

test('four count beats before the first note, then ordinary loop wraps and live metronome', async ({ page }) => {
  const record = await meter(page)
  const click = (name: string) => button(page, name).click()
  await (await addLayer(page, 'Piano')).click()
  await draw(page, 'C4', 0)
  await click('Settings')
  await toggle(page, 'Count in for one bar').check()
  await click('Done')
  const beats = onsets(await record(2.65, () => click('Play'), async () => {
    expect(await ruler(page).getAttribute('aria-valuenow')).toBe('0')
  }))
  expect(beats).toHaveLength(6)
  for (const [i, beat] of [0, .3, .6, .9, 1.2, 2.4].entries()) expect(Math.abs(beats[i] - beat)).toBeLessThan(.01)
  await click('Settings')
  await toggle(page, 'Metronome').check()
  await click('Done')
  const seek = await record(1.1, () => click('Back to start'))
  const ticks = onsets(seek.filter(b => b.time > seek[0].time + .01))
  expect(ticks).toHaveLength(4)
  ticks.forEach((beat, i) => expect(Math.abs(beat - .3 * i)).toBeLessThan(.01))
  await click('Pause')
  expect(onsets(await record(.4))).toHaveLength(0)
  await page.reload()
  await click('Settings')
  for (const label of ['Count in for one bar', 'Metronome']) await expect(toggle(page, label)).toBeChecked()
})

test('fades, reflections, tone and preset affect the rendered signal without abrupt jumps', async ({ page }) => {
  const record = await meter(page)
  const click = (name: string) => button(page, name).click()
  await setNumber(page, 'Tempo', 120)
  await (await addLayer(page, 'Synth')).click()
  await draw(page, 'C4', 0, 3)
  async function play(attack: string, release: string, room: string) {
    await click('Sound')
    await slider(page, 'Fade in').press(attack)
    await slider(page, 'Fade out').press(release)
    await slider(page, 'Room').press(room)
    await click('Done')
    await click('Back to start')
    const data = await record(1, () => click('Play'))
    await click('Pause')
    const start = data.find(b => b.peak > .0001)!.time
    return (from: number, to: number) => Math.max(...data.filter(b => b.time >= start + from && b.time < start + to).map(b => b.rms))
  }
  const dry = await play('Home', 'Home', 'Home')
  const room = await play('Home', 'Home', 'End')
  const slow = await play('End', 'End', 'Home')
  expect(dry(.01, .025)).toBeGreaterThan(slow(.01, .025) * 4)
  expect(dry(.55, .65)).toBeLessThan(.00001)
  expect(room(.55, .65)).toBeGreaterThan(.001)
  expect(room(.72, .8)).toBeLessThan(.00001)
  expect(slow(.72, .8)).toBeGreaterThan(.002)

  await setNumber(page, 'Tempo', 40)
  await draw(page, 'C4', 4, 15)
  await click('Sound')
  await slider(page, 'Fade in').press('Home')
  await click('Done')
  await click('Back to start')
  await click('Play')
  await click('Sound')
  async function change(action: () => Promise<void>) {
    const data = await record(.25, action)
    expect(Math.max(...data.map(b => b.jump))).toBeLessThan(.04)
    return Math.max(...data.slice(-25).map(b => b.jump))
  }
  const dark = await change(() => slider(page, 'Tone').press('Home'))
  const bright = await change(() => slider(page, 'Tone').press('End'))
  expect(bright).toBeGreaterThan(2 * dark)
  const square = await change(() => page.getByRole('radio', { name: 'Square' }).check())
  expect(Math.abs(square - bright)).toBeGreaterThan(.0005)
  await change(() => slider(page, 'Room').press('End'))
  await click('Done')
  await click('Pause')
  expect(Math.max(...(await record(.25)).slice(6).map(b => b.peak))).toBeLessThan(.00001)
})

test('only the system default is offered without authorized devices', async ({ page }) => {
  const record = await meter(page)
  await button(page, 'Settings').click()
  const output = page.getByRole('combobox', { name: 'Play through' })
  await expect(output).toBeDisabled()
  await expect(output.locator('option')).toHaveText(['System default'])
  await toggle(page, 'Metronome').check()
  await button(page, 'Done').click()
  const beats = onsets(await record(.82, () => button(page, 'Play').click()))
  expect(beats).toHaveLength(3)
})

test('full-level drum rolls with long tails and a bright room stay below full scale', async ({ page }) => {
  const record = await meter(page)
  await setNumber(page, 'Tempo', 220)
  await (await addLayer(page, 'Drum kit')).click()
  for (const row of ['Kick', 'Snare', 'Clap', 'Tom', 'Hat', 'Open hat', 'Crash']) await draw(page, row, 0, 15)
  await button(page, 'Sound').click()
  for (const label of ['Volume', 'Tone', 'Fade out', 'Room']) await slider(page, label).press('End')
  for (const label of ['Left / right', 'Fade in']) await slider(page, label).press('Home')
  await button(page, 'Done').click()
  const data = await record(1.6, () => button(page, 'Play').click())
  const peak = Math.max(...data.map(b => b.peak))
  expect(peak).toBeGreaterThan(.8)
  expect(peak).toBeLessThan(.96)
})
