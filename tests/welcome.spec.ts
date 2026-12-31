import { expect } from '@playwright/test'
import { button, test } from './workflow/editor'

test('welcome actions stack on phones and leave room for the example', async ({ page }) => {
  for (const [width, height] of [[1440, 810], [820, 1180], [390, 844], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready.then(() => true))
    const create = await button(page, 'New project').boundingBox()
    const open = await button(page, 'Open a file').boundingBox()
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
