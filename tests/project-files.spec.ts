import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import type { ProjectDocument } from '../src/project-document'
import { addLayer, button, createSong, draw, expectNotes, grid, setNumber, test } from './workflow/editor'

async function download(page: Page, tile?: string) {
  if (tile) {
    await button(page, `Options for ${tile}`).click()
    await page.getByRole('menuitem', { name: 'Export' }).click()
  } else {
    await button(page, 'Export').click()
  }
  const dialog = page.getByRole('dialog', { name: /^Export / })
  await dialog.getByRole('radio', { name: /^Project/ }).check()
  const pending = page.waitForEvent('download')
  await button(page, 'Download project').click()
  const file = await pending
  expect(file.suggestedFilename()).toMatch(/\.jamophone\.json$/)
  const buffer = await readFile(await file.path())
  await expect(dialog).toHaveCount(0)
  return { buffer, doc: JSON.parse(buffer.toString()) as ProjectDocument }
}

async function openFile(page: Page, buffer: Buffer) {
  const pending = page.waitForEvent('filechooser')
  await button(page, 'Import from file').press('Enter')
  await (await pending).setFiles({ name: 'song.jamophone.json', mimeType: 'application/json', buffer })
}

test('restore an empty download from Welcome in a clean browser profile', async ({ page, browser, baseURL }) => {
  await createSong(page)
  const { buffer, doc } = await download(page)
  expect(doc.project.layers).toEqual([])
  const fresh = await browser.newPage({ baseURL })
  try {
    await fresh.goto('/')
    await openFile(fresh, buffer)
    await expect(button(fresh, 'Add instrument')).toBeVisible()
    const restored = (await download(fresh)).doc
    expect(restored.project.id).not.toBe(doc.project.id)
    expect(restored).toEqual({ version: 2, project: { ...doc.project, id: expect.any(String), editedAt: expect.any(Number) } })
  } finally {
    await fresh.close()
  }
})

test('restore independent layers, sound, mix, retriggers and hidden steps after reload', async ({ page }) => {
  await createSong(page)
  await setNumber(page, 'Tempo', 123)
  await (await addLayer(page, 'Piano')).click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'C4', 0, 4)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+Enter')
  await draw(page, 'C5', 60)
  await expectNotes(page, '60:0', '60:1', '72:60')
  await setNumber(page, 'Loop', 1)
  await button(page, 'Back to the arrangement').click()
  await button(page, 'Piano sound settings').click()
  await page.getByRole('radio', { name: 'Grand' }).check()
  await button(page, 'Done').click()
  await (await addLayer(page, 'Drum kit')).click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'Kick', 0, 1)
  await button(page, 'Back to the arrangement').click()
  await button(page, 'Mute Drum kit').click()
  const { buffer, doc } = await download(page)
  expect(Object.keys(doc).sort()).toEqual(['project', 'version'])
  expect(Object.keys(doc.project).sort()).toEqual(['bars', 'bpm', 'editedAt', 'id', 'layers', 'name'])
  expect(doc).toMatchObject({ version: 2, project: { bars: 1, bpm: 123, layers: [
    { instrument: 'piano', sound: { preset: 'Grand' }, cells: [60000, 60001, 60002, 60003, 60004, 72060], retriggers: [60001] },
    { instrument: 'drums', cells: [0, 1], mute: true },
  ] } })
  await button(page, 'All projects').click()
  await openFile(page, buffer)
  await expect(button(page, 'Untitled copy, project options')).toBeVisible()
  await expect(page.getByText('Saved in this browser', { exact: true })).toHaveCount(1)
  await page.reload()
  const copy = (await download(page)).doc.project
  expect(copy.id).not.toBe(doc.project.id)
  expect(copy.layers).toEqual(doc.project.layers.map(layer => ({ ...layer, id: expect.any(String) })))
  for (const layer of doc.project.layers) expect(copy.layers.map(l => l.id)).not.toContain(layer.id)
  await button(page, 'Edit Piano, 2 notes in this loop').click()
  await expectNotes(page, '60:0', '60:1')
  await setNumber(page, 'Loop', 4)
  await expectNotes(page, '60:0', '60:1', '72:60')
  await button(page, 'Back to the arrangement').click()
  await button(page, 'All projects').click()
  expect((await download(page, doc.project.name)).doc).toEqual(doc)
})

test('reject corrupt, oversized and unsupported files without changing the library', async ({ page }) => {
  await createSong(page)
  await addLayer(page, 'Piano')
  const { buffer, doc } = await download(page)
  await button(page, 'All projects').click()
  const invalid = structuredClone(doc)
  invalid.project.layers[0].retriggers = [60001]
  const crowded = structuredClone(doc)
  crowded.project.layers = Array.from({ length: 129 }, (_, i) => ({ ...doc.project.layers[0], id: `piano-${i}` }))
  const cases: [Buffer, string][] = [
    [buffer.subarray(0, -1), 'Can’t read this file'],
    [Buffer.from(JSON.stringify(invalid)), 'Invalid Jamophone project'],
    [Buffer.from(JSON.stringify({ ...doc, version: 99 })), 'Unsupported Jamophone project version'],
    [Buffer.from(JSON.stringify(crowded)), 'up to 128 layers'],
    [Buffer.concat([buffer, Buffer.alloc(5 * 1024 * 1024, ' ')]), 'up to 5 MB'],
  ]
  for (const [data, message] of cases) {
    await openFile(page, data)
    await expect(page.getByText(message)).toBeVisible()
    await expect(page.getByRole('listitem')).toHaveCount(1)
  }
  await page.reload()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  expect((await download(page, doc.project.name)).doc).toEqual(doc)
})

test('open a version 1 project with adjacent pitches as a sustained note', async ({ page }) => {
  await createSong(page)
  await addLayer(page, 'Piano')
  const { doc } = await download(page)
  await button(page, 'All projects').click()
  const layer = { ...doc.project.layers[0], cells: [60000, 60001], retriggers: undefined }
  const legacy = { version: 1, project: { ...doc.project, layers: [layer] } }
  await openFile(page, Buffer.from(JSON.stringify(legacy)))
  await expect(button(page, 'Edit Piano, 1 note in this loop')).toBeVisible()
  expect((await download(page)).doc).toMatchObject({
    version: 2, project: { layers: [{ cells: [60000, 60001], retriggers: [] }] },
  })
})
