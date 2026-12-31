import { expect, test as base, type Page } from '@playwright/test'

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
export const grid = (page: Page) => page.getByRole('application')
// The arrangement stays mounted under a layer, including during visibility transitions.
export const ruler = (page: Page) => page.locator('[data-ui~="view"]:not([inert])').getByRole('slider', { name: 'Playhead' })
export const saved = (page: Page) => expect(page.getByText('Saved in this browser', { exact: true })).toHaveCount(1)

export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const response = await page.goto('/')
    expect(response?.ok()).toBeTruthy()
    await expect(page.getByRole('heading', { name: 'Jamophone' })).toBeVisible()
    await expect(button(page, 'New project')).toBeEnabled()
    await use(page)
    expect(errors, 'Uncaught browser exceptions').toEqual([])
  },
})

export async function createSong(page: Page) {
  await button(page, 'New project').click()
  await expect(button(page, 'Add instrument')).toBeVisible()
  await expect(page.getByRole('region')).toHaveCount(0)
}

export async function addLayer(page: Page, name: string) {
  await button(page, 'Add instrument').click()
  const dialog = page.getByRole('dialog', { name: 'Add instrument' })
  await dialog.locator('label').filter({ has: page.getByText(name, { exact: true }) }).click()
  await button(page, `Add ${name.toLowerCase()}`).click()
  const strip = button(page, `Edit ${name}, 0 notes in this loop`)
  await expect(strip).toBeVisible()
  return strip
}

export async function setNumber(page: Page, name: 'Loop' | 'Tempo', value: number) {
  const field = page.getByRole('textbox', { name: new RegExp(`^${name}\\b`) })
  await field.fill(String(value))
  await field.press('Enter')
  await expect(field).toHaveValue(String(value))
}

export async function expectNotes(page: Page, ...notes: string[]) {
  const drawn = grid(page).locator('[data-ui~="own"]')
  await expect(drawn).toHaveCount(notes.length)
  for (const id of notes) await expect(grid(page).locator(`[data-ui~="own"][data-n="${id}"]`)).toBeVisible()
}

// The piano roll is one pointer surface. Use its rendered ruler and labelled keys.
export async function draw(page: Page, key: string, start: number, end = start) {
  const row = page.locator('[data-ui~="keys"]').getByText(key, { exact: true })
  await expect(row).toBeInViewport()
  const box = (await grid(page).boundingBox())!
  const line = (await row.boundingBox())!
  const steps = Number(await ruler(page).getAttribute('aria-valuemax')) + 1
  const move = (step: number) => page.mouse.move(box.x + (step + 0.5) * box.width / steps, line.y + line.height / 2)
  await move(start)
  await page.mouse.down()
  if (end !== start) await move(end)
  await page.mouse.up()
}
