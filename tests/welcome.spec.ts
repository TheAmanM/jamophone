import { expect } from '@playwright/test'
import { button, test } from './workflow/editor'

test('welcome actions stack on phones and leave room for the example', async ({ page }) => {
  for (const [width, height] of [[1440, 810], [820, 1180], [390, 844], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height })
    // Let the new viewport and its responsive styles settle before measuring the buttons.
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await page.evaluate(async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      await document.fonts.ready
    })
    const create = await button(page, 'New project').boundingBox()
    const open = await button(page, 'Import from file').boundingBox()
    const example = await button(page, 'Sunday loop Open sample project').boundingBox()
    if (!create || !open || !example) throw new Error('Missing welcome action')
    if (width <= 700) {
      expect(open.y).toBeGreaterThan(create.y + create.height)
      expect(open.x).toBe(create.x)
    } else {
      expect(open.x).toBeGreaterThan(create.x + create.width)
      expect(open.y).toBe(create.y)
    }
    expect(example.y).toBeGreaterThan(open.y + open.height)
    expect(example.y + example.height).toBeLessThan(height)
    expect(example.x).toBeGreaterThan(0)
    expect(example.x + example.width).toBeLessThan(width)
  }
})

test('welcome follows the saved library across tabs', async ({ page, context }) => {
  await expect(page.getByText('Make beats and melodies in your browser.')).toBeVisible()
  const other = await context.newPage()
  await other.goto('/')
  await button(other, 'New project').click()
  await expect(button(page, 'View projects')).toBeVisible()
  await expect(button(page, 'New project')).toHaveCount(0)
  await expect(button(page, 'Import from file')).toBeEnabled()
  await button(other, 'All projects').click()
  await button(other, 'Options for Untitled').click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await button(other, 'Delete').click()
  await expect(button(page, 'New project')).toBeVisible()
  await expect(button(page, 'View projects')).toHaveCount(0)
})
