import { expect, type Locator } from '@playwright/test'
import { addLayer, button, createSong, test } from './workflow/editor'

test('selected buttons keep their fill and foreground on hover', async ({ page }) => {
  async function checkHover(toggle: Locator) {
    await page.mouse.move(0, 0)
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    const colors = () => toggle.evaluate(el => {
      const style = getComputedStyle(el)
      return [style.backgroundColor, style.color]
    })
    const selected = await colors()
    await toggle.hover()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect.soft(await colors()).toEqual(selected)
    await expect(toggle).not.toHaveCSS('box-shadow', 'none')
  }

  await createSong(page)
  const piano = await addLayer(page, 'Piano')
  const mute = button(page, 'Mute Piano')
  await mute.click()
  await checkHover(mute)
  await piano.click()
  await checkHover(button(page, /^Ghost notes/))
  await checkHover(page.getByRole('group', { name: 'Tools' }).getByRole('button', { pressed: true }))
})

test('toolbar tips stay inside the viewport and dismiss when the pointer leaves', async ({ page }) => {
  await createSong(page)
  const back = button(page, 'All projects')
  await back.hover()
  const tip = page.locator('[popover]:popover-open')
  await expect(tip).toHaveText('All projects')
  await expect(tip).toBeInViewport({ ratio: 1 })
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
})
