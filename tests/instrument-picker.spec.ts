import { expect } from '@playwright/test'
import { addLayer, button, createSong, test } from './workflow/editor'

test('only the dedicated button opens the picker below the layers', async ({ page }) => {
  await createSong(page)
  await addLayer(page, 'Piano')
  const section = page.locator('[data-ui~="add-section"]')
  await section.click({ position: { x: 24, y: 24 } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await section.locator('[data-ui~="band-art"]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Add instrument').click()
  await expect(page.getByRole('dialog', { name: 'Add instrument' })).toBeVisible()
})

test('instrument filters preserve popularity order and match illustration colors', async ({ page }) => {
  await createSong(page)
  await button(page, 'Add instrument').click()
  const dialog = page.getByRole('dialog')
  const names = dialog.locator('[data-ui~="picker"] strong')
  await expect(names).toHaveText([
    'Piano', 'Guitar', 'Drum kit', 'Bass', 'Synth', 'Strings',
    'Flute', 'Trumpet', 'Bells', 'Marimba', 'Bongos', 'Shakers',
  ])
  const colors = new Set<string>()
  for (const [family, instruments] of Object.entries({
    Keys: ['Piano', 'Synth', 'Bells', 'Marimba'],
    Strings: ['Guitar', 'Bass', 'Strings'],
    Wind: ['Flute', 'Trumpet'],
    Drums: ['Drum kit', 'Bongos', 'Shakers'],
  })) {
    const chip = dialog.getByRole('group', { name: 'Instrument family' }).getByRole('radio', { name: family })
    await chip.check()
    await expect(names).toHaveText(instruments)
    const color = await dialog.locator('[data-ui~="segmented"] input:checked + span i').evaluate(el => getComputedStyle(el).backgroundColor)
    colors.add(color)
    await expect(dialog.locator('[data-ui~="picker"] label:has(:checked) strong')).toHaveText(instruments[0])
    for (const icon of await dialog.locator('[data-ui~="picker"] svg [fill="var(--c)"]').all()) {
      await expect(icon).toHaveCSS('fill', color)
    }
  }
  expect(colors.size).toBe(4)
})

test('new layers scroll into view and undo selects the restored row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await createSong(page)
  for (const name of ['Piano', 'Guitar', 'Drum kit', 'Bass', 'Synth', 'Marimba', 'Flute', 'Trumpet', 'Bells']) {
    await addLayer(page, name)
  }
  await expect(page.getByRole('region', { name: 'Bells' })).toBeInViewport({ ratio: 0.95 })
  await button(page, 'Guitar options').click()
  await page.getByRole('menuitem', { name: 'Remove layer' }).click()
  await button(page, 'Undo').click()
  const restored = page.getByRole('region', { name: 'Guitar' })
  await expect(restored).toHaveAttribute('data-ui', /\bactive\b/)
  await expect(restored).toBeInViewport({ ratio: 0.95 })
})

test('the animated layer returns focus to its strip', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await createSong(page)
  const strip = await addLayer(page, 'Piano')
  await strip.click()
  await expect(page.getByRole('application')).toBeFocused()
  await button(page, 'Back to the arrangement').click()
  await expect(strip).toBeFocused()
})
