import { dirname, relative } from 'node:path'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import names from 'color-name'
import { parse } from '@babel/parser'

const palette = new Map(
  Object.entries({
    background: 'white',
    foreground: 'slate-800',
    primary: 'slate-800',
    'primary-foreground': 'white',
    muted: 'slate-100',
    'muted-foreground': 'slate-500',
    accent: 'slate-100',
    'accent-foreground': 'slate-800',
    destructive: 'red-600',
    'destructive-foreground': 'white',
    border: 'slate-200',
    input: 'slate-300',
    ring: 'blue-600',
    overlay: 'black',
  }),
)
const stylesheet = postcss.parse(readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8'))
const tokens = new Map()
stylesheet.walkAtRules('theme', (rule) =>
  rule.walkDecls((d) => {
    if (!d.prop.startsWith('--color-') || d.prop === '--color-*') return
    const role = d.prop.slice(8)
    if (!palette.has(role) || d.value !== 'var(--color-' + palette.get(role) + ')' || tokens.has(role))
      throw Error('Invalid or duplicate color token: ' + d.prop)
    tokens.set(role, d.value)
  }),
)
for (const role of palette.keys()) if (!tokens.has(role)) throw Error('Missing color token: ' + role)
export const opacitySteps = new Set([
  '0',
  '5',
  '10',
  '15',
  '20',
  '25',
  '30',
  '40',
  '50',
  '60',
  '75',
  '80',
  '90',
  '100',
])
export const semanticTheme =
  '@theme { --color-*: initial; ' +
  [...tokens].map(([k, v]) => '--color-' + k + ':' + v + ';').join(' ') +
  ' }'

// These literals are legacy input keys only. The values returned are roles.
const legacy = new Map(
  Object.entries({
    '#fff': 'background',
    '#ffffff': 'background',
    white: 'background',
    '#20263b': 'foreground',
    '#343c57': 'primary/90',
    '#5d6579': 'muted-foreground',
    '#e6e8ee': 'border',
    '#d3d7e0': 'input',
    '#f5f6f9': 'accent',
    '#1373d6': 'ring',
  }),
)
export function roleFor(value, property, state = '') {
  const mixed = /^color-mix\(in srgb, var\(--color-([\w-]+)\) (\d+)%, transparent\)$/.exec(value)
  if (mixed && tokens.has(mixed[1]) && opacitySteps.has(mixed[2])) return mixed[1] + '/' + mixed[2]
  const explicit = token.exec(value)?.[1]
  if (explicit) return tokens.has(explicit) ? explicit : undefined
  const role = legacy.get(value.toLowerCase())
  if (!role || !tokens.has(role.split('/')[0])) return undefined
  if (role === 'foreground' && property.startsWith('background')) return 'primary'
  if (role === 'background' && property === 'color') return 'primary-foreground'
  if (role === 'foreground' && property === 'color' && state.includes('hover:')) return 'accent-foreground'
  return role
}

const paint = /^(?:color|fill|stroke|stopColor|floodColor|lightingColor|background|.*Color)$/i
const literal = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\s*\(/i
const token = /^var\(--color-([\w-]+)\)$/
const named = (s) => Object.hasOwn(names, s.toLowerCase()) || /^(?:transparent|currentcolor)$/i.test(s)

const instruments = [
  ...readFileSync(new URL('../../src/model.ts', import.meta.url), 'utf8').matchAll(
    /name: '[^']+', hex: '(#[0-9a-f]{6})'/gi,
  ),
].map((m) => m[1])

export function rewriteColors(elements, edits, source, file) {
  let needsColors = false
  for (const el of elements)
    for (const attr of el.tag.attributes) {
      if (!paint.test(attr.name?.name)) continue
      const node = attr.value?.expression ?? attr.value
      if (node?.type !== 'StringLiteral') continue
      if (token.test(node.value)) continue
      const index = instruments.indexOf(node.value.toLowerCase())
      if (index >= 0) {
        needsColors = true
        edits.push([attr.value.start, attr.value.end, '{COLORS[' + index + '].hex}'])
        continue
      }
      const role = roleFor(node.value, attr.name.name)
      if (tokens.has(role)) edits.push([attr.value.start, attr.value.end, '"var(--color-' + role + ')"'])
    }
  if (needsColors) {
    let path = relative(dirname(file), 'src/model').replaceAll('\\', '/')
    if (!path.startsWith('.')) path = './' + path
    const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
    const imported = ast.program.body.some(
      (n) =>
        n.type === 'ImportDeclaration' &&
        n.source.value === path &&
        n.importKind !== 'type' &&
        n.specifiers.some((s) => s.imported?.name === 'COLORS' && s.local.name === 'COLORS'),
    )
    if (!imported) edits.push([0, 0, "import { COLORS } from '" + path + "'\n"])
  }
}

export function validatePaint(source) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
  function check(node, style = false) {
    if (!node?.type) return
    const key =
      node.type === 'JSXAttribute'
        ? node.name.name
        : node.type === 'ObjectProperty'
          ? (node.key.name ?? node.key.value)
          : ''
    const value = node.value?.expression ?? node.value
    if (key === 'style' && value?.type !== 'ObjectExpression')
      throw Error('Cannot verify dynamic style at line ' + node.loc.start.line)
    if (style && node.type === 'SpreadElement') throw Error('Cannot verify spread style')
    if (key && paint.test(key)) {
      const role = value?.type === 'StringLiteral' && token.exec(value.value)?.[1]
      // Only direct data properties may supply runtime paint. Do not accept
      // arbitrary expressions, literal fallbacks or undefined custom properties.
      const data =
        value?.type === 'MemberExpression' &&
        !value.computed &&
        paint.test(value.property.name) &&
        value.object.type === 'Identifier'
      const instrument =
        value?.type === 'MemberExpression' &&
        !value.computed &&
        value.property.name === 'hex' &&
        value.object.computed &&
        value.object.object?.name === 'COLORS' &&
        value.object.property.type === 'NumericLiteral' &&
        Object.hasOwn(instruments, value.object.property.value)
      if (!instrument && !data && !tokens.has(role))
        throw Error('Expected a declared color variable for ' + key + ' at line ' + node.loc.start.line)
    }
    if (node.type === 'StringLiteral' || node.type === 'TemplateElement') {
      const text = node.type === 'StringLiteral' ? node.value : node.value.raw
      if (literal.test(text) || (style && text.split(/[\s,]+/).some(named)))
        throw Error('Hardcoded color at line ' + node.loc.start.line)
      if (text.includes('var(--color-') && !tokens.has(token.exec(text)?.[1]))
        throw Error('Undeclared color variable: ' + text)
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach((c) => check(c, style))
      else if (typeof child === 'object')
        check(child, style || /^(?:style|border|boxShadow|textShadow|outline|backgroundImage)$/i.test(key))
    }
  }
  check(ast)
}

export function checkColorUsage(css) {
  const used = new Set()
  function collect(text) {
    for (const [, role] of text.matchAll(/var\(--color-([\w-]+)\)/g)) {
      if (used.has(role)) continue
      if (!tokens.has(role)) throw Error('Missing color role: ' + role)
      used.add(role)
    }
  }
  collect(css)
  for (const role of tokens.keys()) if (!used.has(role)) throw Error('Unused color role: ' + role)
}

// Keep the application entry point closed to extra selectors, imports and directives.
export function assertStyleContract(source) {
  const expected = [
    '/* Keep native control defaults independent of Preflight. */',
    '@layer theme, base, utilities, states;',
    '@import "tailwindcss/theme.css" layer(theme);',
    '@import "tailwindcss/utilities.css" layer(utilities) source(none);',
    '@source "./**/*.tsx";',
    '@theme static {',
    ...Array.from(palette, ([role, color]) => `--color-${role}: var(--color-${color});`),
    '}',
  ]
  const lines = source
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.join('\n') !== expected.join('\n'))
    throw Error('Only the approved Tailwind imports, source and semantic theme are allowed in src/styles.css')
}
