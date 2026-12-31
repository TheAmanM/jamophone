import { expect, test, type Locator, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project', exact: true }).click()
  const loop = page.getByRole('textbox', { name: /Loop/ })
  await loop.fill('2')
  await loop.press('Enter')
})

async function addLayer(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add instrument' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('label').filter({ has: page.getByText(name, { exact: true }) }).click()
  await dialog.getByRole('button', { name: `Add ${name.toLowerCase()}` }).click()
  await page.getByRole('button', { name: `Edit ${name}, 0 notes in this loop` }).click()
  await expect(page.getByRole('application')).toBeVisible()
}

// Locate a step from the drawn grid and a visible key or drum label.
async function stroke(page: Page, label: string, start: number, end = start, shift = false) {
  const grid = await page.getByRole('application').boundingBox()
  const key = await page.locator('[data-ui~="keys"]').getByText(label, { exact: true }).boundingBox()
  if (!grid || !key) throw new Error(`Missing grid or ${label} row`)
  const x = (step: number) => grid.x + (step + 0.5) * grid.width / 32
  const y = key.y + key.height / 2
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.move(x(start), y)
  await page.mouse.down()
  if (end !== start) await page.mouse.move(x(end), y)
  await page.mouse.up()
  if (shift) await page.keyboard.up('Shift')
}

// Measure the displayed blocks in stream order as [row, start, duration] in sixteenths.
async function expectPattern(container: Locator, steps: number, expected: number[][]) {
  const pattern = container.locator('[data-ui~="pattern-rows"]')
  await expect(pattern).toBeVisible()
  const bounds = (await pattern.boundingBox())!
  const blocks = pattern.locator('i')
  await expect(blocks).toHaveCount(expected.length)
  const actual = []
  for (const block of await blocks.all()) {
    const box = (await block.boundingBox())!
    const row = Number((await block.getAttribute('data-n'))!.split(':')[0])
    actual.push([row, Math.round((box.x - bounds.x) * steps / bounds.width), Math.round(box.width * steps / bounds.width)])
  }
  expect(actual).toEqual(expected)
}

test('draw a sustain, split and rejoin it, then undo and redo the boundary', async ({ page }) => {
  await addLayer(page, 'Piano')
  const blocks = page.getByRole('application').locator('[data-ui~="own"]')
  await stroke(page, 'C4', 0, 2)
  await stroke(page, 'C4', 3)
  await expect(blocks).toHaveCount(1)
  await stroke(page, 'C4', 2, 2, true)
  await expect(blocks).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(blocks).toHaveCount(1)
  await page.keyboard.press('Control+Shift+z')
  await expect(blocks).toHaveCount(2)
  await page.getByRole('application').press('Shift+Enter')
  await expect(blocks).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(blocks).toHaveCount(2)
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await expectPattern(page.locator('[data-ui~="strip"]'), 32, [[60, 0, 2], [60, 2, 2]])
})

test('a retrigger moves with a phrase and clears when a neighbouring cell is erased', async ({ page }) => {
  await addLayer(page, 'Piano')
  await stroke(page, 'C4', 0, 3)
  await stroke(page, 'C4', 2, 2, true)
  await page.keyboard.press('Control+a')
  await stroke(page, 'C4', 0, 1)
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await expectPattern(page.locator('[data-ui~="strip"]'), 32, [[60, 1, 2], [60, 3, 2]])
  await page.getByRole('button', { name: /Edit Piano, 2 notes/ }).click()
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  await stroke(page, 'C4', 2)
  await stroke(page, 'C4', 2)
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await expectPattern(page.locator('[data-ui~="strip"]'), 32, [[60, 1, 4]])
})

test('preview orders a chord and separate drum hits with a rest between phrases', async ({ page }) => {
  await addLayer(page, 'Piano')
  await stroke(page, 'C5', 4)
  await stroke(page, 'C4', 4)
  for (let i = 0; i < 4; i++) await page.getByRole('application').press('ArrowUp')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await addLayer(page, 'Drum kit')
  await stroke(page, 'Kick', 0, 1)
  await stroke(page, 'Snare', 4)
  await page.locator('label').filter({ hasText: '1/4' }).click()
  await stroke(page, 'Kick', 9)
  await expect(page.getByRole('application').locator('[data-ui~="own"]')).toHaveCount(4)
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await page.getByRole('button', { name: 'All projects' }).click()
  await expectPattern(page.getByRole('button', { name: /Open Untitled/ }), 32, [
    [0, 0, 1], [0, 1, 1], [60, 4, 1], [64, 4, 1], [72, 4, 1], [1, 4, 1], [0, 8, 1],
  ])
})

test('a crossing note clips at the loop end and hidden strikes return when extended', async ({ page }) => {
  await addLayer(page, 'Piano')
  await stroke(page, 'C4', 14, 19)
  await stroke(page, 'C4', 18, 18, true)
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await page.getByRole('button', { name: 'Lower loop' }).click()
  await expectPattern(page.locator('[data-ui~="strip"]'), 16, [[60, 14, 2]])
  await page.getByRole('button', { name: 'Raise loop' }).click()
  await expectPattern(page.locator('[data-ui~="strip"]'), 32, [[60, 14, 4], [60, 18, 2]])
  await page.getByRole('button', { name: /Edit Piano, 2 notes/ }).click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await expect(page.getByRole('application').locator('[data-ui~="own"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to the arrangement' }).click()
  await expect(page.locator('[data-ui~="strip"]')).toContainText('No notes yet')
  await page.getByRole('button', { name: 'All projects' }).click()
  await expectPattern(page.getByRole('button', { name: /Open Untitled/ }), 32, [])
})
