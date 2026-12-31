// A selector can be retired only if a class is exclusively owned by the
// migrated scope. Keep shared rules, including descendants in opaque components.
export function prune(sheet, reports, remaining, references) {
  const retired = new Set()
  for (const report of reports)
    for (const c of report.removed) {
      if (!sheet.shared.has(c) && !references.has(c) && !remaining.has(c)) retired.add(c)
    }
  const remove = new Map()
  for (const r of sheet.rules) {
    // Don't infer that a negated or optional selector is dead from one token.
    if (![...r.ancestorClasses, ...r.descendantClasses].some((c) => retired.has(c))) continue
    if (!remove.has(r.rule)) remove.set(r.rule, new Set())
    remove.get(r.rule).add(r.text)
  }
  for (const [rule, selectors] of remove) {
    const kept = rule.selectors.filter((s) => !selectors.has(s.trim()))
    if (kept.length) rule.selectors = kept
    else rule.remove()
  }
  sheet.root.walkAtRules('media', (rule) => {
    if (!rule.nodes.length) rule.remove()
  })
  const heading = (node) => node?.type === 'comment' && /^-{3,} .* -{3,}$/.test(node.text)
  sheet.root.walkComments((comment) => {
    if (heading(comment) && heading(comment.next())) comment.remove()
  })
  return sheet.root.toString()
}
