import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Workers reload this file. Keep their evidence with this invocation only.
if (!process.env.TEST_WORKER_INDEX) process.env.JAMOPHONE_RUN_ID = randomUUID()

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/serve.ts',
  outputDir: `test-results/${process.env.JAMOPHONE_RUN_ID}`,
  workers: 1,
  forbidOnly: true,
  use: {
    browserName: 'chromium',
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 960 },
    trace: 'on',
    screenshot: 'on',
  },
})
