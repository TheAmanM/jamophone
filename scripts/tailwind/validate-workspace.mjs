import { parse } from '@babel/parser'
import { ordered } from './utilities.mjs'

export function workspaceClasses(s) {
  const tokens = new Set()
  function add(n) {
    if (n.type === 'Identifier' && n.name === 'className') return
    if (n.type === 'TemplateLiteral' && n.expressions.every((e) => e.name === 'className')) {
      n.quasis.forEach((q) => add({ type: 'StringLiteral', value: q.value.raw }))
      return
    }
    if (n.type !== 'StringLiteral') throw Error('Unverified class expression')
    for (const c of n.value.split(/\s+/)) if (c) tokens.add(c)
  }
  function walk(n) {
    if (!n?.type) return
    if (n.type === 'JSXAttribute' && n.name.name === 'className') add(n.value.expression ?? n.value)
    if (n.type === 'AssignmentPattern' && n.left.name === 'className') add(n.right)
    for (const v of Object.values(n))
      if (Array.isArray(v)) v.forEach(walk)
      else if (typeof v === 'object') walk(v)
  }
  walk(parse(s, { sourceType: 'module', plugins: ['typescript', 'jsx'] }))
  return ordered([...tokens])
}
