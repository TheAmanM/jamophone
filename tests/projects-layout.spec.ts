import { expect, test as firstVisit } from '@playwright/test'
import { button, test } from './workflow/editor'

firstVisit('project cards fit the library and reflow across phone, tablet and desktop widths', async ({ page }) => {
  await page.goto('/#/projects')
  const card = page.getByRole('listitem').first()
  await expect(card).toBeVisible()
  for (const [width, count] of [
    [320, 1],
    [390, 1],
    [768, 2],
    [1024, 3],
    [1440, 4],
  ]) {
    await page.setViewportSize({ width, height: 800 })
    await page.waitForFunction((w) => innerWidth === w, width)
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await expect
      .poll(() =>
        page.getByRole('list').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
      )
      .toBe(count)
    for (const region of [page.getByRole('banner'), page.getByRole('main'), card]) {
      expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    const titles = page.getByRole('listitem').getByRole('heading')
    await expect(titles).toHaveCount(2)
    for (const title of await titles.all()) {
      expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
    }
    await expect(button(page, 'Options for Example: Midnight Groove')).toBeInViewport()
  }
  const input = page.getByRole('searchbox')
  await input.focus()
  await expect(input.locator('..')).not.toHaveCSS('box-shadow', 'none')
  await input.fill('missing song')
  await button(page, 'Clear search').click()
  await expect(card).toBeVisible()
})

test('empty library actions fit a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#/projects')
  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible()
  await expect(button(page, 'Explore a sample project')).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  expect(await page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})
