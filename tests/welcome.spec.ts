import { expect, test as firstVisit } from '@playwright/test'
import { button, test } from './workflow/editor'

firstVisit('welcome actions stack on phones without a sample card', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, 'View projects')).toBeVisible()
  await expect(button(page, /Open sample project/)).toHaveCount(0)
  for (const [width, height] of [[1440, 810], [820, 1180], [390, 844], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await page.evaluate(async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      await document.fonts.ready
    })
    const view = await button(page, 'View projects').boundingBox()
    const open = await button(page, 'Import from file').boundingBox()
    if (!view || !open) throw new Error('Missing welcome action')
    if (width <= 700) {
      expect(open.y).toBeGreaterThan(view.y + view.height)
      expect(open.x).toBe(view.x)
    } else {
      expect(open.x).toBeGreaterThan(view.x + view.width)
      expect(open.y).toBe(view.y)
    }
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
