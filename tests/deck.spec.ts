import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, expectNotes, grid, test } from './workflow/editor'

async function openLayer(page: Page, name: string) {
  await createSong(page)
  await (await addLayer(page, name)).click()
  await expect(grid(page)).toBeFocused()
}
const down = (page: Page) => page.locator('.deck .down')

test('letters play the open keyboard, Shift keeps the tool shortcuts', async ({ page }) => {
  await openLayer(page, 'Piano')
  await page.mouse.move(0, 0) // The grid also lights the row under the pointer.
  await page.keyboard.down('a')
  await page.keyboard.down('d')
  await expect(down(page)).toHaveCount(2)
  await expect(page.locator('.keys .lit')).toHaveText(['E3', 'C3'])
  await expect(page.locator('.held-row')).toHaveCount(2)
  await page.keyboard.up('a')
  await page.keyboard.up('d')
  await expect(down(page)).toHaveCount(0)

  // A held note must end on the pitch it started, even when the octave moves.
  await page.keyboard.down('a')
  await page.keyboard.press('x')
  await expect(page.getByText('C4 to F5')).toBeVisible()
  await page.keyboard.up('a')
  await expect(down(page)).toHaveCount(0)

  await button(page, 'Select').click()
  await page.keyboard.press('d')
  await expect(button(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Shift+D')
  await expect(button(page, 'Draw')).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('b')
  await expect(page.getByRole('group', { name: 'Piano keys' })).toHaveCount(0)
  await button(page, 'Select').click()
  await page.keyboard.press('d')
  await expect(button(page, 'Draw')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(button(page, 'Show keyboard')).toBeVisible()
})

test('slide across the keys and let go when a dialog opens', async ({ page }) => {
  await openLayer(page, 'Piano')
  const box = (await button(page, 'C3').boundingBox())!
  const y = box.y + box.height - 10
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await expect(button(page, 'C3')).toHaveClass(/down/)
  await page.mouse.move(box.x + box.width * 1.5, y)
  await expect(button(page, 'D3')).toHaveClass(/down/)
  await expect(down(page)).toHaveCount(1)
  await page.keyboard.press('r')
  await expect(button(page, 'Pause')).toBeVisible()
  await expect(button(page, 'D3')).toHaveClass(/down/)
  await page.keyboard.press('r')
  await page.mouse.up()
  await expect(down(page)).toHaveCount(0)
  await page.keyboard.down('g')
  await expect(down(page)).toHaveCount(1)
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(down(page)).toHaveCount(0)
})

test('drum pads play and offer the idea to capture', async ({ page }) => {
  await openLayer(page, 'Drum kit')
  await page.keyboard.down('s')
  await expect(button(page, 'Snare')).toHaveClass(/down/)
  await page.keyboard.up('s')
  await page.keyboard.press('a')
  await expect(page.locator('.ribbon i')).toHaveCount(2)
  await page.keyboard.press('c')
  await expect(page.locator('.ribbon')).toHaveCount(0)
})

test('record shows live notes on the grid until stopped or paused', async ({ page }) => {
  await openLayer(page, 'Piano')
  await button(page, 'Hide keyboard').click()
  await page.keyboard.press('r')
  await expect(page.getByRole('group', { name: 'Piano keys' })).toBeVisible()
  await expect(button(page, 'Stop recording')).toBeVisible()
  await expect(button(page, 'Pause')).toBeVisible()
  await page.keyboard.down('f')
  const live = page.locator('.note.live')
  await expect(live).toHaveCount(1)
  await expect.poll(async () => (await live.boundingBox())!.width).toBeGreaterThan(30)
  await page.keyboard.up('f')
  await expect(page.getByText('1 note so far')).toBeVisible()
  await page.keyboard.press('r')
  await expect(button(page, 'Record')).toBeVisible()
  await expect(button(page, 'Pause')).toBeVisible()
  await page.keyboard.press('r')
  await button(page, 'Pause').click()
  await expect(button(page, 'Record')).toBeVisible()
  await expect(live).toHaveCount(0)
  await expectNotes(page)
})

test('the deck fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openLayer(page, 'Piano')
  await page.keyboard.press('a')
  for (const name of ['Record', 'Capture what you just played', 'Octave down', 'Octave up', 'Hide keyboard'])
    await expect(button(page, name)).toBeInViewport({ ratio: 1 })
})
