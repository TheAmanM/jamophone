import { readFile, writeFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { addLayer, button, createSong, draw, grid, saved, setNumber, test } from './editor'

test('save a stereo song, reload and decode two loops from the downloaded WAV', async ({ page }, info) => {
  test.setTimeout(60_000)
  await createSong(page)
  await setNumber(page, 'Loop', 4)
  await setNumber(page, 'Tempo', 120)
  for (const [name, step, pan] of [['Piano', 0, 'Home'], ['Synth', 16, 'End']] as const) {
    await (await addLayer(page, name)).click()
    await expect(grid(page)).toBeFocused()
    await draw(page, 'C4', step, step + 5)
    await draw(page, 'C5', step + 32, step + 37)
    await button(page, 'Sound').click()
    if (name === 'Synth') await page.getByRole('radio', { name: 'Square', exact: true }).check()
    await page.getByRole('slider', { name: 'Left / right' }).press(pan)
    await button(page, 'Done').click()
    await button(page, 'Back to the arrangement').click()
  }
  // Place a muted kick in the rest. Monitoring clicks must also stay out of the file.
  await (await addLayer(page, 'Drum kit')).click()
  await expect(grid(page)).toBeFocused()
  await draw(page, 'Kick', 12)
  await button(page, 'Back to the arrangement').click()
  await button(page, 'Mute Drum kit').click()
  await button(page, 'Settings').click()
  await page.getByRole('switch', { name: 'Metronome' }).check()
  await page.getByRole('switch', { name: 'Count in for one bar' }).check()
  await button(page, 'Done').click()
  await saved(page)
  await page.reload()
  for (const name of ['Piano', 'Synth']) await expect(button(page, `Edit ${name}, 2 notes in this loop`)).toBeVisible()
  await expect(button(page, 'Edit Drum kit, 1 note in this loop')).toBeVisible()
  await expect(button(page, 'Mute Drum kit')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Settings').click()
  await expect(page.getByRole('switch', { name: 'Metronome' })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Count in for one bar' })).toBeChecked()
  await button(page, 'Done').click()
  await button(page, 'Export').click()
  await expect(page.getByRole('radio', { name: /^WAV/ })).toBeChecked()
  await page.getByRole('radio', { name: '2×', exact: true }).check()
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('16 s · Stereo')
  const pending = page.waitForEvent('download')
  await button(page, 'Download WAV').click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('Untitled.wav')
  const path = info.outputPath('Untitled.wav')
  await file.saveAs(path)
  await info.attach('recording', { path, contentType: 'audio/wav' })
  const wav = await readFile(path)
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
  expect(wav.toString('ascii', 8, 12)).toBe('WAVE')
  expect(wav.readUInt16LE(20)).toBe(1) // integer PCM
  expect(wav.readUInt32LE(24)).toBe(48000)
  expect(wav.readUInt16LE(34)).toBe(16)

  const result = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0))
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer)
    const rate = audio.sampleRate
    function peak(samples: Float32Array) {
      return samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
    }
    // Goertzel power at each Hz in the register of the two notes.
    function pitch(samples: Float32Array) {
      let best = 0, hz = 0
      for (let f = 150; f <= 600; f++) {
        const coefficient = 2 * Math.cos(2 * Math.PI * f / rate)
        let a = 0, b = 0
        for (let i = 0; i < samples.length; i++) {
          const next = samples[i] + coefficient * a - b
          b = a
          a = next
        }
        const power = a * a + b * b - coefficient * a * b
        if (power > best) {
          best = power
          hz = f
        }
      }
      return hz
    }
    const bars = Array.from({ length: 8 }, (_, i) => {
      const start = i * 2 * rate
      const end = start + 2 * rate
      const active = audio.getChannelData(i % 2).subarray(start, end)
      const other = audio.getChannelData(1 - i % 2).subarray(start, end)
      const note = active.subarray(rate * .1, rate * .6)
      return {
        channel: i % 2 ? 'right' : 'left',
        onset: active.findIndex(x => Math.abs(x) > .001) / rate,
        hz: pitch(note),
        rms: Math.sqrt(note.reduce((sum, x) => sum + x * x, 0) / note.length),
        sixthStep: peak(active.subarray(rate * .68, rate * .74)),
        peak: peak(active),
        leakage: peak(other),
        rest: peak(active.subarray(rate)),
      }
    })
    return { frames: audio.length, channels: audio.numberOfChannels, rate, bars }
  }, wav.toString('base64'))
  const report = info.outputPath('wav.json')
  await writeFile(report, JSON.stringify(result, null, 2))
  await info.attach('wav.json', { path: report, contentType: 'application/json' })
  expect(result.channels).toBe(2)
  expect(Math.abs(result.frames - 16 * result.rate)).toBeLessThanOrEqual(1)
  for (const [i, bar] of result.bars.entries()) {
    expect(bar.onset).toBeGreaterThanOrEqual(0)
    expect(bar.onset).toBeLessThan(.02)
    expect(Math.abs(bar.hz - (i % 4 < 2 ? 261.63 : 523.25))).toBeLessThan(3)
    expect(bar.rms).toBeGreaterThan(.001)
    expect(bar.sixthStep).toBeGreaterThan(.001)
    expect(bar.peak).toBeLessThan(.99)
    expect(bar.leakage).toBe(0)
    expect(bar.rest).toBe(0)
  }
})
