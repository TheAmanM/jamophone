import { readFileSync, writeFileSync, globSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { emittedClasses, sourceTree, stylesheet } from './analyze.mjs'
import { transform, validateOutput } from './transform.mjs'
import { workspaceClasses } from './validate-workspace.mjs'
import { tailwindImport } from './colors.mjs'
import { prune } from './prune.mjs'

const [command, ...args] = process.argv.slice(2)
if (['workspace', 'refine', 'defaults'].includes(command)) {
  if (args.some((a) => a !== '--dry-run')) throw Error(command + ' accepts only --dry-run')
  const { [command]: run } = await import(`./${command}.mjs`)
  await run(args.includes('--dry-run'))
  process.exit(0)
}
const flags = args.filter((a) => a.startsWith('--'))
const paths = args.filter((a) => !a.startsWith('--'))
if (
  !['analyze', 'migrate', 'verify', 'restore'].includes(command) ||
  paths.length > 1 ||
  flags.some(
    (a) =>
      !{
        restore: [],
        analyze: ['--json'],
        migrate: ['--dry-run', '--json', '--replay'],
        verify: ['--built'],
      }[command].includes(a),
  )
) {
  console.error(
    'Usage: npm run migrate:tailwind -- analyze|migrate|verify|restore [file or folder] [--dry-run] [--json] [--replay] [--built]',
  )
  process.exit(1)
}
const read = (file) => readFileSync(file, 'utf8')
const hash = (s) => createHash('sha256').update(s).digest('hex')
const target = relative('.', resolve(paths[0] ?? 'src'))
const files = globSync('src/**/*.tsx').sort()
const selected = files.filter((f) => f === target || f.startsWith(target + '/') || !target)
if (!selected.length) throw Error('Expected a TSX file or source folder')
const css = 'src/styles.css'
const cache = 'node_modules/.cache/tailwind-migration'
const snapshot = cache + '/' + hash(selected.join('\n')) + '.json'
const replay = flags.includes('--replay')
const onDisk = Object.fromEntries([css, ...selected].map((f) => [f, read(f)]))
const originals = { ...onDisk }
if (replay || command === 'restore') {
  if (!existsSync(snapshot)) throw Error('No prior migration for this scope')
  const previous = JSON.parse(read(snapshot))
  for (const file in originals) {
    if (hash(originals[file]) !== previous.hashes[file]) throw Error('Edited since migration: ' + file)
    originals[file] = previous.originals[file]
  }
}
if (command === 'restore') {
  for (const [file, content] of Object.entries(originals)) {
    if (content !== onDisk[file]) writeFileSync(file, content)
  }
  process.exit(0)
}
const sheet = stylesheet(originals[css])
const refs = new Set(),
  shared = new Set(),
  views = []
for (const file of globSync(['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}']).sort()) {
  const tree = sourceTree(originals[file] ?? read(file))
  for (const c of tree.references) refs.add(c)
  if (!files.includes(file)) continue
  const classes = [...new Set(tree.elements.flatMap((el) => el.classes))]
  if (!selected.includes(file)) for (const c of [...classes, ...tree.dynamic]) shared.add(c)
  views.push({ file, classes, blockers: tree.blockers })
}
sheet.shared = shared
await run()

async function run() {
  if (command === 'analyze') {
    const analysis = {
      declarations: sheet.inventory,
      rules: sheet.rules.map(({ text, media, unsupported }) => ({ selector: text, media, unsupported })),
      views,
      references: [...refs].sort(),
    }
    if (flags.includes('--json')) console.log(JSON.stringify(analysis, null, 2))
    else {
      console.log(
        sheet.inventory.length,
        'declarations,',
        sheet.rules.length,
        'class selectors,',
        refs.size,
        'runtime/test class references',
      )
      for (const v of views)
        console.log(v.file, v.classes.length, 'static classes,', v.blockers.length, 'dynamic sites')
    }
    return
  }
  const writes = {},
    reports = []
  const migrations = []
  const emitted = flags.includes('--built') ? emittedClasses(globSync('dist/assets/*.css').map(read)) : null
  if (emitted) {
    for (const rule of sheet.rules)
      for (const name of rule.classes) {
        if (emitted.has(name)) throw Error('Tailwind utility collides with legacy CSS: ' + name)
      }
  }
  const workspace = sheet.root.nodes.some(
    (n) =>
      (n.name === 'import' && n.params === tailwindImport) ||
      (n.name === 'source' && n.params.includes('*')),
  )
  if (workspace) {
    if (sheet.rules.length) throw Error('Application CSS classes are not permitted after migration')
    for (const file of selected) {
      const classes = workspaceClasses(originals[file])
      const missing = classes.filter((c) => emitted && !emitted.has(c) && !['group', 'peer'].includes(c))
      if (missing.length) throw Error(file + ' missing utilities: ' + missing.join(', '))
      console.log(file, classes.length, 'utilities validated')
    }
    return
  }
  for (const file of selected) {
    const source = originals[file]
    const tree = sourceTree(source)
    const utilities = command === 'verify' ? validateOutput(source, sheet) : []
    const { output, report: r } = await transform(source, sheet, refs, file)
    if (command === 'verify') {
      if (r.issues.size) throw Error(file + ': ' + [...r.issues].join(', '))
      if (output !== source) throw Error('Migration still changes ' + file)
      if (!utilities.length && tree.elements.some((e) => e.cls)) throw Error('Unmigrated: ' + file)
      if (emitted) {
        const missing = [...new Set(utilities)].filter((name) => !emitted.has(name))
        if (missing.length) throw Error('Missing from production CSS: ' + missing.join(', '))
      }
      console.log(
        file,
        new Set(utilities).size,
        'distinct utilities validated' + (emitted ? ' against production CSS' : ''),
      )
      continue
    }
    migrations.push(r)
    const result = {
      file,
      boundaries: [...r.boundaryRules].map((r) => r.text),
      decisions: r.decisions,
    }
    reports.push(result)
    if (output !== source && !r.issues.size) {
      const next = await transform(output, sheet, refs, file)
      if (next.output !== output || next.report.issues.size) r.issues.add('Unsafe second pass in ' + file)
      writes[file] = output
    }
    result.issues = [...r.issues]
    if (r.issues.size) process.exitCode = 1
    if (!flags.includes('--json')) {
      console.error(file, r.decisions.length, 'decisions')
      for (const rule of r.boundaryRules) console.error('Shared component uses its own defaults:', rule.text)
      for (const issue of r.issues) console.error('Blocked:', issue)
      if (flags.includes('--dry-run') && !r.issues.size && output !== source) process.stdout.write(output)
    }
  }
  if (command === 'verify') return
  if (process.exitCode || !Object.keys(writes).length) {
    if (flags.includes('--json')) console.log(JSON.stringify(reports, null, 2))
    return
  }
  const remaining = new Set(
    selected.flatMap((f) => sourceTree(writes[f] ?? originals[f]).elements.flatMap((el) => el.classes)),
  )
  // Limit scanning to migrated files so legacy tokens never opt into utilities accidentally.
  sheet.root.walkAtRules('import', (rule) => {
    if (!rule.params.includes('tailwindcss/utilities.css') || !rule.params.includes('source(none)')) return
    const registered = new Set()
    sheet.root.walkAtRules('source', (node) => registered.add(node.params))
    for (const file of Object.keys(writes).sort().reverse()) {
      const params = JSON.stringify('./' + relative(dirname(css), file).replaceAll('\\', '/'))
      if (!registered.has(params)) rule.after({ name: 'source', params })
    }
  })
  const pruned = prune(sheet, migrations, remaining, refs)
  if (pruned !== originals[css]) writes[css] = pruned
  if (flags.includes('--json')) console.log(JSON.stringify(reports, null, 2))
  if (flags.includes('--dry-run') && pruned !== originals[css] && !flags.includes('--json')) {
    console.error(
      'Stylesheet declarations retired:',
      sheet.inventory.length - stylesheet(pruned).inventory.length,
    )
  }
  if (!flags.includes('--dry-run')) {
    // Validate the complete scope again before changing any file.
    for (const [file, content] of Object.entries(onDisk)) {
      if (read(file) !== content) throw Error('Edited during migration: ' + file)
      if (replay && !(file in writes)) writes[file] = originals[file]
      if (writes[file] === content) delete writes[file]
    }
    if (!Object.keys(writes).length) return
    const hashes = Object.fromEntries(Object.keys(originals).map((f) => [f, hash(writes[f] ?? onDisk[f])]))
    mkdirSync(cache, { recursive: true })
    writeFileSync(snapshot, JSON.stringify({ originals, hashes }))
    for (const [file, content] of Object.entries(writes)) writeFileSync(file, content)
  }
}
