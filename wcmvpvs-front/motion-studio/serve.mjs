import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { config } from './vite.config.mjs'

const dir = await mkdtemp(join(tmpdir(), 'abx-studio-'))
const options = config(dir, process.argv.includes('--host') ? '0.0.0.0' : '127.0.0.1')
const cleanup = () => rm(dir, { recursive: true, force: true })
try {
  await build(options)
  const server = await preview(options)
  server.printUrls()
  const stop = async () => {
    await server.close()
    await cleanup()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
} catch (error) {
  await cleanup()
  throw error
}
