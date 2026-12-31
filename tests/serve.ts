import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FullConfig } from '@playwright/test'
import { preview, type PreviewServer } from 'vite'

export default async function serve({ projects }: FullConfig) {
  const outDir = await mkdtemp(join(tmpdir(), 'music-lab-'))
  let server: PreviewServer | undefined
  async function cleanup() {
    try {
      await server?.close()
    } finally {
      await rm(outDir, { recursive: true, force: true })
    }
  }

  try {
    execFileSync('npm', ['run', 'build', '--', '--outDir', outDir, '--emptyOutDir'], { stdio: 'inherit' })
    server = await preview({
      build: { outDir },
      preview: { host: '127.0.0.1', port: Number(process.env.PLAYWRIGHT_PORT ?? 0), strictPort: true },
    })
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('No Music Lab preview listener')
    // Playwright's baseURL fixture reads this when the worker starts.
    process.env.PLAYWRIGHT_TEST_BASE_URL = `http://127.0.0.1:${address.port}`
    console.log('Preview', process.env.PLAYWRIGHT_TEST_BASE_URL, 'Evidence', projects[0].outputDir)
    return cleanup
  } catch (error) {
    await cleanup()
    throw error
  }
}
