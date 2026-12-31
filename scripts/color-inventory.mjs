// Build an inventory from repository inputs, never generated bundles or dependencies.
import { readFileSync, globSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { PNG } from 'pngjs'
import postcss from 'postcss'
import names from 'color-name'
import { parse } from '@babel/parser'

const lock = 'colors.lock.json'
const color =
  /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)\([^()]*\)/gi
const palette =
  /\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)\b|\b(?:bg|text|border|ring|outline|stroke|fill|shadow|from|to|via|accent|divide|caret|decoration|placeholder)-(?:white|black|transparent)\b/g
const byValue = new Map()
const variables = {},
  images = {},
  mixes = new Set()
const pixels = new Map()
function record(value, path) {
  const key = value
    .toLowerCase()
    .replace(/^#([\da-f]{3,4})$/, (_, short) => '#' + [...short].map((c) => c + c).join(''))
  if (!byValue.has(key)) byValue.set(key, {})
  const counts = byValue.get(key)
  counts[path] = (counts[path] ?? 0) + 1
}
function scan(text, path, paint = false) {
  for (const m of text.matchAll(color)) record(m[0], path)
  if (paint) {
    for (const word of text.replace(/var\([^)]*\)/g, '').split(/[^a-zA-Z-]+/)) {
      const key = word.toLowerCase()
      if (Object.hasOwn(names, key))
        record('#' + names[key].map((n) => n.toString(16).padStart(2, '0')).join(''), path)
      if (key === 'transparent') record(key, path)
    }
  }
  for (const m of text.matchAll(/color-mix\((?:[^()]|\([^()]*\))*\)/gi)) mixes.add(m[0])
}
function scanCode(text, path) {
  const ast = parse(text, { sourceType: 'unambiguous', plugins: ['typescript', 'jsx'] })
  function visit(n, paint = false) {
    if (!n?.type) return
    if (n.type === 'StringLiteral' || n.type === 'TemplateElement') {
      const str = n.type === 'StringLiteral' ? n.value : n.value.raw
      scan(str, path, paint)
      for (const m of str.matchAll(palette)) record(m[0], path)
      return
    }
    const key =
      n.type === 'JSXAttribute' ? n.name.name : n.type === 'ObjectProperty' ? (n.key.name ?? n.key.value) : ''
    for (const [field, child] of Object.entries(n)) {
      const isPaint =
        paint || (field === 'value' && /(?:color|fill|stroke|background|border|shadow|outline|style)/i.test(key))
      if (Array.isArray(child)) child.forEach((c) => visit(c, isPaint))
      else if (typeof child === 'object') visit(child, isPaint)
    }
  }
  visit(ast)
}

const tracked = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  encoding: 'utf8',
})
const files =
  tracked.status === 0
    ? tracked.stdout.split('\0').filter(Boolean)
    : globSync('**/*', {
        exclude: [
          'node_modules/**',
          'dist/**',
          'test-results/**',
          '.git/**',
          '.vercel/**',
          '.next/**',
          'exports/**',
        ],
        withFileTypes: true,
      })
        .filter((f) => f.isFile())
        .map((f) => (f.parentPath + '/' + f.name).replace(/^\.\//, ''))
for (const file of [...new Set(files)].sort()) {
  if (file === lock) continue
  const buf = readFileSync(file)
  if (/\.png$/i.test(file)) {
    const { data } = PNG.sync.read(buf)
    const counts = new Map()
    for (let i = 0; i < data.length; i += 4) {
      const rgba = data.readUInt32BE(i)
      counts.set(rgba, (counts.get(rgba) ?? 0) + 1)
    }
    images[file] = { uniqueRGBA: counts.size, sha256: createHash('sha256').update(buf).digest('hex') }
    pixels.set(file, counts)
    continue
  }
  if (buf.includes(0)) continue
  const text = buf.toString()
  if (/\.css$/.test(file)) {
    postcss.parse(text).walkDecls((d) => {
      if (
        d.prop.startsWith('--') &&
        d.prop !== '--color-*' &&
        (d.parent.name === 'theme' || d.parent.selector === ':root') &&
        (d.prop.startsWith('--color-') || /^(?:#|rgb|oklch)/.test(d.value))
      ) {
        if (Object.hasOwn(variables, d.prop)) throw Error('Duplicate color definition: ' + d.prop)
        variables[d.prop] = d.value
        scan(d.value, file + ' ' + d.prop, true)
      } else scan(d.value, file, true)
    })
  } else if (/\.[cm]?[jt]sx?$/.test(file)) scanCode(text, file)
  else {
    scan(text, file)
    for (const m of text.matchAll(/(?:fill|stroke|color|background)\s*[:=]\s*["']?([a-z]+)\b/gi))
      scan(m[1], file, true)
    for (const m of text.matchAll(palette)) record(m[0], file)
  }
}
const layers = Object.fromEntries(
  [...readFileSync('src/model.ts', 'utf8').matchAll(/name: '([^']+)', hex: '(#[0-9a-f]{6})'/gi)].map((m) => [
    m[1],
    m[2],
  ]),
)
const inventory = {
  variables,
  layers,
  mixes: [...mixes].sort(),
  colors: Object.fromEntries([...byValue].sort()),
  images,
}
if (process.argv.includes('--pixels')) {
  console.log('asset,rgba,pixels')
  for (const [file, counts] of pixels)
    for (const [c, n] of counts) console.log(file + ',#' + c.toString(16).padStart(8, '0') + ',' + n)
} else if (process.argv.includes('--json')) console.log(JSON.stringify(inventory, null, 2))
else {
  const expected = JSON.parse(readFileSync(lock, 'utf8'))
  for (const [section, values] of Object.entries(inventory)) {
    for (const key of new Set([...Object.keys(values), ...Object.keys(expected[section] ?? {})])) {
      if (!isDeepStrictEqual(values[key], expected[section]?.[key])) {
        console.error(
          'Color lock mismatch',
          section,
          key,
          'expected',
          expected[section]?.[key],
          'found',
          values[key],
        )
        process.exitCode = 1
      }
    }
  }
  if (!process.exitCode)
    console.log('Color inventory matches', byValue.size, 'source values and', pixels.size, 'PNG assets')
}
