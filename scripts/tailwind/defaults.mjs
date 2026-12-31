// Without Preflight, reset native margins and controls at their point of use.
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { format } from 'prettier'
import { sourceTree } from './analyze.mjs'
import { ordered } from './utilities.mjs'
import { workspaceClasses } from './validate-workspace.mjs'

export function nativeClasses(name, classes, tip) {
  const set = new Set(classes)
  const add = (s) => s.split(' ').forEach((c) => set.add(c))
  const has = (re) => [...set].some((c) => re.test(c))
  if (/^(h[1-6]|p|dl|dd|ul|fieldset)$/.test(name)) {
    if (!has(/^m-/)) add('m-0')
    if (!has(/^min-w-/)) add('min-w-0')
    if (name === 'ul' || name === 'fieldset') add('p-0 border-0 list-none')
    if (/^h[12]$/.test(name)) add('font-semibold')
  }
  if (name === 'em') add('not-italic text-muted-foreground')
  if (name === 'small' && !has(/^text-(foreground|muted-foreground|primary|accent)/))
    add('text-muted-foreground')
  if (name === 'button') {
    if (has(/^cursor-(?!pointer$)/)) set.delete('cursor-pointer')
    if (!has(/^cursor-/)) add('cursor-pointer')
    add('select-none disabled:cursor-default disabled:opacity-40')
    if (!has(/^border(?:-\d+)?$/)) add('border-0')
    if (!has(/^bg-/)) add('bg-background/0')
    const covered = (axis, a, b) =>
      has(new RegExp('^p' + axis + '-')) ||
      (has(new RegExp('^p' + a + '-')) && has(new RegExp('^p' + b + '-')))
    if (covered('x', 'l', 'r') && covered('y', 't', 'b')) set.delete('p-0')
    else if (!has(/^p-/)) add('p-0')
    if (!has(/^text-(foreground|primary|destructive|accent|muted|background)/)) add('text-foreground')
  }
  if (name === 'input') add('select-text')
  if (tip && !has(/^(relative|absolute|sticky|fixed)$/)) add('relative')
  return ordered([...set])
}
export async function defaults(dry) {
  const results = new Map()
  for (const file of globSync('src/**/*.tsx')) {
    let s = readFileSync(file, 'utf8')
    const edits = []
    for (const e of sourceTree(s).elements) {
      const tip = e.tag.attributes.some((a) => a.name?.name === 'data-tip')
      if (
        e.opaque ||
        e.cls?.value.expression ||
        (!tip && !/^(h[1-6]|p|dl|dd|ul|fieldset|button|input|small|em)$/.test(e.name))
      )
        continue
      const classes = nativeClasses(e.name, e.classes, tip)
      if (classes.length === e.classes.length && classes.every((c) => e.classes.includes(c))) continue
      const at = e.cls?.start ?? e.tag.name.end
      edits.push([at, e.cls?.end ?? at, (e.cls ? '' : ' ') + 'className="' + classes.join(' ') + '"'])
    }
    if (!edits.length) continue
    for (const [a, b, v] of edits.reverse()) s = s.slice(0, a) + v + s.slice(b)
    s = await format(s, { parser: 'babel-ts', printWidth: 110, singleQuote: true, semi: false })
    workspaceClasses(s)
    results.set(file, s)
  }
  for (const [f, s] of results) {
    console.log(f)
    if (!dry) writeFileSync(f, s)
  }
}
