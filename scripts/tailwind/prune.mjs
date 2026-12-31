export function prune(sheet, reports, remaining, references) {
  const retired = new Set()
  for (const report of reports)
    for (const c of report.removed) {
      if (!sheet.shared.has(c) && !references.has(c) && !remaining.has(c)) retired.add(c)
    }
  const remove = new Map()
  for (const r of sheet.rules) {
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
  sheet.root.walkComments((comment) => comment.remove())
  return sheet.root.toString()
}
