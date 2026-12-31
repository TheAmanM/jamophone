import { workspaceClasses } from './validate-workspace.mjs'
// Run on every build, including edits made after the migration.
import { globSync, readFileSync } from 'node:fs'
import { checkColorUsage } from './colors.mjs'
import { utilityCss } from './utilities.mjs'
import { stylesheet } from './analyze.mjs'
import { validateOutput } from './transform.mjs'

const css = new URL('../../src/styles.css', import.meta.url)
const sheet = stylesheet(readFileSync(css, 'utf8'))
const sources = []
let workspace = false
sheet.root.walkAtRules('source', (rule) => {
  if (rule.params.includes('*')) {
    workspace = true
    if (sheet.rules.length) throw Error('Custom CSS classes are not permitted')
    for (const f of globSync('src/**/*.tsx')) sources.push(new URL('../../' + f, import.meta.url))
    return
  }
  if (rule.params.startsWith('"')) sources.push(new URL(JSON.parse(rule.params), css))
})
const usage = globSync('src/**/*.{ts,tsx}').map((file) => readFileSync(file, 'utf8'))
sheet.root.walkDecls((d) => {
  if (d.parent.name !== 'theme') usage.push(d.value)
})
for (const file of sources) {
  try {
    const source = readFileSync(file, 'utf8')
    usage.push(source, utilityCss(workspace ? workspaceClasses(source) : validateOutput(source, sheet)))
  } catch (cause) {
    throw new Error('Invalid migrated styles in ' + file.pathname, { cause })
  }
}
if (sources.length) checkColorUsage(usage.join('\n'))
