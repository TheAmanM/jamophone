// Run on every build, including edits made after the migration.
import { globSync, readFileSync } from 'node:fs'
import { assertStyleContract, checkColorUsage } from './colors.mjs'
import { utilityCss } from './utilities.mjs'
import { workspaceClasses } from './validate-workspace.mjs'

assertStyleContract(readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8'))
const usage = []
for (const file of globSync('src/**/*.{ts,tsx}')) {
  const source = readFileSync(file, 'utf8')
  usage.push(source)
  if (!file.endsWith('.tsx')) continue
  try {
    usage.push(utilityCss(workspaceClasses(source)))
  } catch (cause) {
    throw new Error('Invalid migrated styles in ' + file, { cause })
  }
}
checkColorUsage(usage.join('\n'))
