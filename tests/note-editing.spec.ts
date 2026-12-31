import { expect, type Page } from '@playwright/test'
import { addLayer, button, createSong, draw, grid, setNumber, test } from './workflow/editor'

async function open(page: Page, instrument = 'Piano') {
  await createSong(page)
  await setNumber(page, 'Loop', 1)
  await (await addLayer(page, instrument)).click()
  await expect(grid(page)).toBeFocused()
}

// Compare the actual widths and positions on the one-bar roll, including partial selections.
async function blocks(page: Page, expected: number[][], selector = '[data-ui~="own"]') {
  const roll = (await grid(page).boundingBox())!
  const notes = grid(page).locator(selector)
  await expect(notes).toHaveCount(expected.length)
  const actual = []
  for (const note of await notes.all()) {
    const b = (await note.boundingBox())!
    actual.push([Math.round(16 * (b.x - roll.x) / roll.width), Math.round(16 * b.width / roll.width)])
  }
  expect(actual).toEqual(expected)
}

async function edge(page: Page, side: 'left' | 'right', steps: number, cancel = false) {
  const roll = (await grid(page).boundingBox())!
  const note = (await grid(page).locator('[data-ui~="own"]').first().boundingBox())!
  const x = note.x + (side === 'left' ? 2 : note.width - 2), y = note.y + note.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + steps * roll.width / 16, y, { steps: 7 })
  if (cancel) await page.keyboard.press('Escape')
  await page.mouse.up()
}

test('both edges snap, cancel and stop at the loop, with one undo per drag', async ({ page }) => {
  await open(page)
  await page.locator('label').filter({ hasText: '1/8' }).click()
  await draw(page, 'C4', 4)
  await edge(page, 'right', 3.5)
  await blocks(page, [[4, 6]])
  await edge(page, 'left', -3.6)
  await blocks(page, [[0, 10]])
  await edge(page, 'right', 6.2, true)
  await blocks(page, [[0, 10]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[4, 6]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[4, 2]])
  await edge(page, 'right', 10.1)
  await blocks(page, [[4, 12]])
  await edge(page, 'left', 12)
  await blocks(page, [[14, 2]])
})

test('keyboard selects, resizes, splits and rejoins without erasing a selection', async ({ page }) => {
  await open(page)
  for (const key of ['Enter', 'v', 'Enter', 'Shift+ArrowRight', 'Shift+ArrowRight', 'Alt+Shift+ArrowRight'])
    await page.keyboard.press(key)
  await blocks(page, [[1, 2]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[0, 3]])
  await page.keyboard.press('Shift+D')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+Enter')
  await blocks(page, [[0, 1], [1, 2]])
  await page.keyboard.press('Shift+Enter')
  await blocks(page, [[0, 3]])
})

test('copy retains internal strikes and slides the entire phrase back from the loop edge', async ({ page }) => {
  await open(page)
  await draw(page, 'C4', 1, 4)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+Enter')
  await blocks(page, [[1, 2], [3, 2]])
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  await draw(page, 'C4', 15)
  await page.keyboard.press('Control+v')
  await blocks(page, [[1, 2], [3, 2], [12, 2], [14, 2]])
  await page.keyboard.press('Control+v')
  await page.keyboard.press('Control+z')
  await blocks(page, [[1, 2], [3, 2]])
  await page.keyboard.press('Control+Shift+z')
  await blocks(page, [[1, 2], [3, 2], [12, 2], [14, 2]])
})

test('duplicate auto-joins but only the copied cells move or delete on collision', async ({ page }) => {
  await open(page)
  await draw(page, 'C4', 0, 1)
  await draw(page, 'C4', 5, 6)
  await page.keyboard.press('v')
  await draw(page, 'C4', 0)
  await page.keyboard.press('Control+d')
  await blocks(page, [[0, 4], [5, 2]])
  await blocks(page, [[2, 2]], '[data-ui~="picked"]')
  await draw(page, 'C4', 2, 4)
  await blocks(page, [[0, 2], [4, 3]])
  await page.keyboard.press('Delete')
  await blocks(page, [[0, 2], [6, 1]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[0, 2], [4, 3]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[0, 4], [5, 2]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[0, 2], [5, 2]])
})

test('cancelled paint and move gestures keep redo and the original selection', async ({ page }) => {
  await open(page)
  await draw(page, 'C4', 0, 2)
  await draw(page, 'C4', 7)
  await page.keyboard.press('Control+z')
  const b = (await grid(page).locator('[data-ui~="own"]').boundingBox())!
  const drag = async () => {
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width * 3, b.y + b.height / 2)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await blocks(page, [[0, 3]])
  }
  await drag()
  await page.keyboard.press('Control+a')
  await drag()
  await blocks(page, [[0, 3]], '[data-ui~="picked"]')
  await page.keyboard.press('Control+Shift+z')
  await blocks(page, [[0, 3], [7, 1]])
})

test('duplicate, paste and move drum hits without merging or stretching them', async ({ page }) => {
  await open(page, 'Drum kit')
  await draw(page, 'Kick', 0, 1)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Shift+ArrowRight')
  await blocks(page, [[0, 1], [1, 1], [2, 1], [3, 1]])
  await draw(page, 'Kick', 15)
  await page.keyboard.press('Control+v')
  await page.keyboard.press('ArrowRight')
  await blocks(page, [[0, 1], [1, 1], [2, 1], [3, 1], [14, 1], [15, 1]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[0, 1], [1, 1], [2, 1], [3, 1]])
})

test('Chromium touch cancellation discards a preview, and held arrows undo together', async ({ page }) => {
  await open(page)
  await draw(page, 'C4', 1)
  const note = (await grid(page).locator('[data-ui~="own"]').boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const point = (step: number) => ({ x: note.x + (step - 0.5) * (note.width + 1), y: note.y + note.height / 2 })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(4)] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(6)] })
  await blocks(page, [[1, 1], [4, 3]])
  await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await blocks(page, [[1, 1]])
  await page.keyboard.press('Control+a')
  for (let i = 0; i < 3; i++) await page.keyboard.down('ArrowRight')
  await page.keyboard.up('ArrowRight')
  await blocks(page, [[4, 1]])
  await page.keyboard.press('Control+z')
  await blocks(page, [[1, 1]])
  await page.keyboard.press('Control+z')
  await blocks(page, [])
})

test('reduced motion restores focus to the grid and its arrangement strip', async ({ page }) => {
  await open(page)
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(grid(page)).toBeFocused()
  const strip = button(page, /^Edit Piano,/)
  await page.keyboard.press('Escape')
  await expect(strip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(grid(page)).toBeFocused()
  await button(page, 'Back to the arrangement').click()
  await expect(strip).toBeFocused()
})
