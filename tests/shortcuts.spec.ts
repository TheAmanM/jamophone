import { expect, type Locator, type Page } from '@playwright/test'
import { addLayer, button, createSong, expectNotes, grid, test } from './workflow/editor'

const field = (page: Page, name: 'Tempo' | 'Loop') => page.getByRole('textbox', { name: new RegExp(`^${name}\\b`) })
const hint = (control: Locator) => control.locator('[data-ui~="key-hint"]')
const size = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })

async function song(page: Page, ...names: string[]) {
  await createSong(page)
  for (const name of names) await addLayer(page, name)
}
async function open(page: Page, name: string) {
  await button(page, new RegExp(`^Edit ${name},`)).click()
  await expect(grid(page)).toBeFocused()
}

test('layer keys set the note size, tempo and loop, and stop at the limits', async ({ page }) => {
  await song(page, 'Piano')
  const bpm = Number(await field(page, 'Tempo').inputValue())
  // The new keys belong to the layer editor.
  for (const key of [',', 'Shift+Period', 'Shift+O', 'i']) await page.keyboard.press(key)
  await expect(field(page, 'Tempo')).toHaveValue(String(bpm))
  await expect(field(page, 'Loop')).toHaveValue('4')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await open(page, 'Piano')
  for (const [key, name] of [['1', '1/4'], ['2', '1/8'], ['3', '1/16']]) {
    await page.keyboard.press(key)
    await expect(size(page, name)).toBeChecked()
  }
  await page.keyboard.press(',')
  await expect(field(page, 'Tempo')).toHaveValue(String(bpm - 1))
  await page.keyboard.down('.')
  await page.keyboard.down('.')
  await page.keyboard.down('.')
  await page.keyboard.up('.')
  await expect(field(page, 'Tempo')).toHaveValue(String(bpm + 2))

  await page.keyboard.press('Shift+Comma')
  await expect(field(page, 'Loop')).toHaveValue('3')
  await page.keyboard.press('Shift+Period')
  await expect(field(page, 'Loop')).toHaveValue('4')
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+Comma')
  await expect(field(page, 'Loop')).toHaveValue('1')
  await expect(field(page, 'Tempo')).toHaveValue(String(bpm + 2))

  await page.keyboard.press('Shift+T')
  await expect(field(page, 'Tempo')).toBeFocused()
  // Typing in the field never reaches the editor.
  await page.keyboard.type('219')
  await page.keyboard.press('.')
  await expect(field(page, 'Tempo')).toHaveValue('219')
  await page.keyboard.press('Enter')
  await expect(grid(page)).toBeFocused()
  for (let i = 0; i < 3; i++) await page.keyboard.press('.')
  await expect(field(page, 'Tempo')).toHaveValue('220')
})

test('brackets step through the layers without leaving a note held', async ({ page }) => {
  await song(page, 'Piano', 'Drum kit', 'Bass')
  await open(page, 'Piano')
  const title = page.getByRole('heading', { level: 1 })
  await expect(hint(button(page, 'Switch to Drum kit'))).toHaveText(']')
  await expect(hint(button(page, 'Switch to Bass'))).toHaveCount(0)
  await page.keyboard.press('[')
  await expect(title).toHaveText('Piano')

  await page.mouse.move(0, 0)
  await page.keyboard.down('a')
  await expect(page.locator('[data-ui~="held-row"]')).toHaveCount(1)
  await page.keyboard.press(']')
  await expect(title).toHaveText('Drum kit')
  await expect(grid(page)).toBeFocused()
  // Still physically down, so it repeats, but it no longer belongs to anything.
  await page.keyboard.down('a')
  await expect(page.locator('[data-ui~="held-row"]')).toHaveCount(0)
  await page.keyboard.up('a')
  await expect(hint(button(page, 'Switch to Piano'))).toHaveText('[')
  await expect(hint(button(page, 'Switch to Bass'))).toHaveText(']')
  await page.keyboard.press(']')
  await page.keyboard.press(']')
  await expect(title).toHaveText('Bass')
  await page.keyboard.press('[')
  await expect(title).toHaveText('Drum kit')
})

test('sound and settings open, and dialogs keep their keys', async ({ page }) => {
  await song(page, 'Piano', 'Bass')
  await open(page, 'Piano')
  const bpm = await field(page, 'Tempo').inputValue()
  await page.keyboard.press('i')
  await expect(page.getByRole('dialog', { name: 'Piano sound' })).toBeVisible()
  for (const key of ['.', ']', 'Shift+O', 'Shift+Comma', '1']) await page.keyboard.press(key)
  await expect(page.getByRole('dialog', { name: 'Piano sound' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(grid(page)).toBeFocused()
  await expect(field(page, 'Tempo')).toHaveValue(bpm)
  await expect(field(page, 'Loop')).toHaveValue('4')
  await expect(size(page, '1/16')).toBeChecked()
  await page.keyboard.press('Shift+O')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
})

test('every playable key still plays with the deck hidden', async ({ page }) => {
  await song(page, 'Piano', 'Drum kit')
  await open(page, 'Piano')
  await button(page, 'Hide keyboard').click()
  await page.mouse.move(0, 0)
  const play = async (keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.down(key)
      await expect(page.locator('[data-ui~="held-row"]')).toHaveCount(1)
      await page.keyboard.up(key)
      await expect(page.locator('[data-ui~="held-row"]')).toHaveCount(0)
    }
  }
  await play([...'awsedftgyhujkolp', ';', '\''])
  await page.keyboard.press(']')
  await play([...'asdfghj'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Draw')).toHaveAttribute('aria-pressed', 'true')
  await expectNotes(page)
})

test('hints, tooltips and help agree on when Shift is needed', async ({ page }) => {
  await song(page, 'Piano', 'Bongos')
  // Only the chosen row answers to M and S.
  await expect(hint(button(page, 'Mute Bongos'))).toHaveText('M')
  await expect(hint(button(page, 'Mute Piano'))).toHaveCount(0)
  await expect(hint(button(page, 'Solo Bongos'))).toHaveText('S')

  const check = async (name: string, short: string, long: string, aria: string) => {
    await expect(hint(button(page, name))).toHaveText(short)
    await expect(button(page, name)).toHaveAttribute('data-tip', `${name}  ${long}`)
    await expect(button(page, name)).toHaveAttribute('aria-keyshortcuts', aria)
  }
  await open(page, 'Piano')
  await check('Draw', '⇧D', 'Shift+D', 'Shift+D')
  await check('Select', 'V', 'V', 'V')
  await check('Erase', '⇧E', 'Shift+E', 'Shift+E')
  await check('Solo Piano', '⇧S', 'Shift+S', 'Shift+S')
  await check('Redo', /* thin space */ 'Ctrl\u2009⇧Z', 'Ctrl+Shift+Z', 'Control+Shift+Z')
  await page.keyboard.press('?')
  const row = (name: string) => page.locator('[data-ui~="shortcuts"] dl > div').filter({ has: page.getByText(name, { exact: true }) }).locator('kbd')
  await expect(row('Erase')).toHaveText(['Shift', 'E'])
  await expect(row('Add instrument')).toHaveText(['A'])
  await expect(row('One bar shorter or longer')).toHaveText(['Shift', ',', '.'])
  await page.keyboard.press('Escape')

  await page.keyboard.press(']')
  await check('Draw', '⇧D', 'Shift+D', 'Shift+D')
  await check('Erase', 'E', 'E', 'E')
  await page.keyboard.press('e')
  await expect(button(page, 'Erase')).toHaveAttribute('aria-pressed', 'true')
})

test('hints pass clicks through, can be turned off for good and hide on touch', async ({ page, browser, baseURL }) => {
  await song(page, 'Piano')
  await open(page, 'Piano')
  const draw = button(page, 'Draw'), select = button(page, 'Select')
  const box = (await hint(draw).boundingBox())!, edge = (await draw.boundingBox())!
  expect(box.x + box.width).toBeGreaterThan(edge.x + edge.width)
  await select.click()
  // The part of the keycap past the button is not the button.
  await page.mouse.click(box.x + box.width / 2, edge.y + edge.height + 3)
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(box.x + 3, edge.y + edge.height - 3)
  await expect(draw).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('Shift+O')
  const toggle = page.getByRole('switch', { name: 'Show keyboard shortcut hints' })
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(page.locator('[data-ui~="key-hint"]')).toHaveCount(0)
  await button(page, 'Done').click()
  await page.reload()
  await expect(draw).toHaveAttribute('data-tip', 'Draw  Shift+D')
  await expect(page.locator('[data-ui~="key-hint"]')).toHaveCount(0)
  // The keys on the piano are not hints.
  await expect(page.locator('[data-ui~="piano"] kbd')).toHaveCount(18)

  const phone = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const touch = await phone.newPage()
  await touch.goto('/')
  await song(touch, 'Piano')
  await expect(hint(button(touch, 'Mute Piano'))).toBeHidden()
  await phone.close()
})
