import { readFile, writeFile } from 'node:fs/promises'
import { expect, type TestInfo } from '@playwright/test'
import { button, draw, expectNotes, addLayer, createSong, grid, saved, setNumber, test } from './editor'
import { observeOutput } from './output'

async function saveMeasurements(info: TestInfo, data: object) {
  const path = info.outputPath('signal.json')
  await writeFile(path, JSON.stringify(data, null, 2))
  await info.attach('signal.json', { path, contentType: 'application/json' })
}

test('hear a repeating piano note before and after editing pitch and volume', async ({ page }, info) => {
  const measure = await observeOutput(page)
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await setNumber(page, 'Tempo', 120)
  const piano = await addLayer(page, 'Piano')
  await piano.click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'C4', 0, 5)
  await expectNotes(page, '60:0')
  await button(page, 'Play').click()
  const before = await measure(/^[234]$/)
  const rest = await measure(/^1[345]$/)
  const repeat = await measure(/^[234]$/)
  await button(page, 'Pause').click()

  await button(page, 'Back to start').click()
  await button(page, 'Undo').click()
  await expectNotes(page)
  await draw(page, 'C5', 0, 5)
  await expectNotes(page, '72:0')
  await button(page, 'Sound').click()
  const volume = page.getByRole('slider', { name: 'Volume', exact: true })
  await expect(volume).toHaveValue('80')
  await volume.press('Home')
  await volume.press('PageUp')
  await volume.press('PageUp')
  await expect(volume).toHaveValue('20')
  await button(page, 'Done').click()
  await button(page, 'Play').click()
  const after = await measure(/^[234]$/)
  await button(page, 'Pause').click()
  await saveMeasurements(info, { before, rest, repeat, after })
  for (const side of ['left', 'right'] as const) {
    for (const note of [before, repeat, after]) expect(note[side].rms).toBeGreaterThan(0.001)
    expect(rest[side].rms).toBeLessThan(before[side].rms * 0.01)
    expect(Math.abs(before[side].hz - 261.63)).toBeLessThan(5)
    expect(Math.abs(repeat[side].hz - 261.63)).toBeLessThan(5)
    expect(Math.abs(after[side].hz - 523.25)).toBeLessThan(5)
    expect(after[side].rms / before[side].rms).toBeLessThan(0.5)
  }
  // Compare matching musical positions, allowing one sixteenth for sampling within a step.
  const elapsed = repeat.seconds - before.seconds - (repeat.step - before.step) * 0.125
  expect(Math.abs(elapsed - 2)).toBeLessThan(0.15)
})

test('mute, solo and restore a stereo mix while playing', async ({ page }, info) => {
  const measure = await observeOutput(page)
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await setNumber(page, 'Tempo', 120)
  for (const [name, key, pan] of [['Piano', 'C4', 'Home'], ['Synth', 'C5', 'End']]) {
    await (await addLayer(page, name)).click()
    await expect(grid(page)).toBeFocused()
    await draw(page, key, 0, 15)
    await button(page, 'Sound').click()
    // Square has a stable fundamental. Soft saw's detuned voices can make its
    // second harmonic the largest FFT bin partway through a held note.
    if (name === 'Synth') await page.getByRole('radio', { name: 'Square', exact: true }).check()
    await page.getByRole('slider', { name: 'Left / right' }).press(pan)
    await button(page, 'Done').click()
    await button(page, 'Back to the arrangement').click()
  }
  await button(page, 'Play').click()
  const full = await measure(/^[345]$/)
  // Stay in the arrangement and keep playback running through every mix change.
  async function toggle(name: string) {
    await button(page, name).click()
    await expect(button(page, 'Pause')).toBeVisible()
    return measure(/^([3-9]|1[0-4])$/)
  }
  const pianoMuted = await toggle('Mute Piano')
  const silent = await toggle('Mute Synth')
  const synthMuted = await toggle('Mute Piano')
  const unmuted = await toggle('Mute Synth')
  const solo = await toggle('Solo Synth')
  const restored = await toggle('Solo Synth')
  await button(page, 'Pause').click()
  await saveMeasurements(info, { full, pianoMuted, silent, synthMuted, unmuted, solo, restored })
  for (const mix of [full, synthMuted, unmuted, restored]) {
    expect(mix.left.rms).toBeGreaterThan(0.001)
    expect(Math.abs(mix.left.hz - 261.63)).toBeLessThan(5)
  }
  for (const mix of [full, pianoMuted, unmuted, solo, restored]) {
    expect(mix.right.rms).toBeGreaterThan(0.001)
    expect(Math.abs(mix.right.hz - 523.25)).toBeLessThan(5)
  }
  for (const channel of [pianoMuted.left, silent.left, silent.right, synthMuted.right, solo.left]) {
    expect(channel.rms).toBeLessThan(0.00001)
  }
})

test('return focus after shortcuts, Escape, the Back button and browser Back', async ({ page }) => {
  await createSong(page)
  const strip = await addLayer(page, 'Piano')
  await strip.press('Enter')
  await expect(grid(page)).toBeFocused()
  await page.keyboard.press('?')
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(grid(page)).toBeFocused()
  async function reopenFromKeyboard() {
    // A strip can briefly receive focus, then lose it as visibility changes.
    await expect(strip).toBeVisible()
    await expect.poll(() => strip.evaluate(el => el.getAnimations().length)).toBe(0)
    await expect(strip).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(grid(page)).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await reopenFromKeyboard()
  await button(page, 'Back to the arrangement').click()
  await reopenFromKeyboard()
  await page.goBack()
  await reopenFromKeyboard()
})

test('reload a shortened song, back it up and edit an independent restored copy', async ({ page }, info) => {
  await createSong(page)
  const piano = await addLayer(page, 'Piano')
  await setNumber(page, 'Loop', 16)
  await piano.click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'C4', 255)
  await draw(page, 'C5', 2)
  await expectNotes(page, '60:255', '72:2')
  await setNumber(page, 'Loop', 1)
  await expectNotes(page, '72:2')
  await saved(page)
  await page.reload()
  await expect(grid(page)).toHaveAccessibleName(/^Piano notes/)
  await expect(page.getByRole('textbox', { name: /^Loop\b/ })).toHaveValue('1')
  await expectNotes(page, '72:2')
  await button(page, 'Back to the arrangement').click()
  await button(page, 'Export').click()
  await page.getByRole('radio', { name: /^Project/ }).check()
  const pending = page.waitForEvent('download')
  await button(page, 'Download project').click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('Untitled.jamophone.json')
  const path = info.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  await info.attach('backup', { path, contentType: 'application/json' })
  const backup = JSON.parse(await readFile(path, 'utf8'))
  expect(backup).toMatchObject({ version: 2, project: {
    name: 'Untitled', bars: 1, layers: [{ instrument: 'piano', cells: expect.arrayContaining([60255, 72002]) }],
  } })
  expect(backup.project.layers[0].cells).toHaveLength(2)

  await button(page, 'All projects').click()
  const picker = page.waitForEvent('filechooser')
  await button(page, 'Import from file').click()
  await (await picker).setFiles(path)
  await expect(button(page, 'Untitled copy, project options')).toBeVisible()
  await button(page, 'Edit Piano, 1 note in this loop').click()
  await expectNotes(page, '72:2')
  await setNumber(page, 'Loop', 16)
  await expectNotes(page, '60:255', '72:2')
  await draw(page, 'C4', 4)
  await expectNotes(page, '60:4', '60:255', '72:2')
  await saved(page)
  await page.goto('/')
  await button(page, 'View projects').click()
  await expect(page.getByRole('listitem').getByRole('heading')).toHaveText(['Untitled copy', 'Untitled'])
  await button(page, 'Continue “Untitled copy”').click()
  await button(page, 'Edit Piano, 3 notes in this loop').click()
  await expectNotes(page, '60:4', '60:255', '72:2')
  await button(page, 'Back to the arrangement').click()
  await button(page, 'All projects').click()
  await button(page, 'Open Untitled').click()
  await expect(page.getByRole('textbox', { name: /^Loop\b/ })).toHaveValue('1')
  await button(page, 'Edit Piano, 1 note in this loop').click()
  await setNumber(page, 'Loop', 16)
  await expectNotes(page, '60:255', '72:2')
})
