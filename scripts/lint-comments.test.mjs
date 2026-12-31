import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

test('rejects code comments, lint suppressions and markup comments without flagging literals', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'jamophone-comments-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const write = (name, content) => writeFileSync(join(cwd, name), content)
  const check = () =>
    spawnSync(process.execPath, [resolve('scripts/lint-comments.mjs')], { cwd, encoding: 'utf8' })
  const lint = () =>
    spawnSync(resolve('node_modules/.bin/oxlint'), ['-c', resolve('.oxlintrc.json'), '.'], {
      cwd,
      encoding: 'utf8',
    })
  write('view.tsx', 'export const view = <div>{/* note */}</div> // note')
  const code = lint()
  assert.equal(code.status, 1, code.stderr)
  assert.equal((code.stdout + code.stderr).match(/repository\(no-comments\)/g)?.length, 2)
  write('view.tsx', '/* oxlint-disable */')
  write('theme.css', 'a { color: /* note */ inherit }')
  write('page.md', '<!-- note -->')
  write('settings.json', '{ "value": 1 } // note')
  const violations = check()
  assert.equal(violations.status, 1)
  for (const name of ['view.tsx', 'theme.css', 'page.md', 'settings.json'])
    assert.ok(violations.stderr.includes(name + ':1:'), violations.stderr)
  write('view.tsx', 'export const url = "https://example.org/oxlint-disable"')
  write('theme.css', 'a { content: "/* literal */" }')
  write('page.md', '# Heading')
  write('settings.json', '{"url":"https://example.org"}')
  assert.equal(check().status, 0)
  assert.equal(lint().status, 0)
})
