import { defineConfig } from '@playwright/test'
import config from './playwright.config'

// Run the cross-ticket journeys against the integrated build.
export default defineConfig(config, {
  testDir: './tests/workflow',
  testMatch: ['**/*.spec.ts', '**/*.acceptance.ts'],
})
