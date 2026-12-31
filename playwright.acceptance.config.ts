import { defineConfig } from '@playwright/test'
import config from './playwright.config'

// Run end-to-end workflows against the integrated build.
export default defineConfig(config, {
  testDir: './tests/workflow',
})
