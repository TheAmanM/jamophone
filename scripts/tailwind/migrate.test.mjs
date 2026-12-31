import { readFileSync } from 'node:fs'
import { assertStyleContract } from './colors.mjs'
import { nativeClasses } from './defaults.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { emittedClasses, stylesheet, sourceTree } from './analyze.mjs'
import { transform, validateOutput } from './transform.mjs'
import { prune } from './prune.mjs'
import { compact, ordered, responsiveColumns } from './utilities.mjs'

async function migrate(css, source, shared = []) {
  const sheet = stylesheet(css)
  sheet.shared = new Set(shared)
  const refs = sourceTree(source).references
  const { output, report } = await transform(source, sheet, refs)
  assert.deepEqual([...report.issues], [])
  const remaining = new Set(sourceTree(output).elements.flatMap((e) => e.classes))
  const nextCss = prune(sheet, [report], remaining, refs)
  const again = await transform(output, stylesheet(nextCss), refs)
  assert.equal(again.output, output)
  return { output, nextCss, report }
}

test('resolves specificity, source order, children and root colors', async () => {
  const { output, nextCss } = await migrate(
    `
    :root { --accent: #20263b }
    .rail > .entry { color: var(--accent); gap: 4px }
    .entry { color: white; gap: 10px }
    .rail { display: flex; padding: 8px 12px }
    .rail { padding-left: 16px }
    .rail > .entry:hover:not(:disabled) { color: #fff }
  `,
    '<nav className="rail"><button className="entry">Item</button></nav>',
  )
  assert.match(output, /flex/)
  assert.match(output, /pl-4/)
  assert.match(output, /pr-3/)
  assert.match(output, /py-2/)
  assert.match(output, /gap-1\b/)
  assert.match(output, /text-foreground/)
  assert.match(output, /hover:enabled:text-primary-foreground/)
  assert.doesNotMatch(nextCss, /\.entry|\.rail/)
})

test('retired ancestor hooks never leak into output and other consumers keep their rules', async () => {
  const { output, nextCss } = await migrate(
    '.frame, .elsewhere { display: flex } .frame .badge { border-radius: 8px } .badge { display: grid }',
    '<div className="frame"><Badge/></div>',
    ['badge', 'elsewhere'],
  )
  assert.match(output, /className="flex"/)
  assert.doesNotMatch(nextCss, /\.frame/)
  assert.match(nextCss, /\.elsewhere/)
  assert.match(nextCss, /\.badge/)
})

test('blocks dependencies on class locators rather than retaining their hooks', async () => {
  const source = 'const node = <div className="trigger"/>; document.querySelector(".trigger")'
  const { report } = await transform(
    source,
    stylesheet('.trigger { display:grid }'),
    sourceTree(source).references,
  )
  assert.match([...report.issues].join(' '), /runtime or test selector/)
})

test('validates all class tokens, including mixed, nested and component attributes', async () => {
  const sheet = stylesheet('.custom { display:flex }')
  for (const source of [
    '<div className="custom flex"/>',
    '<div className="grid"><Child className="custom"/></div>',
    '<div className="grid"><i className="custom"/></div>',
    '<div className={computed}/>',
    '<div class="other"/>',
    '<div className="unknown"/>',
    '<div className="tw:flex"/>',
    '<div className="w-[12px]"/>',
    '<div className="flex" {...extra}/>',
  ])
    assert.throws(() => validateOutput(source, sheet), source)
  const { report } = await transform('<div className="custom flex"/>', sheet)
  assert.ok(report.issues.size)
  assert.throws(() => validateOutput('<div className="flex"/>', stylesheet('.flex { display:block }')))
})

test('maps pointer groups and container-independent states onto the right nodes', async () => {
  const { output } = await migrate(
    `
    .row:hover .swatch { border-color: #fff }
    .row:focus-within { background: #fff }
    @media (max-width: 740px) { .row span { display:none } }
  `,
    '<label className="row"><span className="swatch" /></label>',
  )
  assert.match(output, /group /)
  assert.match(output, /group-hover:border-background/)
  assert.match(output, /focus-within:bg-background/)
  assert.match(output, /max-md:hidden/)
})

test('converts repeated hairlines to utility-only tracks driven by the original count', async () => {
  const { output, nextCss } = await migrate(
    '.meter { width:100%; height:100%; background:linear-gradient(to right, #fff 1px, transparent 1px) 0 0 / calc(100% / var(--steps) / 3) 100% }',
    '<div className="meter" style={{"--steps": count}}>Content</div>',
  )
  assert.match(output, /size-full/)
  assert.match(output, /length: count \* 3/)
  assert.match(output, /border-background/)
  assert.doesNotMatch(output, /style=|--steps|meter/)
  assert.doesNotMatch(nextCss, /linear-gradient/)
})

test('fails closed for unsupported paints, fonts and padding formulas', async () => {
  for (const css of [
    'background:linear-gradient(var(--tint), transparent)',
    'font:var(--font)',
    'padding:max(1vw, 1rem)',
  ]) {
    const { report } = await transform('<div className="meter"/>', stylesheet('.meter {' + css + '}'))
    assert.ok(report.issues.size)
  }
})

test('prunes only classes in use, even when a non-class attribute shares a name', async () => {
  const { output, nextCss } = await migrate(
    '.email { width:100% } .other { display:flex }',
    '<input type="email" className="email"/>',
  )
  assert.match(output, /type="email"/)
  assert.doesNotMatch(nextCss, /\.email/)
  assert.match(nextCss, /\.other/)
})

test('blocks unknown, dynamic, and ambiguous source patterns', async () => {
  for (const [css, source] of [
    ['.box { clip-path: inset(3%) }', '<div className="box"/>'],
    ['.box { display:flex }', '<div className={name}/>'],
    ['.box { display:flex }', '<Widget className="box"/>'],
    ['.box { display:flex }', '<div {...props}/>'],
    ['.box + .box { display:flex }', '<div className="box"/>'],
    ['@media (max-height: 300px) { .box { display:grid } }', '<div className="box"/>'],
  ])
    assert.ok((await transform(source, stylesheet(css))).report.issues.size, source)
})

test('utility validation rejects unknown and arbitrary classes', () => {
  assert.throws(() => ordered(['w-[10px]']))
  assert.throws(() => ordered(['nonexistent']))
  assert.deepEqual(compact(['pt-4', 'pr-4', 'pb-4', 'pl-4']), ['p-4'])
  assert.deepEqual(compact(['pt-4', 'pb-2']), ['pt-4', 'pb-2'])
})

test('the column policy is derived from available space, not fixed card counts', () => {
  assert.deepEqual(
    responsiveColumns(
      'repeat(auto-fill, minmax(350px, 1fr))',
      '16px',
      'max(24px, calc((100vw - 900px) / 2))',
    ),
    ['grid-cols-1', 'md:grid-cols-2'],
  )
  assert.equal(responsiveColumns('repeat(auto-fill, minmax(12em, 1fr))', '16px', 'auto'), null)
})

test('CLI dry runs, folder blocking, replay and protecting edits', async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const { spawnSync } = await import('node:child_process')
  const cwd = mkdtempSync(join(tmpdir(), 'tailwind-pilot-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, 'src/items'), { recursive: true })
  const run = (...args) =>
    spawnSync(process.execPath, [fileURLToPath(new URL('cli.mjs', import.meta.url)), ...args], {
      cwd,
      encoding: 'utf8',
    })
  const entry = 'src/items/Card.tsx'
  const file = join(cwd, entry)
  const css = join(cwd, 'src/styles.css')
  const original = 'export const card = <div className="box"/>'
  const originalCss = '.box { display:grid } .list { display:flex }'
  writeFileSync(file, original)
  writeFileSync(css, originalCss)
  writeFileSync(join(cwd, 'src/items/Other.tsx'), 'export const other = <div className={value}/>')
  const dry = run('migrate', entry, '--dry-run')
  assert.equal(dry.status, 0, dry.stderr)
  assert.match(dry.stdout, /grid/)
  assert.equal(readFileSync(file, 'utf8'), original)
  assert.equal(run('migrate', 'src/items').status, 1)
  assert.equal(readFileSync(file, 'utf8'), original)
  assert.equal(readFileSync(css, 'utf8'), originalCss)
  const apply = run('migrate', entry)
  assert.equal(apply.status, 0, apply.stderr)
  assert.equal(readFileSync(file, 'utf8'), dry.stdout)
  assert.doesNotMatch(readFileSync(css, 'utf8'), /\.box/)
  assert.equal(run('verify', entry).status, 0)
  assert.equal(run('migrate', entry, '--replay', '--dry-run').stdout, dry.stdout)
  writeFileSync(file, dry.stdout.replace('grid', 'leftover grid'))
  assert.equal(run('verify', entry).status, 1)
  assert.equal(run('migrate', entry).status, 1)
  assert.match(readFileSync(file, 'utf8'), /leftover grid/)
  writeFileSync(file, 'const label = "user edit"\n' + dry.stdout)
  const refused = run('migrate', entry, '--replay')
  assert.match(refused.stderr, /Edited since migration/)
  assert.match(readFileSync(file, 'utf8'), /user edit/)
})

test('unbreakable flex items reflow unless the container specifies wrapping', async () => {
  const source = '<section className="tools"><a>Link</a><a>More</a></section>'
  const css = '.tools { display: flex } .tools a { white-space: nowrap }'
  assert.match((await migrate(css, source)).output, /flex-wrap/)
  assert.doesNotMatch((await migrate(css + '.tools { flex-wrap: nowrap }', source)).output, /flex-wrap/)
})

test('only unprefixed, compiled utilities count as migrated', async () => {
  const css = '@layer legacy { .shadow { color: red } } @layer utilities { .grid { display:grid } }'
  assert.deepEqual([...emittedClasses([css])], ['grid'])
  assert.ok((await transform('<div className="tw:flex"/>', stylesheet(''))).report.issues.size)
  const { output } = await migrate('.panel { display:grid }', '<div className="panel"/>')
  assert.match(output, /className="grid"/)
  await assert.rejects(
    () => transform('<div className="panel"/>', stylesheet('.panel {display:grid} .grid {color:red}')),
    /also defined/,
  )
})

test('snaps dimensions, gutters and signed margins to the approved spacing steps', async () => {
  const { output } = await migrate(
    '.panel { height:38px; width:230px; padding:30px 0 70px; margin-bottom:22px; margin-top:-22px } .panel span { height:190px }',
    '<section className="panel"><span/></section>',
  )
  for (const token of ['h-10', 'w-56', 'pt-8', 'pb-16', 'mb-6', '-mt-6', 'h-48'])
    assert.ok(output.includes(token), token)
  const { report } = await transform('<div className="wide"/>', stylesheet('.wide { width: 800px }'))
  assert.ok(report.issues.size)
})

test('verification rejects off-scale spacing, including variants and compact forms', () => {
  for (const token of [
    'h-9.5',
    'w-57.5',
    'max-w-344',
    'md:-mt-5.5',
    'hover:gap-x-6.5',
    'size-47.5',
    'px-13!',
  ]) {
    assert.throws(() => ordered([token]), /Outside approved spacing scale/)
  }
  ordered(['max-w-7xl', 'gap-3.5', 'px-px', 'w-1/2', 'z-50', 'text-muted-foreground'])
})

test('rejects literal palettes in normal, state, opacity, and border utilities', async () => {
  for (const c of [
    'border-slate-300',
    'bg-white',
    'text-black',
    'md:hover:text-blue-500/50',
    'from-indigo-300',
    'shadow-red-500',
    'inset-ring-slate-200',
    'fill-transparent',
    'bg-[#fff]',
  ]) {
    assert.throws(() => ordered([c]), c)
    await assert.rejects(transform('<div className="' + c + '"/>', stylesheet('')), c)
  }
  ordered([
    'border-border',
    'bg-primary',
    'hover:text-accent-foreground',
    'ring-ring',
    'text-muted-foreground',
  ])
})

test('checks paint in JSX attributes and style expressions, including nested fallbacks', () => {
  for (const source of [
    '<Icon color="#ff9322"/>',
    '<path fill="blue"/>',
    '<Icon color="var(--color-unknown)"/>',
    '<div style={{backgroundColor:"rgb(0 1 2)"}}/>',
    '<span style={{border:"1px solid red"}}/>',
    '<Icon color={layer.color || "blue"}/>',
    '<div style={other}/>',
    '<div style={{...fallback}}/>',
  ])
    assert.throws(() => validateOutput(source, stylesheet('')), source)
  validateOutput('<Icon color={layer.color}/>', stylesheet(''))
  validateOutput('<Icon color="var(--color-primary)"/>', stylesheet(''))
})

test('maps input colors by CSS role and converts static component colors', async () => {
  const { output } = await migrate(
    '.action { background:#20263b; color:#fff } .action:hover { background:#343c57 }',
    '<button className="action"><Icon color="#ffcf25"/></button>',
  )
  assert.match(output, /bg-primary /)
  assert.match(output, /text-primary-foreground/)
  assert.match(output, /hover:bg-primary\/90/)
  assert.match(output, /COLORS\[5\]\.hex/)
  assert.doesNotMatch(output, /#/)
})

test('limits color roles and opacity without rejecting fractional widths', () => {
  ordered(['hover:bg-primary/90', 'text-muted-foreground/60', 'opacity-50', 'w-1/2'])
  for (const c of [
    'hover:bg-primary/89!',
    'opacity-37',
    'bg-primary-hover',
    'border-border-strong',
    'bg-ghost-note',
  ])
    assert.throws(() => ordered([c]), c)
})

test('keeps explicit roles and accepts only stock shadow sizes or semantic shadow paint', async () => {
  const { output } = await migrate(
    '.panel {box-shadow:var(--shadow-lg);background:var(--color-foreground)}',
    '<div className="panel"/>',
  )
  assert.match(output, /shadow-lg/)
  assert.match(output, /bg-foreground/)
  ordered(['hover:shadow-md', 'shadow-overlay/20'])
  assert.throws(() => ordered(['shadow-slate-500']))
})

test('workspace selector migration separates selector chains from JS property access', async () => {
  const { rewriteHooks } = await import('./workspace.mjs')
  const hooks = new Set(['note', 'live', 'silent'])
  const source =
    "page.locator('.note.live'); const code = `this.silent[0]++; document.querySelector('.note')`"
  const output = rewriteHooks(source, hooks)
  assert.ok(output.includes('[data-ui~="note"][data-ui~="live"]'))
  assert.ok(output.includes('this.silent[0]++'))
  assert.equal(rewriteHooks(output, hooks), output)
})

test('validate defaults, forwarded component props and state utilities', async () => {
  const { workspaceClasses } = await import('./validate-workspace.mjs')
  const code =
    "function Pane({className='bg-accent'}){return <div className={`data-active:opacity-50 ${className}`}/>}"
  assert.deepEqual(new Set(workspaceClasses(code)), new Set(['bg-accent', 'data-active:opacity-50']))
  for (const value of ['w-57.5', 'custom-style', 'px-[3px]', 'bg-unknown'])
    assert.throws(() => workspaceClasses(code.replace('bg-accent', value)))
  assert.throws(() => workspaceClasses('<div className={getClasses()}/>'))
})

test('refine moves scoped declarations while retaining runtime hooks and geometry', async () => {
  const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const { execFileSync } = await import('node:child_process')
  const cwd = mkdtempSync(join(tmpdir(), 'tailwind-refine-'))
  const run = (...flags) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./cli.mjs', import.meta.url)), 'refine', ...flags],
      { cwd, encoding: 'utf8' },
    )
  try {
    mkdirSync(join(cwd, 'src'))
    const css = join(cwd, 'src/styles.css'),
      view = join(cwd, 'src/View.tsx')
    const original =
      '@layer states { [data-ui~="panel"] {width: var(--side); display:flex} [data-ui~="live"] span {opacity:.5} [data-ui~="child"] {font-weight:500} }'
    writeFileSync(css, original)
    writeFileSync(
      view,
      'const item = <div data-ui={`panel${playing ? " live" : ""}`}><span data-ui="child">Item</span></div>; document.querySelector(\'[data-ui~="child"]\')',
    )
    run('--dry-run')
    assert.equal(readFileSync(css, 'utf8'), original)
    run()
    const output = readFileSync(view, 'utf8')
    assert.match(output, /group-data-live:opacity-50/)
    assert.match(output, /data-ui="child"/)
    assert.match(output, /font-medium/)
    assert.match(readFileSync(css, 'utf8'), /width: var\(--side\)/)
    assert.equal(run('--dry-run'), '')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('the entry stylesheet admits only the Tailwind configuration and semantic roles', () => {
  const css = readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8')
  assertStyleContract(css)
  assert.throws(() => assertStyleContract(css.replace(' source(".")', '')), /Only the approved/)
  assert.throws(() => assertStyleContract('/* comment */\n' + css), /Only the approved/)
  for (const extra of [
    'html, body { margin: 0 }',
    '@layer base { button { padding: 0 } }',
    '@import "other.css";',
    '@utility custom { display: flex }',
    '@theme { --spacing: 2px; }',
  ]) {
    assert.throws(() => assertStyleContract(css + extra), /Only the approved/)
  }
  assert.throws(
    () => assertStyleContract(css.replace('--color-primary:', '--color-other:')),
    /Only the approved/,
  )
})

test('native resets respect explicit button styles and are repeatable', () => {
  const classes = nativeClasses('button', [
    'px-4',
    'py-2',
    'bg-primary',
    'text-primary-foreground',
    'cursor-grab',
  ])
  assert.deepEqual(nativeClasses('button', classes), classes)
  assert.ok(classes.includes('border-0'))
  for (const extra of ['p-0', 'cursor-pointer', 'bg-background/0', 'text-foreground'])
    assert.ok(!classes.includes(extra))
})
