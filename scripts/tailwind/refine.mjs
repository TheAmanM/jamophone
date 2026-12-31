// Resolve remaining scoped selectors against the generated component trees.
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { parse } from '@babel/parser'
import { format } from 'prettier'
import postcss from 'postcss'
import { sourceTree } from './analyze.mjs'
import { compact, convert, expand, ordered, variant } from './utilities.mjs'
import { workspaceClasses } from './validate-workspace.mjs'

const words = (s) => s.split(/\s+/).filter(Boolean)
const attr = (e, k) => e.tag.attributes.find((a) => a.name?.name === k)
const value = (s, n) => s.slice(n.start, n.end)
function conditions(s, node, map, guard = '') {
  if (!node) return
  if (node.type === 'StringLiteral') for (const word of words(node.value)) map.set(word, guard)
  if (node.type === 'ConditionalExpression') {
    const test = '(' + value(s, node.test) + ')'
    conditions(s, node.consequent, map, guard ? guard + ' && ' + test : test)
    conditions(s, node.alternate, map, guard ? guard + ' && !' + test : '!' + test)
  }
  if (node.type === 'TemplateLiteral') {
    for (const q of node.quasis) for (const word of words(q.value.raw)) map.set(word, guard)
    for (const expr of node.expressions) conditions(s, expr, map, guard)
  }
}

function tree(s, components) {
  const ast = parse(s, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
  const forwarded = new Map(components.tags)
  for (const n of ast.program.body)
    if (n.source?.value === 'lucide-react')
      for (const spec of n.specifiers) forwarded.set(spec.local.name, 'svg')
  const { elements } = sourceTree(s, forwarded)
  for (const e of elements) {
    e.parts = new Map()
    e.families = []
    e.scope = elements
    for (const k of components.roots.get(value(s, e.tag.name)) ?? []) e.parts.set(k, '')
    const ui = attr(e, 'data-ui')?.value
    conditions(s, ui?.expression ?? ui, e.parts)
    if (ui?.expression?.type === 'TemplateLiteral')
      ui.expression.expressions.forEach((expr, i) => {
        const prefix = /([\w-]+-)$/.exec(ui.expression.quasis[i].value.raw)?.[1]
        if (prefix && expr.type === 'Identifier') e.families.push([prefix, expr.name])
      })
    e.add = new Set()
    e.flags = new Map()
  }
  return elements
}

// Match only the selector forms whose state can be represented by stock variants.
function match(chain, subject) {
  const prefix = [],
    markers = []
  let e = subject
  for (let i = chain.length - 1; i >= 0; i--) {
    const part = chain[i]
    const direct = i === chain.length - 1 || chain[i + 1] === '>'
    if (part === '>') continue
    if (i === 0 && /^\[data-[\w-]+\]$/.test(part)) {
      // A component boundary may separate a state provider from its consumers.
      const flag = part.slice(1, -1)
      const providers = subject.scope.filter((x) => attr(x, flag))
      if (providers.length !== 1) return
      markers.push([providers[0]])
      prefix.push('group-' + flag + ':')
      continue
    }
    const states = []
    const labels = []
    const flags = []
    const tag = part
      .replace(/\[data-ui~="([\w-]+)"\]/g, (_, k) => {
        labels.push(k)
        return ''
      })
      .replace(/\[data-([\w-]+)\]/g, (_, k) => {
        flags.push(k)
        return ''
      })
      .replace(/:(hover|active|focus-visible|first-child|last-child|nth-child\(\d+\))/g, (_, p) => {
        states.push(p.replace(/nth-child\((\d+)\)/, 'nth-$1').replace('-child', ''))
        return ''
      })
    if (!/^[a-z\d]*$/.test(tag)) return
    const hasPart = (e, k) => {
      if (e.parts.has(k)) return true
      for (const [prefix, id] of e.families)
        if (k.startsWith(prefix)) {
          e.parts.set(k, id + ' === ' + JSON.stringify(k.slice(prefix.length)))
          return true
        }
      return false
    }
    while (
      e &&
      ((tag && tag !== e.name) ||
        !labels.every((k) => hasPart(e, k)) ||
        !flags.every((k) => attr(e, 'data-' + k)))
    ) {
      if (direct) return
      e = e.parent
    }
    if (!e) return
    for (const name of labels)
      if (e.parts.get(name)) {
        flags.push(name)
        if (!attr(e, 'data-' + name)) markers.push([e, name, e.parts.get(name)])
      }
    states.push(...flags.map((k) => 'data-' + k))
    if (states.length && e !== subject) markers.push([e])
    prefix.push(...states.map((k) => (e === subject ? '' : 'group-') + k + ':'))
    e = e.parent
  }
  return { subject, markers, prefix: prefix.join('') }
}
function utilities(d, variables) {
  const { prop, value: v } = d
  if (prop === 'filter' && v === 'none') return ['filter-none']
  if (prop === 'transform') {
    const list = []
    for (const part of postcss.list.space(v)) {
      const m = /^(scale|rotate|translateY)\(([-.\d]+)(px|deg)?\)$/.exec(part)
      if (!m) return
      if (m[1] === 'scale') list.push('scale-' + Math.round(100 * m[2]))
      if (m[1] === 'rotate') list.push((+m[2] < 0 ? '-' : '') + 'rotate-' + Math.abs(m[2]))
      if (m[1] === 'translateY') {
        const tokens = convert('top', m[2] + 'px', new Map())
        if (!tokens) return
        list.push(tokens[0].replace('top-', 'translate-y-'))
      }
    }
    return list
  }
  if (prop === 'border-radius' && /^0 0 (\d+px) \1$/.test(v))
    return convert(prop, v.split(' ')[2], new Map()).map((t) => t.replace('rounded-', 'rounded-b-'))
  if (prop === 'grid-column' && /^\d+$/.test(v)) return ['col-start-' + v, 'col-end-auto']
  if (prop === 'border' && v === 'solid transparent') return ['border-solid', 'border-background/0']
  if (prop === 'border-width' && /^(0|1px)( (0|1px)){3}$/.test(v))
    return v.split(' ').map((w, i) => 'border-' + 'trbl'[i] + (w === '0' ? '-0' : ''))
  if (prop === 'border' && v.startsWith('solid var(--color-'))
    return convert('border-color', v.slice(6), new Map())?.concat('border-solid')
  if (prop === 'grid-row' && /^\d+$/.test(v)) return ['row-start-' + v, 'row-end-auto']
  if (prop === 'transition' && v === 'none') return ['transition-none']
  if (prop === 'translate' && /^0 \d+px$/.test(v))
    return convert('top', v.slice(2), new Map())?.map((t) => t.replace('top-', 'translate-y-'))
  const pieces = expand(prop, v).map(([k, x]) => convert(k, x, variables))
  if (pieces.every(Boolean)) return compact(pieces.flat())
}
// Tailwind's in-* variant lets the rendered DOM resolve a parent across JSX files.
function scoped(chain, elements) {
  if (chain.length < 2 || chain.includes('>')) return []
  const markers = [],
    variants = []
  for (const part of chain.slice(0, -1)) {
    const key = /^\[data-ui~="([\w-]+)"\]$/.exec(part)?.[1]
    if (!key) return []
    const parents = elements.filter((e) => e.parts.has(key))
    if (!parents.length || parents.some((e) => e.name === 'component' || e.cls?.value.expression)) return []
    for (const parent of parents) {
      if (!attr(parent, 'data-' + key)) markers.push([parent, key, parent.parts.get(key) || 'true'])
    }
    variants.push('in-data-' + key + ':')
  }
  const subject = chain.at(-1)
  if (
    !subject.startsWith('[data-ui') &&
    (chain.length > 2 || elements.filter((e) => e.name === subject).length !== 1)
  )
    return []
  if (!/^(?:[a-z]+|\[data-ui~="[\w-]+"\])$/.test(subject)) return []
  const targets = elements.map((el) => match([subject], el)).filter(Boolean)
  if (targets.some((t) => t.prefix)) return []
  return targets.map((t) => ({ ...t, markers, prefix: variants.join('') }))
}
function alternatives(selector) {
  const options = /:is\(([^()]+)\)/.exec(selector)
  if (!options) return [selector]
  return postcss.list.comma(options[1]).map((choice) => selector.replace(options[0], choice))
}
function apply(rule, elements, variables) {
  const parent = rule.parent
  let responsive = ''
  if (parent.name === 'media') {
    const w = /^\(width < (\d+)rem\)$/.exec(parent.params)
    if (!w) return
    responsive = variant({ media: [['media', '(max-width: ' + Number(w[1]) * 16 + 'px)']], states: [] })
  } else if (parent.name !== 'layer') return
  if (!rule.selector.includes('[data-ui') && !/^(select|legend|kbd)$/.test(rule.selector)) return
  if (rule.selector.includes('::')) return
  const matched = []
  for (const selector of rule.selectors.flatMap(alternatives)) {
    const chain = words(selector)
    // Discard impossible descendant selectors for non-nestable HTML elements.
    const tag = /^(label|button|a|form)(?::[\w-]+)?$/.exec(chain[1])?.[1]
    if (chain.length === 2 && tag && rule.selectors.length === 1) {
      const anchors = elements.filter((el) => match([chain[0]], el))
      if (anchors.length && anchors.every((e) => e.name === tag)) {
        rule.remove()
        return
      }
    }
    let targets = elements.map((e) => match(chain, e)).filter(Boolean)
    if (chain.length === 3 && chain[1] === '+' && chain[0] === chain[2] && chain[0].startsWith('[data-ui')) {
      targets = elements.map((e) => match([chain[0]], e)).filter(Boolean)
      if (
        !targets.length ||
        targets.some(
          (t) => !t.subject.parent || !t.subject.parent.children.every((s) => match([chain[0]], s)),
        )
      )
        return
      for (const t of targets) t.prefix += 'not-first:'
    }
    if (!targets.length) targets = scoped(chain, elements)
    if (
      !targets.length ||
      targets.some(
        (t) => t.subject.cls?.value.type === 'JSXExpressionContainer' || t.subject.name === 'component',
      )
    )
      return
    matched.push(...targets)
  }
  if (rule.selector.includes(':is(') && rule.nodes.some((d) => !utilities(d, variables))) return
  for (const d of [...rule.nodes]) {
    if (d.type !== 'decl') continue
    // A scoped state layer overrides any utility. Keep overlapping dynamic paint together.
    if (
      d.prop === 'background' &&
      rule.selector.includes(':hover') &&
      rule.prev()?.selector?.includes(':hover') &&
      rule.prev().toString().includes('var(--c)')
    )
      continue
    const tokens = utilities(d, variables)
    if (!tokens?.length) continue
    if (matched.some((m) => m.prefix.startsWith('in-')) && d.prop === 'box-shadow') continue
    for (const { subject, markers, prefix } of matched) {
      for (const [e, name, expr] of markers)
        if (name) e.flags.set(name, expr)
        else e.add.add('group')
      if (!subject.classes.includes('sr-only'))
        for (const t of tokens) subject.add.add(responsive + prefix + t + (d.important ? '!' : ''))
    }
    d.remove()
  }
  if (!rule.nodes.length) {
    const comment = rule.prev()
    if (comment?.type === 'comment' && !comment.text.startsWith('---') && !rule.raws.before?.includes('\n\n'))
      comment.remove()
    rule.remove()
  }
}
export async function refine(dry) {
  const path = 'src/styles.css'
  const files = globSync(['src/**/*.tsx', 'tests/**/*.ts']).sort()
  const inputs = new Map([path, ...files].map((f) => [f, readFileSync(f, 'utf8')]))
  const root = postcss.parse(inputs.get(path))
  const components = { tags: new Map(), roots: new Map() }
  for (const f of files.filter((f) => f.endsWith('.tsx'))) {
    const ast = parse(inputs.get(f), { sourceType: 'module', plugins: ['typescript', 'jsx'] })
    for (const n of ast.program.body) {
      const fn = n.declaration ?? n
      if (fn.type !== 'FunctionDeclaration' || !fn.id) continue
      const result = fn.body.body.find((b) => b.type === 'ReturnStatement')?.argument
      const root = result?.openingElement
      const host =
        result?.type === 'JSXFragment'
          ? result.children.find((n) =>
              n.openingElement?.attributes.some(
                (a) => a.name?.name === 'className' && a.value?.expression?.name === 'className',
              ),
            )?.openingElement
          : root
      if (
        host?.attributes.some(
          (a) => a.name?.name === 'className' && a.value?.expression?.name === 'className',
        )
      )
        components.tags.set(fn.id.name, host.name.name)
      const ui = root?.attributes.find((a) => a.name?.name === 'data-ui')?.value?.expression
      const parameter = fn.params[0]?.properties?.find((p) => p.key?.value === 'data-ui')?.value
      const binding = parameter?.left ?? parameter
      if (binding && ui?.type === 'TemplateLiteral' && ui.expressions.some((n) => n.name === binding.name)) {
        components.roots.set(fn.id.name, words(ui.quasis[0].value.raw))
        components.tags.set(fn.id.name, root.name.name)
      }
      if (!root || !/^[a-z]/.test(root.name.name ?? '')) continue
      if (
        root.attributes.some(
          (a) => a.type === 'JSXSpreadAttribute' || a.value?.expression?.name === 'className',
        )
      )
        components.tags.set(fn.id.name, root.name.name)
    }
  }
  const trees = new Map(
    files.filter((f) => f.endsWith('.tsx')).map((f) => [f, tree(inputs.get(f), components)]),
  )
  const elements = [...trees.values()].flat()
  const variables = new Map()
  root.walkDecls((d) => {
    if (d.parent.selector === ':root') variables.set(d.prop, d.value)
  })
  root.walkRules((r) => apply(r, elements, variables))
  root.walkComments((c) => {
    if (
      c.next()?.type === 'comment' ||
      (c.parent.name === 'layer' && !c.text.startsWith('---') && c.next()?.raws.before?.includes('\n\n'))
    )
      c.remove()
  })
  root.walkAtRules('media', (r) => {
    if (!r.nodes.length) r.remove()
  })
  const outputs = new Map()
  // Prefer an existing boolean marker when it identifies every occurrence
  // and the token isn't a DOM or test hook.
  const references = files.map((f) => inputs.get(f)).join('\n')
  const markerKeys = new Set(elements.flatMap((e) => [...e.flags.keys()]))
  const css = root
    .toString()
    .replace(/\[data-ui~="([\w-]+)"\]/g, (selector, k) => {
      if (!markerKeys.has(k) || references.includes(selector)) return selector
      const providers = elements.filter((e) => e.parts.has(k))
      if (!providers.every((e) => attr(e, 'data-' + k) || e.flags.has(k))) return selector
      return '[data-' + k + ']'
    })
    .replace(/\n{3,}/g, '\n\n')
  const used = new Set(
    [...[css, ...files.map((f) => inputs.get(f))].join('\n').matchAll(/\[data-ui~="([\w-]+)"\]/g)].map(
      (m) => m[1],
    ),
  )
  for (const [, name] of references.matchAll(/toHaveAttribute\(['"]data-ui['"],\s*\/\\b([\w-]+)\\b\//g))
    used.add(name)
  for (const [f, nodes] of trees) {
    const s = inputs.get(f),
      edits = []
    for (const e of nodes) {
      const ui = attr(e, 'data-ui')
      if (ui?.value.type === 'StringLiteral') {
        const labels = words(ui.value.value).filter((k) => used.has(k))
        if (labels.length !== words(ui.value.value).length)
          edits.push([ui.start, ui.end, labels.length ? 'data-ui="' + labels.join(' ') + '"' : ''])
      }
      if (
        ui?.value.expression?.type === 'TemplateLiteral' &&
        ui.value.expression.expressions.every((n) => n.type === 'ConditionalExpression') &&
        e.families.every(([pre]) => ![...used].some((x) => x.startsWith(pre)))
      ) {
        const kept = [...e.parts].filter(([k]) => used.has(k))
        if (kept.every(([, expr]) => !expr) && kept.length !== e.parts.size)
          edits.push([
            ui.start,
            ui.end,
            kept.length ? 'data-ui="' + kept.map(([k]) => k).join(' ') + '"' : '',
          ])
      }
      if (
        ui?.value.expression?.type === 'ConditionalExpression' &&
        e.parts.size &&
        [...e.parts.keys()].every((k) => !used.has(k))
      )
        edits.push([ui.start, ui.end, ''])
      if (!e.add.size && !e.flags.size) continue
      const flags = [...e.flags].map(
        ([k, x]) => 'data-' + k + (x === 'true' ? '=""' : '={' + x + ' ? "" : undefined}'),
      )
      if (e.cls?.value.type === 'JSXExpressionContainer') throw Error('Dynamic target in ' + f)
      const groups = new Map()
      for (const token of e.add) {
        const i = token.lastIndexOf(':') + 1,
          prefix = token.slice(0, i)
        if (!groups.has(prefix)) groups.set(prefix, [])
        groups.get(prefix).push(token.slice(i))
      }
      const classes = ordered([
        ...e.classes,
        ...[...groups].flatMap(([prefix, items]) => compact(items).map((c) => prefix + c)),
      ])
      if (classes.length) flags.push('className="' + classes.join(' ') + '"')
      edits.push([
        e.cls?.start ?? e.tag.name.end,
        e.cls?.end ?? e.tag.name.end,
        (e.cls ? '' : ' ') + flags.join(' '),
      ])
    }
    if (!edits.length) continue
    let out = s
    for (const [a, b, v] of edits.sort((a, b) => b[0] - a[0])) out = out.slice(0, a) + v + out.slice(b)
    out = await format(out.replace(/\n[ \t]*\n(?=\s+[\w-]+=)/g, '\n'), {
      parser: 'babel-ts',
      printWidth: 110,
      singleQuote: true,
      semi: false,
    })
    workspaceClasses(out)
    if (out !== s) outputs.set(f, out)
  }
  if (css !== inputs.get(path)) outputs.set(path, css)
  for (const [f, s] of inputs) if (readFileSync(f, 'utf8') !== s) throw Error('Input changed: ' + f)
  for (const [f, s] of outputs) {
    console.log(f)
    if (!dry) writeFileSync(f, s)
  }
}
