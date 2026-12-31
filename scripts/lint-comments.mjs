import { readFileSync } from 'node:fs'
import { parse } from '@babel/parser'
import { repositoryFiles } from './repository-files.mjs'

function report(file, line) {
  console.error(`${file}:${line}: error repository(no-comments): Comments are not allowed.`)
  process.exitCode = 1
}

for (const file of repositoryFiles) {
  if (!/\.(?:[cm]?[jt]sx?|jsonc?|css|html?|svg|xml|mdx?|gitignore)$/i.test(file)) continue
  const source = readFileSync(file, 'utf8')
  if (/\.[cm]?[jt]sx?$/i.test(file)) {
    if (!/(?:oxlint|eslint)-disable/.test(source)) continue
    const plugins = []
    if (/\.[cm]?tsx?$/i.test(file)) plugins.push('typescript')
    if (/x$/i.test(file) || /\.[cm]?js$/i.test(file)) plugins.push('jsx')
    const { comments } = parse(source, { sourceType: 'unambiguous', plugins })
    for (const comment of comments) report(file, comment.loc.start.line)
    continue
  }
  const pattern = /\.gitignore$/.test(file)
    ? /^#/gm
    : /\.jsonc?$/i.test(file)
      ? /"(?:\\.|[^"\\])*"|\/\*|\/\//g
      : /\.css$/i.test(file)
        ? /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*/g
        : /<!--/g
  for (const match of source.matchAll(pattern)) {
    if (/^["']/.test(match[0])) continue
    report(file, source.slice(0, match.index).split('\n').length)
    break
  }
}
