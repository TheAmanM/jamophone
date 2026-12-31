import { rewriteColors, validatePaint } from './colors.mjs'
import { is } from 'css-select'
import { format } from 'prettier'
import { matches, sourceTree } from './analyze.mjs'
import { stripes } from './stripes.mjs'
import {
  nativeUtilities,
  centeredLayout,
  compact,
  convert,
  expand,
  ordered,
  responsiveColumns,
  variant,
} from './utilities.mjs'

const hasComponent = (el) => el.children.some((child) => child.opaque || hasComponent(child))
const location = (el) => el.tag.loc.start.line

function cascade(el, rules, issues, report) {
  const states = new Map()
  for (const r of rules) {
    if (!matches(el, r)) continue
    report.matched.add(r)
    const key = variant(r)
    if (key === null) {
      issues.add('Unsupported query for ' + r.text)
      continue
    }
    if (r.group) {
      if (!el.parent || !is(el.parent, r.group)) {
        issues.add('Ambiguous group for ' + r.text)
        continue
      }
      el.parent.utilities.add('group')
    }
    if (!states.has(key)) states.set(key, new Map())
    const props = states.get(key)
    r.rule.walkDecls((d) => {
      if (d.important) issues.add('Important declaration in ' + r.text)
      for (const [prop, value] of expand(d.prop, d.value)) {
        const prior = props.get(prop)
        if (prior) {
          if (JSON.stringify(prior.r.media) !== JSON.stringify(r.media))
            issues.add('Queries collapse to the same variant: ' + key + prop)
          report.decisions.push({
            line: location(el),
            selector: prior.r.text,
            property: prop,
            value: prior.value,
            state: key,
            status: 'overridden',
          })
        }
        props.set(prop, { value, r, d })
      }
    })
  }
  return states
}

function emit(el, variables, report, issues, source, edits) {
  for (const [state, props] of el.states) {
    const val = (p) => props.get(p)?.value
    const list = []
    const centered =
      !state &&
      !val('width') &&
      !val('max-width') &&
      !val('margin-left') &&
      !val('margin-right') &&
      centeredLayout(val('padding-left'), val('padding-right'))
    const pattern =
      !state && !val('position') && val('background') && stripes(el, val('background'), variables, source)
    if (pattern) edits.push(...pattern)
    // A row of intrinsically unbreakable children must be able to reflow
    // when space runs out. Respect explicit wrap, size and alignment choices.
    if (
      !state &&
      val('display') === 'flex' &&
      !val('flex-direction') &&
      !val('height') &&
      !val('overflow') &&
      !val('overflow-x') &&
      ![...el.states.values()].some((s) => s.has('flex-wrap')) &&
      el.children.length > 1 &&
      el.children.every((child) => child.states?.get('')?.get('white-space')?.value === 'nowrap')
    ) {
      const result = ['flex-wrap']
      if (!val('justify-content') && el.parent?.states.get('')?.get('justify-items')?.value === 'center')
        result.push('justify-center')
      list.push(...result)
      report.decisions.push({ line: location(el), property: 'flex-wrap', status: 'layout', result })
    }
    const split =
      !state &&
      val('display') === 'grid' &&
      val('grid-template-columns') === 'auto 1fr' &&
      el.children.length === 2 &&
      el.children.every((c) => !c.opaque)
    if (split) {
      list.push('flex')
      el.children[1].utilities.add('flex-1')
      el.children[1].skipColumn = true
      // Shared controls may keep their full intrinsic width after their
      // ancestor's compact overrides retire. Allow the flexible track to grow.
      const track = el.children[1]
      if (
        track.states.get('')?.get('display')?.value === 'flex' &&
        hasComponent(track) &&
        ![...track.states.values()].some((s) => s.has('flex-wrap'))
      ) {
        track.utilities.add('max-sm:flex-wrap')
        if (val('height')) list.push('max-sm:h-auto', 'max-sm:py-2')
      }
    }
    for (const [p, { value, r, d }] of props) {
      const item = {
        line: location(el),
        cssLine: d.source.start.line,
        selector: r.text,
        property: p,
        value,
        state,
      }
      let result = convert(p, value, variables, state)
      if (centered && p === 'padding-left') result = centered
      if (centered && p === 'padding-right') result = []
      if (pattern && p === 'background') result = ['relative', 'isolate']
      if (pattern && p === 'background-origin') result = []
      if (split && (p === 'display' || p === 'grid-template-columns')) result = []
      if (el.skipColumn && p === 'grid-column') {
        if (!['auto', '-2', '2'].includes(value)) issues.add('Unexpected column placement on line ' + location(el))
        result = []
      }
      if (p === 'grid-template-columns' && !result) {
        const parent = el.parent?.states.get('')
        const padding = parent?.get('padding-left')?.value
        if (padding === parent?.get('padding-right')?.value)
          result = responsiveColumns(value, val('column-gap'), padding)
      }
      // No-op resets on bare elements already covered by the application base.
      if (value === '0' && /^(margin|padding)-/.test(p)) {
        const base = el.states.get('')?.get(p)
        if (
          state
            ? base?.value === '0'
            : el.resets.has(p) || (/^(div|span|em|label|header)$/.test(el.name) && !el.overrides.has(p))
        )
          result = []
      }
      if (p === 'box-shadow' && value === 'none' && !state && el.name === 'button') result = []
      if (!result) {
        issues.add('No conversion for ' + r.text + ' / ' + p + ': ' + value)
        report.decisions.push({ ...item, status: 'unresolved' })
        continue
      }
      const structural =
        (split && (p === 'display' || p === 'grid-template-columns')) || (el.skipColumn && p === 'grid-column')
      const status = structural ? 'layout' : !result.length ? 'redundant' : 'utility'
      report.decisions.push({ ...item, status, result: structural ? ['flex', 'flex-1'] : result })
      list.push(...result)
    }
    for (const utility of compact(list)) el.utilities.add(state + utility)
  }
}

export async function transform(source, sheet, references = new Set(), file = 'src/view.tsx') {
  const { elements, blockers } = sourceTree(source)
  const issues = new Set(blockers)
  const report = {
    matched: new Set(),
    decisions: [],
    boundaryRules: new Set(),
    removed: new Set(),
    issues,
  }
  const variables = new Map()
  sheet.root.walkDecls((d) => {
    if (d.parent.selector === ':root') variables.set(d.prop, d.value.trim())
  })
  const resets = []
  sheet.root.walkRules((rule) => {
    if (rule.selectors.every((s) => /^[a-z0-9]+$/.test(s))) {
      const props = []
      rule.walkDecls((d) => {
        if (d.value === '0') for (const [p] of expand(d.prop, d.value)) props.push(p)
      })
      if (props.length) resets.push([rule.selector, props])
    }
  })
  // Resolve class ownership from the actual CSS and stock Tailwind compiler.
  const legacy = new Set(sheet.rules.flatMap((rule) => [...rule.classes]))
  const native = nativeUtilities(elements.flatMap((el) => el.classes).filter((c) => !legacy.has(c)))
  const words = (el) => el.classes.filter((c) => !native.has(c))
  const local = new Set(elements.flatMap(words))
  for (const el of elements) {
    el.utilities = new Set()
    if (el.classes.some((c) => native.has(c))) {
      el.states = new Map()
      if (words(el).length) issues.add('Mixed legacy and Tailwind classes at line ' + location(el))
      continue
    }
    if (el.opaque) {
      if (el.cls) issues.add('Component class prop at line ' + location(el))
      continue
    }
    for (const c of words(el)) {
      const rules = sheet.rules.filter((r) => r.classes.has(c))
      if (references.has(c) && !sheet.shared?.has(c))
        issues.add('Replace runtime or test selector .' + c + ' before migration')
      if (!rules.length && c.includes(':')) issues.add('Unrecognized utility or variant: ' + c)
      if (!rules.length) report.decisions.push({ line: location(el), selector: '.' + c, status: 'unused' })
      // Descendants produced by an imported component are outside this rewrite.
      if (hasComponent(el)) {
        for (const r of rules) {
          if (!r.ancestorClasses.has(c) || (r.anchors.get(c) && !is(el, r.anchors.get(c)))) continue
          if (
            !elements.some((node) => matches(node, r)) ||
            [...r.descendantClasses].some((name) => sheet.shared?.has(name))
          ) {
            report.boundaryRules.add(r)
          }
        }
      }
      for (const r of rules) {
        if (!r.unsupported || ![...r.classes].every((name) => local.has(name))) continue
        if (!r.text.includes('::')) issues.add('Unsupported selector ' + r.text)
        if (r.text.includes('::') && r.descendantClasses.has(c) && is(el, r.text.split('::')[0]))
          issues.add('Unsupported pseudo-element ' + r.text)
      }
    }
    el.overrides = new Set()
    for (const r of sheet.rules)
      if (!r.states.length && !r.media.length && matches(el, r)) {
        r.rule.walkDecls((d) => {
          for (const [p, v] of expand(d.prop, d.value)) if (v !== '0') el.overrides.add(p)
        })
      }
    el.resets = new Set()
    for (const [selector, props] of resets) if (is(el, selector)) for (const p of props) el.resets.add(p)
    el.states = cascade(el, sheet.rules, issues, report)
  }
  const edits = []
  rewriteColors(elements, edits, source, file)
  for (const el of elements) if (!el.opaque && el.states.size) emit(el, variables, report, issues, source, edits)
  for (const el of elements) {
    if (el.opaque) continue
    const current = el.classes.filter((c) => native.has(c))
    const classes = ordered([...current, ...el.utilities])
    for (const c of words(el)) report.removed.add(c)
    if (classes.join(' ') === el.classes.join(' ')) continue
    const attr = classes.length ? 'className="' + classes.join(' ') + '"' : ''
    const start = el.cls?.start ?? el.tag.name.end
    edits.push([start, el.cls?.end ?? start, el.cls ? attr : ' ' + attr])
  }
  let output = source
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0]))
    output = output.slice(0, start) + text + output.slice(end)
  if (edits.length)
    output = await format(output, {
      parser: 'babel-ts',
      printWidth: 110,
      singleQuote: true,
      semi: false,
      arrowParens: 'always',
    })
  if (!issues.size) validateOutput(output, sheet)
  return { output, report }
}

// Validate the complete generated tree, including inserted children and
// previously migrated nodes. Never filter away a non-Tailwind class.
export function validateOutput(output, sheet) {
  validatePaint(output)
  const { elements, blockers } = sourceTree(output)
  if (blockers.length) throw Error(blockers.join(', '))
  const tokens = new Set(elements.flatMap((el) => el.classes))
  for (const rule of sheet.rules)
    for (const c of rule.classes) {
      if (tokens.has(c)) throw Error('Class also defined in application CSS: ' + c)
    }
  return ordered(tokens)
}
