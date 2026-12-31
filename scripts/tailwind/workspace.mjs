// Whole-program pass for shared components, DOM hooks and conditional states.
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { parse } from '@babel/parser'
import { is } from 'css-select'
import { Element } from 'domhandler'
import parser from 'postcss-selector-parser'
import postcss from 'postcss'
import { workspaceClasses } from './validate-workspace.mjs'
import { format } from 'prettier'
import { sourceTree, stylesheet } from './analyze.mjs'
import { breakpointFor, compact, convert, expand, nativeUtilities, ordered, variant } from './utilities.mjs'

const words = (s) => s.trim().split(/\s+/).filter(Boolean)
const read = (f) => readFileSync(f, 'utf8')
function walk(node, fn) {
  if (!node?.type) return
  fn(node)
  for (const value of Object.values(node))
    if (Array.isArray(value)) value.forEach((n) => walk(n, fn))
    else if (typeof value === 'object') walk(value, fn)
}
function fixed(n) {
  if (n?.type === 'StringLiteral') return words(n.value)
  if (n?.type === 'TemplateLiteral') return words(n.quasis[0].value.raw.replace(/[\w]+-$/, ''))
  if (n?.type === 'ConditionalExpression') {
    const alt = fixed(n.alternate)
    return fixed(n.consequent).filter((s) => alt.includes(s))
  }
  return []
}
const parseCode = (s) => parse(s, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
export function rewriteHooks(s, hooks) {
  const edits = []
  walk(parseCode(s), (n) => {
    if (
      n.type === 'CallExpression' &&
      n.callee.object?.property?.name === 'classList' &&
      n.callee.property.name === 'contains'
    ) {
      const token = n.arguments[0].value
      hooks.add(token)
      edits.push([n.callee.object.property.start, n.end, `matches('[data-ui~="${token}"]')`])
    }
    if (n.type === 'CallExpression' && n.callee.property?.name === 'toHaveClass') {
      const re = n.arguments[0]
      if (re.type !== 'RegExpLiteral') throw Error('Unknown class assertion')
      const token = re.pattern.replaceAll('\\b', '')
      if (!/^[\w-]+$/.test(token)) throw Error('Unknown class assertion')
      hooks.add(token)
      edits.push([n.callee.property.start, n.end, `toHaveAttribute('data-ui', /\\b${token}\\b/)`])
    }
    if (!['StringLiteral', 'TemplateElement'].includes(n.type)) return
    const text = s.slice(n.start, n.end)
    const selector = (value) =>
      value.replace(/(?<![\w-])(?:\.[a-z][\w-]*)+/g, (cluster) =>
        cluster.replace(/\.([a-z][\w-]*)/g, (m, k) => {
          if (!hooks.has(k)) return m
          return '[data-ui~="' + k + '"]'
        }),
      )
    // Embedded browser code can also contain normal property access and asset paths.
    // Only rewrite selector arguments inside it, never the entire program.
    const next = text.includes('querySelector(')
      ? text.replace(/querySelector\('([^']+)'\)/g, (_, arg) => "querySelector('" + selector(arg) + "')")
      : /^['"`]?(?:[.#[\]]|\w*[, >]|"\])/.test(text) && !text.includes('/')
        ? selector(text)
        : text
    if (text !== next) edits.push([n.start, n.end, next])
  })
  return edit(s, edits)
}
function edit(s, edits) {
  for (const [a, b, v] of edits.sort((a, b) => b[0] - a[0])) s = s.slice(0, a) + v + s.slice(b)
  return s
}
function plan(rule, els) {
  let { match, states, unsupported } = rule
  const text = rule.text
  const peer = /^(.+) input:(checked|focus-visible) \+ (\w+)$/.exec(text)
  if (peer) {
    match = peer[1] + ' ' + peer[3]
    states = ['peer-' + peer[2]]
    unsupported = false
    for (const e of els) if (is(e, peer[1] + ' input')) e.mark.add('peer')
  }
  if (
    unsupported &&
    /:(has\(input:focus\)|has\(:(checked|disabled|focus-visible)\)|first-child|:backdrop|:selection)$/.test(
      text,
    )
  ) {
    const pos = text.indexOf(':')
    match = text.slice(0, pos)
    states = [
      text
        .slice(pos)
        .replace(':has(input:focus)', 'focus-within')
        .replace(':first-child', 'first')
        .replace(/^::/, '')
        .replace(/^:has\(:(.*)\)$/, 'has-$1'),
    ]
    unsupported = false
  }
  if (unsupported && /^[.\w >-]+(:checked)?::before$/.test(text)) {
    match = text.split(':')[0]
    states = text.includes(':checked') ? ['checked', 'before'] : ['before']
    unsupported = false
  }
  if (unsupported && /^\.[\w-]+:hover:not\(:disabled, \[aria-pressed=true\]\)$/.test(text)) {
    match = text.split(':')[0]
    states = ['hover', 'enabled', 'not-aria-pressed']
    unsupported = false
  }
  if (unsupported) return
  match = match.replace(/\[aria-(pressed|expanded)=true\]|\[open\]/g, (m) => {
    states = [...states, m === '[open]' ? 'open' : 'aria-' + m.slice(6, -6)]
    return ''
  })
  const prefix = variant({ ...rule, states })
  if (prefix === null || !match || match.includes('[')) return
  const targets = els.filter((el) => is(el, match)).map((el) => ({ el, prefix }))
  // A conditional class on the subject can be expressed as a data variant.
  for (const el of els) {
    if (!el.conditions.size) continue
    for (const [name, expr] of el.conditions) {
      if (!match.split(/[ >]/).at(-1).split('.').includes(name)) continue
      const old = el.attribs.class
      el.attribs.class = old + ' ' + name
      if (is(el, match)) {
        targets.push({ el, prefix: 'data-' + name + ':' + prefix })
        el.flags.set(name, expr)
      }
      el.attribs.class = old
    }
  }
  // Descendants of a conditional ancestor use a group state.
  if (!targets.length && !rule.group && !rule.media.length) {
    for (const parent of els)
      for (const [name, expr] of parent.conditions) {
        if (!rule.ancestorClasses.has(name)) continue
        const old = parent.attribs.class
        parent.attribs.class = old + ' ' + name
        for (const el of els)
          if (is(el, match)) {
            targets.push({ el, prefix: 'group-data-' + name + ':' + prefix })
            parent.flags.set(name, expr)
            parent.mark.add('group')
          }
        parent.attribs.class = old
      }
  }
  if (!targets.length) return
  if (rule.group) for (const el of els) if (is(el, rule.group)) el.mark.add('group')
  return { targets, prefix }
}
export async function workspace(dry) {
  const path = 'src/styles.css'
  const originals = new Map([path, ...globSync(['src/**/*.tsx', 'tests/**/*.ts'])].map((f) => [f, read(f)]))
  const sheet = stylesheet(originals.get(path))
  if (!sheet.rules.length) {
    for (const [f, source] of originals) if (f.endsWith('.tsx')) workspaceClasses(source)
    return
  }
  const registered = new Set()
  sheet.root.walkAtRules('source', (n) => registered.add('src/' + JSON.parse(n.params).slice(2)))
  const files = globSync('src/**/*.tsx')
    .filter((f) => !registered.has(f))
    .sort()
  // A component whose only root spreads its rest props forwards the caller's classes.
  const forwarded = new Map()
  for (const f of files)
    walk(parseCode(originals.get(f)), (n) => {
      if (n.type !== 'FunctionDeclaration' || !n.id || n.params[0]?.type !== 'ObjectPattern') return
      const rest = n.params[0].properties.find((p) => p.type === 'RestElement')?.argument.name
      const root = n.body.body.find((b) => b.type === 'ReturnStatement')?.argument?.openingElement
      if (
        rest &&
        /^[a-z]/.test(root?.name.name ?? '') &&
        root.attributes.some((a) => a.type === 'JSXSpreadAttribute' && a.argument.name === rest)
      )
        forwarded.set(n.id.name, root.name.name)
    })
  const inputs = [],
    els = [],
    hooks = new Set(),
    vars = new Map()
  sheet.root.walkDecls((d) => {
    if (d.parent.selector === ':root') vars.set(d.prop, d.value)
  })
  for (const f of [...files, ...globSync('tests/**/*.ts')]) {
    const s = originals.get(f),
      tree = sourceTree(s, forwarded)
    for (const token of tree.references) hooks.add(token)
    if (!files.includes(f)) continue
    const defaults = []
    walk(parseCode(s), (n) => {
      if (n.type === 'AssignmentPattern' && n.left.name === 'className' && n.right.type === 'StringLiteral') {
        const e = new Element('component', { class: n.right.value })
        e.defaultNode = n.right
        defaults.push(e)
      }
    })
    const nodes = [...tree.elements, ...defaults]
    for (const el of nodes) {
      if (el.cls) el.attribs.class = fixed(el.cls.value.expression ?? el.cls.value).join(' ')
      el.conditions = new Map()
      el.flags = new Map()
      const expression = el.cls?.value?.expression
      const conditions = expression?.expressions ?? [expression]
      for (const n of conditions) {
        if (n?.type !== 'ConditionalExpression' || n.alternate.type === 'ConditionalExpression') continue
        const test = s.slice(n.test.start, n.test.end)
        for (const [part, check] of [
          [n.consequent, test],
          [n.alternate, '!(' + test + ')'],
        ]) {
          for (const name of fixed(part))
            if (!words(el.attribs.class).includes(name)) el.conditions.set(name, check)
        }
      }
      el.mark = new Set()
      el.props = new Map()
      el.classes = words(el.attribs.class ?? '')
    }
    inputs.push({ f, s, nodes, defaults })
    els.push(...nodes)
  }
  for (const f of globSync('tests/**/*.ts')) {
    for (const m of originals.get(f).matchAll(/(?:querySelector|locator)\(['"`]([^'"`]+)/g))
      for (const c of m[1].matchAll(/\.([\w-]+)/g)) hooks.add(c[1])
  }
  // Keep template families such as a literal prefix followed by an expression.
  const code = [...originals]
    .filter(([f]) => f.endsWith('.tsx'))
    .map(([, s]) => s)
    .join('\n')
  const vocabulary = new Set(code.match(/[a-zA-Z][\w-]*/g))
  const prefixes = [...code.matchAll(/([\w-]+-)\$\{/g)].map((m) => m[1])
  const possible = (name) => vocabulary.has(name) || prefixes.some((prefix) => name.startsWith(prefix))
  const legacy = new Set(sheet.rules.flatMap((r) => [...r.classes]))
  const existing = nativeUtilities(els.flatMap((e) => e.classes).filter((name) => !legacy.has(name)))
  for (const el of els) for (const name of el.classes) if (existing.has(name)) el.mark.add(name)
  const rest = new Map()
  for (const r of sheet.rules) {
    const rule = r.rule
    if (!rest.has(rule)) rest.set(rule, [])
    if (!r.text.includes(':') && [...r.classes].some((c) => !possible(c))) continue
    const dest = plan(r, els)
    // Screen-reader-only content has a stock composite utility, independent of its source class.
    const declarations = new Map(rule.nodes.map((d) => [d.prop, d.value]))
    if (
      dest &&
      declarations.get('clip-path') === 'inset(50%)' &&
      declarations.get('position') === 'absolute' &&
      declarations.get('width') === '1px' &&
      declarations.get('height') === '1px' &&
      declarations.get('overflow') === 'hidden' &&
      declarations.get('white-space') === 'nowrap' &&
      declarations.size === 6
    ) {
      for (const { el, prefix } of dest.targets) el.mark.add(prefix + 'sr-only')
      continue
    }
    const kept = []
    for (const d of rule.nodes) {
      if (d.type !== 'decl' || !dest) {
        kept.push(d)
        continue
      }
      const values = expand(d.prop, d.value).map(([p, v]) => [p, convert(p, v, vars, dest.prefix)])
      if (values.some(([, v]) => !v)) {
        kept.push(d)
        continue
      }
      for (const [p, v] of values) {
        for (const { el: e, prefix } of dest.targets) {
          if (!e.props.has(prefix)) e.props.set(prefix, new Map())
          let utilities = v
          if (p === 'box-shadow' && v.includes('shadow-none')) {
            const base = e.props.get('')?.get(p) ?? []
            if (prefix && base.some((c) => c.startsWith('inset-ring'))) utilities = ['inset-ring-0']
            else if (!prefix) utilities = []
          }
          e.props.get(prefix).set(
            p,
            utilities.map((c) => c + (d.important ? '!' : '')),
          )
        }
      }
    }
    if (kept.length) {
      const selector = parser((sel) =>
        sel.walkClasses((n) => {
          hooks.add(n.value)
          n.replaceWith(
            parser.attribute({ attribute: 'data-ui', operator: '~=', value: '"' + n.value + '"' }),
          )
        }),
      ).processSync(r.text)
      rest.get(rule).push({ selector, kept })
    }
  }
  for (const [rule, groups] of rest) {
    const merged = new Map()
    for (const { selector, kept } of groups) {
      const k = kept.join(';')
      if (!merged.has(k)) merged.set(k, { kept, selectors: [] })
      merged.get(k).selectors.push(selector)
    }
    for (const { selectors, kept } of merged.values())
      rule.before(rule.clone({ selector: selectors.join(', '), nodes: kept.map((n) => n.clone()) }))
    rule.remove()
  }
  const results = {}
  for (const f of globSync('tests/**/*.ts')) {
    const s = originals.get(f),
      out = rewriteHooks(s, hooks)
    if (s !== out) results[f] = out
  }
  for (const { f, s, nodes, defaults } of inputs) {
    const edits = []
    for (const e of nodes) {
      const classes = [...e.mark]
      for (const [prefix, props] of e.props)
        for (const c of compact([...props.values()].flat())) classes.push(prefix + c)
      const output = ordered(classes).join(' ')
      if (e.defaultNode) {
        const n = e.defaultNode
        edits.push([
          n.start,
          n.end,
          JSON.stringify(output) + ", 'data-ui': part = " + JSON.stringify(n.value),
        ])
        continue
      }
      const attr = e.cls
      if (!attr && !output) continue
      const value = attr?.value
      let props = [...e.flags].map(([name, expr]) => 'data-' + name + '={' + expr + ' ? "" : undefined}')
      const expr = value?.expression
      if (expr) {
        const raw = s.slice(value.start, value.end)
        if (expr.name === 'className' || expr.expressions?.some((n) => n.name === 'className')) {
          if (!defaults.length) continue
          props.push('data-ui=' + raw.replace(/\bclassName\b/g, 'part'))
          props.push(output ? 'className={`' + output + ' ${className}`}' : 'className={className}')
        } else if (
          e.conditions.size &&
          [...e.conditions.keys()].every((k) => !hooks.has(k)) &&
          !expr.expressions?.some((n) => n.type !== 'ConditionalExpression')
        ) {
          const labels = e.classes.filter((c) => hooks.has(c))
          if (labels.length) props.push('data-ui="' + labels.join(' ') + '"')
        } else props.push('data-ui=' + raw)
      } else {
        const labels = e.classes.filter((c) => hooks.has(c))
        if (labels.length) props.push('data-ui="' + labels.join(' ') + '"')
      }
      if (output && !props.some((p) => p.startsWith('className='))) props.push('className="' + output + '"')
      props = props.filter(
        (p) =>
          !p.startsWith('data-') ||
          p.startsWith('data-ui=') ||
          output.includes(p.split('=')[0] + ':') ||
          e.mark.has('group'),
      )
      const pos = attr?.start ?? e.tag.name.end
      edits.push([pos, attr?.end ?? pos, (attr ? '' : ' ') + props.join(' ')])
    }
    let out = rewriteHooks(edit(s, edits), hooks)
    if (defaults.length) out = out.replaceAll('className?: string', "className?: string; 'data-ui'?: string")
    workspaceClasses(out)
    if (out !== s)
      results[f] = await format(out, { parser: 'babel-ts', printWidth: 110, singleQuote: true, semi: false })
  }
  sheet.root.walkAtRules('media', (m) => {
    if (!m.nodes.length) m.remove()
  })
  sheet.root.walkAtRules('source', (n) => n.remove())
  sheet.root.walkAtRules('import', (n) => {
    if (n.params.includes('utilities.css')) n.after({ name: 'source', params: '"./**/*.tsx"' })
  })
  sheet.root.walkAtRules('layer', (layer) => {
    if (layer.params !== 'legacy') return
    const overrides = postcss.atRule({ name: 'layer', params: 'states' })
    for (const n of [...layer.nodes]) {
      if (
        n.name === 'media' ||
        n.name === 'container' ||
        (n.selector?.includes('[data-ui') && (/:|[ >]/.test(n.selector) || n.selector.includes('][')))
      )
        overrides.append(n)
    }
    layer.after(overrides)
  })
  sheet.root.walkAtRules('layer', (layer) => {
    if (!layer.nodes) return
    layer.raws.afterName = ' '
    layer.raws.between = ' '
    for (const n of [...layer.nodes]) {
      if (n.type === 'comment' && (!n.next() || n.next().type === 'comment')) n.remove()
    }
  })
  results[path] = sheet.root
    .toString()
    .replace('theme, legacy, utilities', 'theme, base, utilities, states')
    .replace('@layer legacy', '@layer base')
    .replace(
      'Keep legacy controls independent of Preflight until all views are migrated.',
      'Keep native control defaults independent of Preflight.',
    )
    .replace(/max-width: (\d+)px/g, (_, w) => 'width < ' + breakpointFor(+w)[1] / 16 + 'rem')
    .replace(/\n{3,}/g, '\n\n')
  console.log(
    Object.keys(results).length,
    'files,',
    stylesheet(results[path]).inventory.length,
    'remaining CSS declarations',
  )
  for (const [f, source] of originals) if (read(f) !== source) throw Error('Edited during migration: ' + f)
  if (!dry) for (const [f, t] of Object.entries(results)) writeFileSync(f, t)
}
