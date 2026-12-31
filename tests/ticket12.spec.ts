import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, grid, setNumber, test } from './workflow/editor'

const loops = (page: Page, count: number) => page.getByRole('radio', { name: `${count}×`, exact: true })

async function download(page: Page, count: number, seconds: number) {
  await expect(page.getByRole('radio', { name: /^WAV/ })).toBeChecked()
  await loops(page, count).check()
  const pending = page.waitForEvent('download')
  await button(page, 'Download WAV').press('Enter')
  const file = await pending
  expect(file.suggestedFilename()).toBe('Untitled.wav')
  const bytes = await readFile(await file.path())
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
  expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8)
  expect(bytes.toString('ascii', 8, 16)).toBe('WAVEfmt ')
  expect(bytes.readUInt16LE(20)).toBe(1)
  expect(bytes.readUInt16LE(22)).toBe(2)
  expect(bytes.readUInt16LE(34)).toBe(16)
  expect(bytes.toString('ascii', 36, 40)).toBe('data')
  expect(bytes.readUInt32LE(40)).toBe(bytes.length - 44)
  const rate = bytes.readUInt32LE(24)
  expect(rate).toBe(48000)
  expect(Math.abs((bytes.length - 44) / 4 - rate * seconds)).toBeLessThanOrEqual(1)
  return bytes
}

test('decode two four-bar loops with stereo attacks, ringing joins and silent beats', async ({ page }) => {
  await createSong(page)
  await setNumber(page, 'Tempo', 120)
  await setNumber(page, 'Loop', 4)
  await button(page, 'Settings').click()
  await page.getByRole('switch', { name: 'Metronome' }).check()
  await page.getByRole('switch', { name: 'Count in for one bar' }).check()
  await button(page, 'Done').click()
  for (const instrument of ['Piano', 'Drum kit']) {
    await (await addLayer(page, instrument)).click()
    await expect(grid(page)).toBeFocused()
    if (instrument === 'Piano') {
      await draw(page, 'C4', 0, 3)
      await draw(page, 'C5', 16, 19)
    } else {
      await draw(page, 'Kick', 8, 9)
      await draw(page, 'Kick', 63)
    }
    await button(page, 'Sound').click()
    await page.getByRole('slider', { name: 'Left / right' }).press(instrument === 'Piano' ? 'Home' : 'End')
    await button(page, 'Done').click()
    await button(page, 'Back to the arrangement').click()
  }

  await button(page, 'Export').click()
  const file = await download(page, 2, 16)
  // Decode the browser's actual download at its native rate.
  const result = await page.evaluate(async base64 => {
    const input = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(input.buffer)
    const left = audio.getChannelData(0), right = audio.getChannelData(1)
    function peak(channel: Float32Array, from: number, to: number) {
      let max = 0
      for (let i = Math.round(from * 48000); i < Math.round(to * 48000); i++) max = Math.max(max, Math.abs(channel[i]))
      return max
    }
    return {
      length: audio.length,
      join: Math.abs(right[384000] - right[383999]),
      tail: peak(right, 8, 8.03),
      last: right.at(-1),
      loops: [0, 8].map(t => ({
        piano: [0, 2].map(s => peak(left, t + s, t + s + .05)),
        drums: [1, 1.125, 7.875].map(s => peak(right, t + s, t + s + .04)),
        rest: [peak(left, t + 3, t + 7.875), peak(right, t + 3, t + 7.875)],
        leakage: [peak(left, t + 1, t + 1.5), peak(right, t + 2, t + 2.5)],
      })),
    }
  }, file.toString('base64'))
  expect(result.length).toBe(16 * 48000)
  for (const loop of result.loops) {
    for (const peak of [...loop.piano, ...loop.drums]) expect(peak).toBeGreaterThan(.02)
    expect(loop.rest).toEqual([0, 0])
    expect(loop.leakage).toEqual([0, 0])
  }
  expect(result.tail).toBeGreaterThan(.001)
  expect(result.join).toBeLessThan(.003)
  expect(result.last).toBe(0)
})

test('round only the final sample frame and honor mute, solo and master level', async ({ page }) => {
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await setNumber(page, 'Tempo', 137)
  await (await addLayer(page, 'Piano')).click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'C4', 0, 2)
  await button(page, 'Back to the arrangement').click()
  const arrangement = page.url()
  await button(page, 'Export').click()
  const exportPath = page.url().slice(arrangement.length)
  const one = await download(page, 1, 240 / 137)

  await (await addLayer(page, 'Drum kit')).click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'Snare', 9)
  await button(page, 'Back to the arrangement').click()
  await button(page, 'Solo Piano').click()
  await button(page, 'Settings').click()
  const master = page.getByRole('slider', { name: 'Master volume' })
  await master.press('Home')
  for (let i = 0; i < 5; i++) await master.press('PageUp')
  await expect(master).toHaveValue('50')
  await button(page, 'Done').click()
  // Open the same dialog by address over the auditioning layer. Its snare
  // should stay silent in the file because the arrangement solos Piano.
  await button(page, 'Edit Drum kit, 1 note in this loop').click()
  await expect(page.getByRole('radio', { name: 'Layer', exact: true })).toBeChecked()
  await page.goto(page.url() + exportPath)
  const four = await download(page, 4, 4 * 240 / 137)
  function peak(file: Buffer, from: number, to: number) {
    let max = 0
    for (let i = Math.round(from * 48000); i < Math.round(to * 48000); i++) max = Math.max(max, Math.abs(file.readInt16LE(44 + i * 4)))
    return max
  }
  const full = peak(one, 0, .2)
  expect(full).toBeGreaterThan(100)
  for (let i = 0; i < 4; i++) {
    const t = i * 240 / 137
    expect(peak(four, t, t + .2) / full).toBeCloseTo(.5, 2)
    expect(peak(four, t + .9, t + 1.5)).toBe(0)
  }
  await button(page, 'Back to the arrangement').click()
  await button(page, 'Mute Piano').click()
  await button(page, 'All projects').click()
  await button(page, 'Options for Untitled').click()
  await page.getByRole('menuitem', { name: 'Export' }).click()
  const eight = await download(page, 8, 8 * 240 / 137)
  expect(eight.subarray(44).every(b => b === 0)).toBe(true)
})

test('cancel a progressing render, then download just the replacement', async ({ page }) => {
  await createSong(page)
  await setNumber(page, 'Loop', 16)
  await setNumber(page, 'Tempo', 40)
  await (await addLayer(page, 'Synth')).click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'C4', 0, 255)
  await button(page, 'Back to the arrangement').click()
  const downloads: string[] = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await button(page, 'Export').click()
  await loops(page, 8).check()
  await button(page, 'Download WAV').press('Enter')
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText(/^Rendering [1-9]\d?%$/)
  await expect(loops(page, 1)).toBeDisabled()
  await button(page, 'Cancel').press('Enter')
  await download(page, 1, 96)
  expect(downloads).toEqual(['Untitled.wav'])
})
