import { readFileSync } from 'node:fs'
import { __unstable__loadDesignSystem as load } from 'tailwindcss'
import postcss from 'postcss'
import { semanticTheme, roleFor, opacitySteps } from './colors.mjs'

const themeCss = readFileSync(new URL(import.meta.resolve('tailwindcss/theme.css')), 'utf8')
const theme = new Map()
postcss.parse(themeCss).walkDecls((d) => theme.set(d.prop, d.value))
const stock = await load(themeCss)
const system = await load(themeCss + '\n' + semanticTheme)
const rem = 16
const spacing = parseFloat(theme.get('--spacing')) * rem
// Tailwind v4 accepts any numeric multiplier. Keep the traditional scale
// as a separate contract for both conversion and verification.
const steps = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52,
  56, 60, 64, 72, 80, 96,
]
const spacingTokens = new Set(steps.map(String))
const spacingPattern =
  /^-?(?:(?:min-|max-)?[wh]|size|[mp][xytrblse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xyse])?|top|right|bottom|left|start|end|basis|translate(?:-[xyz])?|scroll-[mp][xytrblse]?|border-spacing(?:-[xy])?|indent|leading)-([\d.]+)$/

function closeEnough(px, target) {
  return Math.abs(target - px) <= Math.max(2, px * 0.1)
}

function spacingToken(px) {
  if (px === 1) return 'px'
  const units = px / spacing
  // Prefer the larger step at an exact midpoint.
  const step = steps.reduce((a, b) => (Math.abs(a - units) < Math.abs(b - units) ? a : b))
  return closeEnough(px, step * spacing) ? String(step) : null
}

function scale(namespace) {
  return [...theme]
    .filter(
      ([key, value]) =>
        key.startsWith('--' + namespace + '-') && value.endsWith('rem') && !key.slice(2).includes('--'),
    )
    .map(([key, value]) => [key.slice(namespace.length + 3), parseFloat(value) * rem])
}
function nearest(entries, px) {
  return entries.reduce((a, b) => (Math.abs(a[1] - px) <= Math.abs(b[1] - px) ? a : b))[0]
}
const containers = scale('container'),
  breakpoints = scale('breakpoint'),
  radii = scale('radius'),
  sizes = scale('text')

// Index only utilities that compile to a single, unconditional declaration.
// Composite and scale-based utilities are checked separately before emitting.
const index = new Map()
const candidates = system
  .getClassList()
  .map(([name]) => name)
  .filter(
    (name) => !/\d/.test(name) || /^-?(?:z|opacity|underline-offset|outline-offset|flex)-\d+$/.test(name),
  )
  .sort((a, b) => a.length - b.length || a.localeCompare(b, 'en'))
system.candidatesToCss(candidates).forEach((css, i) => {
  if (!css) return
  const root = postcss.parse(css)
  const rule = root.first
  if (
    root.nodes.length !== 1 ||
    rule.type !== 'rule' ||
    rule.nodes.length !== 1 ||
    rule.first.type !== 'decl'
  )
    return
  const { prop, value } = rule.first
  const key = prop + ':' + (theme.get(value.match(/^var\((--.*)\)$/)?.[1]) ?? value)
  if (!index.has(key)) index.set(key, candidates[i])
})

export function nativeUtilities(classes) {
  const tokens = [...new Set(classes)]
  const compiled = system.candidatesToCss(tokens)
  const defaults = stock.candidatesToCss(tokens)
  return new Set(tokens.filter((token, i) => token === 'group' || compiled[i] || defaults[i]))
}

export function ordered(classes) {
  const all = [...new Set(classes)]
  const css = system.candidatesToCss(all)
  for (const [i, c] of all.entries()) {
    const base = c.split(':').at(-1).replace(/^!|!$/g, '')
    // Tailwind expands stock shadow dimensions with its own fallback paint.
    const stockShadow = base === 'shadow-none' || (base.startsWith('shadow-') && theme.has('--' + base))
    if (
      /(?:^|-)(?:current|transparent|inherit)(?:\/.*)?!?$/.test(c.split(':').at(-1)) ||
      (!stockShadow &&
        /#[a-f0-9]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i.test(css[i]?.split('@property')[0] ?? ''))
    )
      throw Error('Expected semantic color utility: ' + c)
    const alpha =
      /^opacity-(.+)$/.exec(base)?.[1] ?? (css[i]?.includes('var(--color-') ? base.split('/')[1] : undefined)
    if (alpha && !opacitySteps.has(alpha)) throw Error('Outside approved opacity scale: ' + c)
    const numeric = spacingPattern.exec(c.split(':').at(-1).replace(/^!|!$/g, ''))?.[1]
    if (numeric && !spacingTokens.has(numeric)) throw Error('Outside approved spacing scale: ' + c)
    if (c.includes('[') || c.includes(']') || c.includes('(') || (!css[i] && !['group', 'peer'].includes(c)))
      throw Error('Invalid Tailwind utility: ' + c)
  }
  return system
    .getClassOrder(all)
    .sort(([, a], [, b]) => Number((a ?? -1n) - (b ?? -1n)))
    .map(([c]) => c)
}

export function breakpointFor(px) {
  return breakpoints.find(([, width]) => width >= px) ?? breakpoints.at(-1)
}

export function variant(rule) {
  const parts = []
  for (const [at, params] of rule.media) {
    const m = /^\((max|min)-width:\s*(\d+)px\)$/.exec(params)
    if (at !== 'media' || !m) return null
    parts.push((m[1] === 'max' ? 'max-' : '') + breakpointFor(+m[2])[0])
  }
  return [...parts, ...rule.states].map((s) => s + ':').join('')
}

const lengths = {
  width: 'w',
  height: 'h',
  'min-width': 'min-w',
  'min-height': 'min-h',
  'max-width': 'max-w',
  'max-height': 'max-h',
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
  gap: 'gap',
  'column-gap': 'gap-x',
  'row-gap': 'gap-y',
}
const sides = ['top', 'right', 'bottom', 'left']
for (const prop of ['padding', 'margin'])
  for (const side of sides) lengths[prop + '-' + side] = prop[0] + side[0]

export function expand(prop, value) {
  const parts = postcss.list.space(value)
  if (/^(padding|margin)-(inline|block)$/.test(prop)) {
    const [start, end = start] = parts
    const [kind, axis] = prop.split('-')
    return [
      [kind + (axis === 'inline' ? '-left' : '-top'), start],
      [kind + (axis === 'inline' ? '-right' : '-bottom'), end],
    ]
  }
  if (prop === 'inset') {
    const [t, r = t, b = t, l = r] = parts
    return sides.map((side, i) => [side, [t, r, b, l][i]])
  }
  if (prop === 'padding' || prop === 'margin') {
    const [t, r = t, b = t, l = r] = parts
    return sides.map((s, i) => [prop + '-' + s, [t, r, b, l][i]])
  }
  if (prop === 'gap')
    return [
      ['row-gap', parts[0]],
      ['column-gap', parts[1] ?? parts[0]],
    ]
  return [[prop, value]]
}

export function convert(prop, value, variables, state = '') {
  const resolve = (v) => variables.get(v.match(/^var\((--[\w-]+)\)$/)?.[1]) ?? v
  const color = (v) => roleFor(resolve(v), prop, state)
  if (prop === 'opacity' && /^(0|1)$/.test(value)) return ['opacity-' + Number(value) * 100]
  if (prop === 'align-content' && /^(start|end|center)$/.test(value)) return ['content-' + value]
  if (prop === 'outline' && value === 'none') return ['outline-none']
  if (prop === 'transform-origin' && value === '50% 100%') return ['origin-bottom']
  if (prop === 'translate' && value === '0 -50%') return ['-translate-y-1/2']
  if (prop === 'line-height' && +value > 1 && +value <= 1.5)
    return [+value <= 1.25 ? 'leading-tight' : 'leading-snug']
  if (prop === 'letter-spacing' && value === '-.015em') return ['tracking-tight']
  if (prop === 'order' && /^\d+$/.test(value)) return ['order-' + value]
  if (prop === 'text-underline-offset' && /^\dpx$/.test(value)) return ['underline-offset-' + parseInt(value)]
  if (prop === 'outline-color' && color(value)) return ['outline-' + color(value)]
  if (prop === 'outline-offset' && /^-?\dpx$/.test(value))
    return [(parseInt(value) < 0 ? '-' : '') + 'outline-offset-' + Math.abs(parseInt(value))]
  if (prop === 'stroke-width' && /^\d+$/.test(value)) return ['stroke-' + value]
  if (prop === 'filter' && /^blur\(\d+px\)$/.test(value))
    return [
      'blur-' +
        nearest(
          [...theme].filter(([k]) => k.startsWith('--blur-')).map(([k, v]) => [k.slice(7), parseFloat(v)]),
          parseInt(value.slice(5)),
        ),
    ]
  if (prop === 'filter' && /^saturate\([\d.]+\)$/.test(value))
    return ['saturate-' + Math.round(parseFloat(value.slice(9)) * 100)]
  if (prop === 'box-shadow') {
    const pieces = postcss.list.comma(value)
    if (pieces.length > 1) {
      const parts = pieces.map((v) => convert(prop, v, variables, state))
      if (parts.every(Boolean)) return parts.flat()
    }
    const ring = /^(inset )?0 0 0 ([\d.]+)px (.+)$/.exec(value)
    if (ring && color(ring[3]) && (!ring[1] || ring[2] !== '1')) {
      const prefix = ring[1] ? 'inset-ring' : 'ring'
      return [prefix + '-' + Math.round(+ring[2]), prefix + '-' + color(ring[3])]
    }
  }
  if (/^(outline|border)$/.test(prop)) {
    const edge = /^([\d.]+)px (solid|dashed) (.+)$/.exec(value)
    if (edge && color(edge[3]) && (prop !== 'border' || edge[2] !== 'solid' || edge[1].includes('.')))
      return [prop + '-' + Math.round(+edge[1]), prop + '-' + edge[2], prop + '-' + color(edge[3])]
  }
  if (prop === 'transition') {
    const move = /^(opacity|background|box-shadow|scale|transform) (\.[\d]+)s$/.exec(value)
    if (move)
      return [
        'transition-' +
          ({ background: 'colors', 'box-shadow': 'shadow', scale: 'transform' }[move[1]] ?? move[1]),
        'duration-' + Math.round(+move[2] * 1000),
      ]
  }
  if (/^grid-(column|row)$/.test(prop)) {
    const span = /^(\d+) \/ (\d+)$/.exec(value)
    const axis = prop === 'grid-row' ? 'row' : 'col'
    if (span) return [axis + '-start-' + span[1], axis + '-end-' + span[2]]
  }
  if (prop === 'container-type' && value === 'inline-size') return ['@container']
  if (prop === 'color' && value === 'inherit') return []
  if (prop === 'touch-action' && /^pan-[xy]$/.test(value)) return ['touch-' + value]
  if (prop === 'cursor' && value === 'inherit') return ['cursor-pointer']
  if (prop === '-webkit-user-select' && /^(text|none)$/.test(value)) return ['select-' + value]
  if (prop === 'content' && (value === "''" || value === '""') && state.includes('before:')) return []
  if (prop === 'scale' && /^[.\d]+$/.test(value)) return ['scale-' + Math.round(Number(value) * 100)]
  if (prop === 'transform' && /^translateX\(\d+px\)$/.test(value)) {
    const units = spacingToken(parseInt(value.slice(11)))
    if (units !== null) return ['translate-x-' + units]
  }
  if (prop === 'transform-origin' && value === 'bottom right') return ['origin-bottom-right']
  if (prop === 'flex' && value === '1 0 auto') return ['grow', 'shrink-0', 'basis-auto']
  const exact = index.get(prop + ':' + value)
  if (exact && !value.includes('var(--color-')) return [exact]
  if (lengths[prop] && /^(?:0|-?\d+(?:\.\d+)?px)$/.test(value)) {
    const n = parseFloat(value)
    const units = spacingToken(Math.abs(n))
    if (units === null) return null
    return [(n < 0 ? '-' : '') + lengths[prop] + '-' + units]
  }
  if (prop === 'border-radius' && /^\d+px$/.test(value))
    return ['rounded-' + nearest(radii, parseFloat(value))]
  if (prop === 'font-size' && /^[\d.]+px$/.test(value)) return ['text-' + nearest(sizes, parseFloat(value))]
  if (prop === 'font') {
    const parts = /^(\d+) ([\d.]+px)\/([\d.]+) (.+)$/.exec(value)
    if (!parts) return null
    const family = resolve(parts[4]).split(',').at(-1).trim()
    const native = new Map([
      ['sans-serif', 'font-sans'],
      ['serif', 'font-serif'],
      ['monospace', 'font-mono'],
    ]).get(family)
    const pieces = [
      convert('font-weight', parts[1], variables),
      convert('font-size', parts[2], variables),
      convert('line-height', parts[3], variables),
    ]
    if (native && pieces.every(Boolean)) return [native, ...pieces.flat()]
  }
  if (prop === 'font-weight') {
    const weight = [...theme].find(([k, v]) => k.startsWith('--font-weight-') && v === value)
    if (weight) return ['font-' + weight[0].slice('--font-weight-'.length)]
  }
  if (prop === 'z-index' && /^-?\d+$/.test(value)) return [(+value < 0 ? '-' : '') + 'z-' + Math.abs(+value)]
  if (prop === 'opacity' && /^0?\.\d+$/.test(value))
    return [
      'opacity-' +
        [...opacitySteps].reduce((a, b) => (Math.abs(b - value * 100) <= Math.abs(a - value * 100) ? b : a)),
    ]
  if (prop === 'grid-template-columns') {
    const tracks = postcss.list.space(value)
    if (tracks.length && tracks.every((t) => t === '1fr' || /^minmax\(0,\s*1fr\)$/.test(t)))
      return ['grid-cols-' + tracks.length]
  }
  if (prop === 'user-select' && ['none', 'text', 'all', 'auto'].includes(value)) return ['select-' + value]
  if (prop === 'font-variant-numeric' && value === 'tabular-nums') return ['tabular-nums']
  if (prop === 'text-decoration' && ['underline', 'overline', 'line-through'].includes(value)) return [value]
  if (prop === 'line-height' && value === '1') return ['leading-none']
  if (prop === 'translate' && /^-?50%$/.test(value))
    return [(value.startsWith('-') ? '-' : '') + 'translate-x-1/2']
  if (prop === 'inset' && value === '0') return ['inset-0']
  if (prop === 'border-radius' && value === '50%') return ['rounded-full']
  if (lengths[prop] && value === '50%') return [lengths[prop] + '-1/2']
  if (prop === 'grid-column' && /^-?\d+$/.test(value))
    return [(+value < 0 ? '-' : '') + 'col-start-' + Math.abs(+value)]
  if (prop === 'box-shadow') {
    const shadow = /^var\(--(shadow-[\w-]+)\)$/.exec(value)?.[1]
    if (shadow && theme.has('--' + shadow)) return [shadow]
    const ring = /^inset 0 0 0 (\d+)px (.+)$/.exec(value)
    if (ring && color(ring[2]))
      return ['inset-ring' + (ring[1] === '1' ? '' : '-' + ring[1]), 'inset-ring-' + color(ring[2])]
    if (value === 'none') return ['shadow-none']
  }
  if (/^border(-top|-right|-bottom|-left)?$/.test(prop)) {
    const edge = prop === 'border' ? 'border' : 'border-' + prop[7]
    if (value === '0') return [edge + '-0']
    const border = /^(\d+)px solid (.+)$/.exec(value)
    if (border && color(border[2]))
      return [
        ...(edge === 'border' ? [] : ['border-0']),
        edge + (border[1] === '1' ? '' : '-' + border[1]),
        'border-solid',
        'border-' + color(border[2]),
      ]
  }
  const colors = {
    'caret-color': 'caret',
    stroke: 'stroke',
    fill: 'fill',
    color: 'text',
    background: 'bg',
    'background-color': 'bg',
    'border-color': 'border',
  }
  if (colors[prop] && color(value)) return [colors[prop] + '-' + color(value)]
  if (prop === 'background' && value === 'none') return ['bg-background/0']
  return null
}

export function compact(utilities) {
  const set = new Set(utilities)
  for (const [x, y, combined] of [
    ['pt', 'pb', 'py'],
    ['pl', 'pr', 'px'],
    ['mt', 'mb', 'my'],
    ['ml', 'mr', 'mx'],
    ['px', 'py', 'p'],
    ['mx', 'my', 'm'],
    ['gap-x', 'gap-y', 'gap'],
    ['w', 'h', 'size'],
  ]) {
    for (const a of [...set]) {
      if (!a.startsWith(x + '-')) continue
      const suffix = a.slice(x.length)
      if (set.delete(y + suffix)) {
        set.delete(a)
        set.add(combined + suffix)
      }
    }
  }
  if (['overflow-hidden', 'text-ellipsis', 'whitespace-nowrap'].every((c) => set.has(c))) {
    for (const c of ['overflow-hidden', 'text-ellipsis', 'whitespace-nowrap']) set.delete(c)
    set.add('truncate')
  }
  return [...set]
}

// Approximate auto-fill using the default breakpoints only when the available
// width is known from a centered, capped content area. Always allow one column.
function centeredPadding(padding) {
  return /^max\((\d+)px,\s*calc\(\(100vw - (\d+)px\) \/ 2\)\)$/.exec(padding)
}

export function centeredLayout(left, right) {
  const match = left === right && centeredPadding(left)
  if (!match) return null
  const inset = +match[1],
    width = +match[2] + 2 * inset
  const gutter = spacingToken(inset)
  const name = nearest(containers, width)
  const cap = containers.find(([key]) => key === name)[1]
  if (gutter === null || !closeEnough(width, cap)) return null
  return ['mx-auto', 'w-full', 'max-w-' + name, 'px-' + gutter]
}

export function responsiveColumns(template, gap, padding) {
  const repeat = /^repeat\(auto-fill,\s*minmax\((\d+)px,\s*1fr\)\)$/.exec(template)
  const centered = centeredPadding(padding)
  if (!repeat || !centered || !/^\d+px$/.test(gap)) return null
  const min = +repeat[1],
    gutter = parseFloat(gap),
    inset = +centered[1],
    cap = +centered[2]
  const result = ['grid-cols-1'],
    used = new Set()
  if (!min) return null
  for (let n = 2; n * min + (n - 1) * gutter <= cap; n++) {
    const width = n * min + (n - 1) * gutter + 2 * inset
    const bp = nearest(breakpoints, width)
    if (used.has(bp)) return null
    used.add(bp)
    result.push(bp + ':grid-cols-' + n)
  }
  return result
}

// Inspect actual utility declarations, including variants and opacity modifiers.
export function utilityCss(classes) {
  return system.candidatesToCss(classes).join('\n')
}
