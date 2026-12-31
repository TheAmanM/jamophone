import { expect, type Page } from '@playwright/test'
import { emptyLibraryTest as test, addLayer, button, draw, expectNotes, setNumber } from './workflow/editor'

const saved = (page: Page) => expect(page.getByText('Saved in this browser', { exact: true })).toHaveCount(1)
const tempo = (page: Page) => page.getByRole('textbox', { name: /^Tempo/ })

test('a real quota failure keeps later edits and project switches pending until retry', async ({ page, context }) => {
  await page.goto('/')
  await expect(button(page, 'New project')).toBeEnabled()
  const cdp = await context.newCDPSession(page)
  const origin = new URL(page.url()).origin
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 1 })
  await button(page, 'New project').click()
  await button(page, 'Raise tempo').click()
  await expect(button(page, 'Retry')).toBeVisible()
  await expect(page.getByText(/Changes haven’t been saved/)).toBeVisible()
  await expect(page.getByText('Saved in this browser')).toHaveCount(0)
  await button(page, 'Raise tempo').click()
  await button(page, 'All projects').click()
  await button(page, 'New project').click()
  await button(page, 'Lower tempo').click()
  await expect(tempo(page)).toHaveValue('99')
  await cdp.send('Storage.overrideQuotaForOrigin', { origin })
  const observer = await context.newPage()
  await observer.goto('/#/projects')
  await expect(observer.getByRole('heading', { name: 'No projects yet' })).toBeVisible()
  await observer.close()
  await button(page, 'Retry').click()
  await saved(page)
  await page.reload()
  await expect(tempo(page)).toHaveValue('99')
  await button(page, 'All projects').click()
  await button(page, 'Open Untitled').click()
  await expect(tempo(page)).toHaveValue('102')
})

test('rapid tempo edits and immediate switches keep both songs and the last selection', async ({ page }) => {
  await page.goto('/')
  await button(page, 'New project').click()
  await tempo(page).focus()
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp')
  await button(page, 'All projects').click()
  await button(page, 'New project').click()
  await button(page, 'Lower tempo').click()
  await button(page, 'All projects').click()
  await button(page, 'Open Untitled').click()
  await saved(page)
  await page.reload()
  await expect(button(page, 'Untitled, project options')).toBeVisible()
  await expect(tempo(page)).toHaveValue('120')
  await button(page, 'All projects').click()
  await button(page, 'Open Untitled 2').click()
  await expect(tempo(page)).toHaveValue('99')
})

test('reload restores a layer link, hidden strikes, mix, sound, layer order and local preferences', async ({ page, context }) => {
  await page.goto('/')
  await button(page, 'New project').click()
  await setNumber(page, 'Loop', 2)
  await addLayer(page, 'Piano')
  await addLayer(page, 'Drum kit')
  await button(page, /^Move Drum kit,/).press('ArrowUp')
  await button(page, 'Mute Piano').click()
  await button(page, 'Piano sound settings').click()
  await page.getByRole('radio', { name: 'Felt' }).press('Space')
  const tone = page.getByRole('slider', { name: 'Tone' })
  await tone.press('End')
  await button(page, 'Done').click()
  await button(page, 'Settings').click()
  await page.getByText('Name every key').click()
  await button(page, 'Done').click()
  await button(page, /^Edit Piano,/).click()
  await draw(page, 'C4', 14, 20)
  await page.keyboard.down('Shift')
  await draw(page, 'C4', 18)
  await page.keyboard.up('Shift')
  await expectNotes(page, '60:14', '60:18')
  await button(page, 'Lower loop').click()
  await expectNotes(page, '60:14')
  await saved(page)
  await page.reload()
  await expectNotes(page, '60:14')
  await expect(page.locator('[data-ui~="keys"]').getByText('D4', { exact: true })).toBeVisible()
  await button(page, 'Raise loop').click()
  await expectNotes(page, '60:14', '60:18')
  await button(page, 'Back to the arrangement').click()
  await expect(button(page, /^Move Drum kit, layer 1 of 2/)).toBeVisible()
  await expect(button(page, 'Mute Piano')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Piano sound settings').click()
  await expect(page.getByRole('radio', { name: 'Felt' })).toBeChecked()
  await expect(tone).toHaveValue('100')
  await button(page, 'Done').click()
  await saved(page)

  const cdp = await context.newCDPSession(page)
  await cdp.send('Storage.clearDataForOrigin', { origin: new URL(page.url()).origin, storageTypes: 'local_storage' })
  await page.reload()
  await expect(button(page, 'Mute Piano')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Settings').click()
  await expect(page.getByRole('switch', { name: /Name every key/ })).not.toBeChecked()
})

test('open and edit an older saved song with sustained cells and no retrigger field', async ({ page, context, baseURL }) => {
  const project = {
    id: 'old', name: 'Older song', bars: 2, bpm: 87,
    layers: [{
      id: 'piano-old', name: 'Piano', instrument: 'piano', color: '#2999ff',
      mute: false, solo: false, volume: 80, cells: [60000, 60001, 60002, 60003],
      sound: { preset: 'Grand', tone: 55, attack: 8, release: 40, space: 25, pan: 0 },
    }],
  }
  const indexedDB = [{
    name: 'jamophone', version: 1, stores: [
      { name: 'projects', keyPath: 'project.id', autoIncrement: false, indexes: [], records: [{ value: { version: 1, project } }] },
      { name: 'metadata', autoIncrement: false, indexes: [], records: [{ key: 'currentId', value: 'old' }] },
    ],
  }]
  const profile = { cookies: [], origins: [{ origin: new URL(baseURL!).origin, localStorage: [], indexedDB }] }
  await context.setStorageState(profile)
  await page.goto('/')
  await button(page, 'View projects').click()
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible()
  await button(page, 'Open Older song').click()
  await expect(tempo(page)).toHaveValue('87')
  await button(page, /^Edit Piano, 1 note/).click()
  await page.keyboard.down('Shift')
  await draw(page, 'C4', 2)
  await page.keyboard.up('Shift')
  await saved(page)
  await page.reload()
  await expectNotes(page, '60:0', '60:2')
})

test('retry saves every preference changed while local storage was unavailable', async ({ page }) => {
  await page.goto('/')
  await button(page, 'New project').click()
  await button(page, 'Settings').click()
  const restore = await page.evaluateHandle(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError') }
    return () => { Storage.prototype.setItem = write }
  })
  await page.getByText('Name every key').click()
  await page.getByText('Follow the playhead').click()
  await button(page, 'Done').click()
  const retry = button(page, 'Retry')
  await expect(retry).toBeVisible()
  await restore.evaluate(resume => resume())
  await retry.click()
  await expect(retry).toHaveCount(0)
  await saved(page)
  await page.reload()
  await button(page, 'Settings').click()
  await expect(page.getByRole('switch', { name: /Name every key/ })).toBeChecked()
  await expect(page.getByRole('switch', { name: /Follow the playhead/ })).not.toBeChecked()
})
