import { expect, test, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, grid, ruler, setNumber } from './workflow/editor'

const loop = (page: Page) => page.getByRole('textbox', { name: /^Loop\b/ })

async function setBars(page: Page, bars: number) {
  await setNumber(page, 'Loop', bars)
  await expect(ruler(page)).toHaveAttribute('aria-valuemax', String(bars * 16 - 1))
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await createSong(page)
  await addLayer(page, 'Piano')
})

test('the loop accepts every whole bar from 1 through 16', async ({ page }) => {
  await expect(loop(page)).toHaveValue('4')
  await setBars(page, 1)
  await expect(button(page, 'Lower loop')).toBeDisabled()
  for (let bars = 2; bars <= 16; bars++) {
    await button(page, 'Raise loop').click()
    await expect(loop(page)).toHaveValue(String(bars))
    await expect(ruler(page).locator('[data-ui~="bar"]')).toHaveCount(bars)
  }
  await expect(button(page, 'Raise loop')).toBeDisabled()
  await loop(page).fill('17')
  await loop(page).press('Enter')
  await expect(loop(page)).toHaveValue('16')
})

test('all 16 labels fit their own bars on a narrow ruler', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setBars(page, 16)
  const bars = ruler(page).locator('[data-ui~="bar"]')
  await expect(bars).toHaveCount(16)
  for (const bar of await bars.all()) {
    const bounds = (await bar.boundingBox())!
    const label = (await bar.locator('span').boundingBox())!
    expect(label.x + label.width).toBeLessThanOrEqual(bounds.x + bounds.width)
  }
})

// Measure only the displayed notes. Each entry is [start, duration] in sixteenths.
async function expectNotes(page: Page, steps: number, expected: number[][]) {
  const roll = await grid(page).isVisible()
  const surface = roll ? grid(page) : page.locator('[data-ui~="strip"] [data-ui~="pattern-rows"]')
  const blocks = surface.locator(roll ? '[data-ui~="own"]' : 'i')
  await expect(blocks).toHaveCount(expected.length)
  const box = (await surface.boundingBox())!
  const actual = []
  for (const block of await blocks.all()) {
    const note = (await block.boundingBox())!
    const step = box.width / steps
    actual.push([Math.round((note.x - box.x) / step), Math.round(note.width / step)])
  }
  expect(actual).toEqual(expected)
}

test('scrub, zoom and restore clipped notes in both views', async ({ page }) => {
  await setBars(page, 16)
  await button(page, /^Edit Piano,/).click()
  await draw(page, 'C4', 14, 19)
  await page.keyboard.down('Shift')
  await draw(page, 'C4', 18)
  await page.keyboard.up('Shift')
  await draw(page, 'C4', 62, 65)
  await draw(page, 'C4', 126, 129)
  await draw(page, 'C4', 255)

  const notes = [[14, 4], [18, 2], [62, 4], [126, 4], [255, 1]]
  for (const view of ['layer', 'arrangement']) {
    if (view === 'arrangement') await button(page, 'Back to the arrangement').click()
    for (const bars of [16, 8, 4, 1]) {
      const steps = bars * 16
      await setBars(page, bars)
      await expectNotes(page, steps, notes.filter(([s]) => s < steps).map(([s, len]) => [s, Math.min(len, steps - s)]))

      const fit = (await ruler(page).boundingBox())!
      await button(page, 'Zoom in').click()
      const width = async () => (await ruler(page).boundingBox())!.width
      await expect.poll(width).toBeCloseTo(fit.width * 1.5, 0)
      const zoomed = (await ruler(page).boundingBox())!
      const move = (step: number) => page.mouse.move(zoomed.x + zoomed.width * (step + 0.5) / steps, zoomed.y + 12)
      await move(steps / 4)
      await page.mouse.down()
      await expect(ruler(page)).toHaveAttribute('aria-valuenow', String(steps / 4))
      await move(steps / 2)
      await expect(ruler(page)).toHaveAttribute('aria-valuenow', String(steps / 2))
      await page.mouse.up()
      await button(page, 'Fit').click()
      await expect.poll(width).toBe(fit.width)
      await expect(ruler(page)).toHaveAttribute('aria-valuenow', String(steps / 2))
      await page.mouse.click(fit.x + fit.width - 2, fit.y + 12)
      await expect(page.locator('[data-ui~="readout"]')).toHaveText(`${bars}.4.4`)
    }
    await setBars(page, 16)
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '15')
    await expectNotes(page, 256, notes)
  }
})

test('shortening wraps the playhead to the same step within the new loop', async ({ page }) => {
  await setBars(page, 16)
  const fit = (await ruler(page).boundingBox())!
  await page.mouse.click(fit.x + fit.width * 201.5 / 256, fit.y + 12)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '201')
  await setBars(page, 8)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '73')
  await button(page, /^Edit Piano,/).click()
  await setBars(page, 4)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '9')
  await setBars(page, 1)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '9')
})

test('keyboard edits after shortening cannot erase a hidden selection or cursor cell', async ({ page }) => {
  await setBars(page, 16)
  await button(page, /^Edit Piano,/).click()
  await draw(page, 'C4', 255)
  await page.keyboard.press('Control+a')
  await expect(grid(page).locator('[data-ui~="picked"]')).toHaveCount(1)
  await setBars(page, 1)
  await page.keyboard.press('Delete')
  await button(page, 'Draw').click()
  await grid(page).press('Enter')
  await expect(grid(page).locator('[data-ui~="own"]')).toHaveCount(1)
  await setBars(page, 16)
  await expect(grid(page).locator('[data-ui~="own"][data-n="60:255"]')).toBeVisible()
  await expect(grid(page).locator('[data-ui~="own"]')).toHaveCount(2)
})

test('clearing the active loop keeps the hidden ending and can be undone', async ({ page }) => {
  await setBars(page, 16)
  await button(page, /^Edit Piano,/).click()
  await draw(page, 'C4', 126, 129)
  await draw(page, 'C4', 255)
  await button(page, 'Back to the arrangement').click()
  await setBars(page, 8)
  const clear = page.getByRole('menuitem', { name: 'Clear notes' })
  await button(page, 'Piano options').click()
  await clear.click()
  await expect(button(page, /^Edit Piano, 0 notes/)).toBeVisible()
  await button(page, 'Piano options').click()
  await expect(clear).toBeDisabled()
  await page.keyboard.press('Escape')
  await setBars(page, 16)
  await expectNotes(page, 256, [[128, 2], [255, 1]])
  await button(page, 'Undo').click()
  await expectNotes(page, 256, [[126, 4], [255, 1]])
})
