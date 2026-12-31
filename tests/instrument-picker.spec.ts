import { expect } from '@playwright/test'
import { addLayer, button, createSong, test } from './workflow/editor'

test('only the dedicated button opens the picker below the layers', async ({ page }) => {
  await createSong(page)
  await addLayer(page, 'Piano')
  const section = page.locator('.add-section')
  await section.click({ position: { x: 24, y: 24 } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await section.locator('.band-art').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Add instrument').click()
  await expect(page.getByRole('dialog', { name: 'Add instrument' })).toBeVisible()
})

test('instrument filters preserve popularity order and match illustration colors', async ({ page }) => {
  await createSong(page)
  await button(page, 'Add instrument').click()
  const dialog = page.getByRole('dialog')
  const names = dialog.locator('.picker strong')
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
    const color = await dialog.locator('.segmented input:checked + span i').evaluate(el => getComputedStyle(el).backgroundColor)
    colors.add(color)
    await expect(dialog.locator('.picker label:has(:checked) strong')).toHaveText(instruments[0])
    for (const icon of await dialog.locator('.picker svg [fill="var(--c)"]').all()) {
      await expect(icon).toHaveCSS('fill', color)
    }
  }
  expect(colors.size).toBe(4)
})
