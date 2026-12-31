import { existsSync, globSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const tracked = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  encoding: 'utf8',
})
const files =
  tracked.status === 0
    ? tracked.stdout.split('\0').filter(Boolean)
    : globSync('**/*', {
        exclude: [
          'node_modules/**',
          'dist/**',
          'test-results/**',
          '.git/**',
          '.vercel/**',
          '.next/**',
          'exports/**',
        ],
        withFileTypes: true,
      })
        .filter((f) => f.isFile())
        .map((f) => (f.parentPath + '/' + f.name).replace(/^\.\//, ''))

export const repositoryFiles = [...new Set(files)].filter((file) => file && existsSync(file)).sort()
