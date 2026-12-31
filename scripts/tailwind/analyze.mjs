import { parse } from '@babel/parser'
import { Element } from 'domhandler'
import { is } from 'css-select'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { selectorSpecificity, compare } from '@csstools/selector-specificity'

// A conditional's test is code, never a class token. Keep literal fragments
// from either branch for conservative cross-file reference checks.
function classFragments(node) {
  if (!node) return []
  switch (node.type) {
    case 'StringLiteral':
      return [node.value]
    case 'ConditionalExpression':
      return [...classFragments(node.consequent), ...classFragments(node.alternate)]
    case 'TemplateLiteral':
      return [...node.quasis.map((q) => q.value.raw), ...node.expressions.flatMap(classFragments)]
    case 'BinaryExpression':
    case 'LogicalExpression':
      return [...classFragments(node.left), ...classFragments(node.right)]
    case 'CallExpression':
      return node.arguments.flatMap(classFragments)
    default:
      return []
  }
}

// Preserve source offsets. Opaque React components are boundaries, not DOM tags.
export function sourceTree(source, forwarded = new Map()) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
  const elements = [],
    references = new Set(),
    blockers = [],
    dynamic = new Set()
  function visit(node, parent) {
    if (!node?.type) return
    if (
      node.type === 'CallExpression' &&
      /^(querySelector(All)?|closest|matches|locator|waitForSelector)$/.test(node.callee.property?.name)
    ) {
      const arg = node.arguments[0]
      const parts = arg?.quasis?.map((q) => q.value.raw) ?? [arg?.value]
      for (const part of parts) for (const m of String(part).matchAll(/\.([\w-]+)/g)) references.add(m[1])
    }
    if (node.type === 'CallExpression' && node.callee.object?.property?.name === 'classList') {
      for (const arg of node.arguments) if (arg.type === 'StringLiteral') references.add(arg.value)
    }
    if (node.type === 'JSXElement') {
      const tag = node.openingElement
      const name = source.slice(tag.name.start, tag.name.end)
      const opaque = !/^[a-z][\w-]*$/.test(name)
      const attributes = {}
      let cls
      for (const attr of tag.attributes) {
        if (attr.type === 'JSXSpreadAttribute') {
          blockers.push('spread attributes at line ' + tag.loc.start.line)
          continue
        }
        const key = attr.name.name
        const val = attr.value?.expression ?? attr.value
        if (key === 'class' || (key === 'className' && cls))
          blockers.push('Ambiguous class attribute at line ' + tag.loc.start.line)
        if (key === 'className') {
          cls = attr
          if (val?.type !== 'StringLiteral') {
            blockers.push('dynamic class at line ' + tag.loc.start.line)
            for (const part of classFragments(val))
              for (const token of part.split(/\s+/)) if (token) dynamic.add(token)
          }
        }
        if (!val || val.type === 'StringLiteral')
          attributes[key === 'className' ? 'class' : key] = val?.value ?? ''
        if (attr.value?.expression) visit(attr.value.expression, null)
      }
      const el = new Element(forwarded.get(name) ?? (opaque ? 'component' : name), attributes)
      Object.assign(el, {
        tag,
        cls,
        opaque,
        parent,
        classes: attributes.class?.split(/\s+/).filter(Boolean) ?? [],
      })
      if (parent) parent.children.push(el)
      elements.push(el)
      for (const child of node.children) visit(child, opaque && !forwarded.has(name) ? null : el)
      return
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach((c) => visit(c, parent))
      else if (typeof child === 'object') visit(child, parent)
    }
  }
  visit(ast, null)
  return { elements, references, blockers, dynamic }
}

export function stylesheet(source) {
  const root = postcss.parse(source)
  const rules = [],
    inventory = []
  root.walkDecls((d) =>
    inventory.push({
      line: d.source.start.line,
      selector: d.parent.selector ?? d.parent.name,
      property: d.prop,
      value: d.value,
      important: !!d.important,
    }),
  )
  root.walkRules((rule) => {
    if (rule.parent.name === 'keyframes') return
    const media = []
    for (let p = rule.parent; p; p = p.parent)
      if (p.type === 'atrule' && p.name !== 'layer') media.push([p.name, p.params])
    for (const selector of selectorParser().astSync(rule.selector).nodes) {
      const classes = new Set()
      selector.walkClasses((n) => {
        classes.add(n.value)
      })
      if (!classes.size) continue // Global defaults stay in force during incremental migration.
      const ancestorClasses = new Set(),
        descendantClasses = new Set()
      const boundary = selector.nodes.findLastIndex((n) => n.type === 'combinator')
      selector.nodes.forEach((node, i) => {
        if (node.type === 'class') (i < boundary ? ancestorClasses : descendantClasses).add(node.value)
      })
      const anchors = new Map()
      selector.nodes.forEach((n, i) => {
        if (n.type !== 'class' || i >= boundary) return
        const end = selector.nodes.findIndex((m, j) => j > i && m.type === 'combinator')
        anchors.set(
          n.value,
          selector.nodes
            .slice(0, end)
            .filter((m) => m.type !== 'pseudo')
            .join('')
            .trim(),
        )
      })
      const specificity = selectorSpecificity(selector)
      const text = selector.toString().trim()
      const copy = selector.clone()
      const states = []
      let unsupported = false,
        group = null
      for (const node of [...copy.nodes]) {
        if (node.type === 'combinator' && ![' ', '>'].includes(node.value)) unsupported = true
        if (node.type !== 'pseudo') continue
        const state = node.toString()
        const ancestor = copy.nodes.slice(copy.nodes.indexOf(node) + 1).some((n) => n.type === 'combinator')
        if (
          ancestor &&
          state === ':hover' &&
          !group &&
          copy.nodes.slice(copy.nodes.indexOf(node)).filter((n) => n.type === 'combinator').length === 1
        ) {
          group = copy.nodes.slice(0, copy.nodes.indexOf(node)).join('').trim()
          states.push('group-hover')
          node.remove()
          continue
        }
        if (
          ancestor ||
          !/^:(hover|focus|focus-visible|focus-within|active|disabled|enabled|checked|not\(:disabled\)|:placeholder)$/.test(
            state,
          )
        ) {
          unsupported = true
          continue
        }
        states.push(state === ':not(:disabled)' ? 'enabled' : state.replace(/^:+/, ''))
        node.remove()
      }
      const match = copy.toString().trim()
      rules.push({
        rule,
        text,
        classes,
        anchors,
        ancestorClasses,
        descendantClasses,
        specificity,
        media,
        states,
        unsupported,
        match,
        group,
      })
    }
  })
  rules.sort((a, b) => compare(a.specificity, b.specificity))
  return { root, rules, inventory }
}

export function matches(el, rule) {
  return !rule.unsupported && !el.opaque && is(el, rule.match)
}

export function emittedClasses(stylesheets) {
  const names = new Set()
  for (const css of stylesheets) {
    postcss.parse(css).walkAtRules('layer', (layer) => {
      if (layer.params !== 'utilities') return
      layer.walkRules((rule) => {
        selectorParser()
          .astSync(rule.selector)
          .walkClasses((node) => {
            names.add(node.value)
          })
      })
    })
  }
  return names
}
