import { build } from 'vite'
import { resolve } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

// Run in wcmvpvs-front. This observer emits nothing and does not change module resolution.
const baseline = process.argv[2]
const outDir = process.argv[3]
assert.ok(baseline && outDir, 'node motion-studio/check-isolation.mjs <baseline> <nuova-directory>')
const modules = new Set()
await build({
  plugins: [{
    name:'check-abx-production-graph',
    generateBundle() {
      for (const id of this.getModuleIds()) {
        assert.doesNotMatch(id, /[\\/]motion-studio[\\/]|virtual:(registry|frames\.css)/, id)
        modules.add(id)
      }
    },
  }],
  build: { outDir },
})
function manifest(folder) {
  const hash = createHash('sha256')
  let bytes = 0
  const files = readdirSync(folder, { recursive:true, withFileTypes:true })
    .filter(f=>f.isFile()).map(f=>resolve(f.parentPath, f.name).slice(resolve(folder).length + 1)).sort()
  for (const f of files) {
    const data = readFileSync(resolve(folder,f))
    hash.update(JSON.stringify([f,data.length])).update(data)
    bytes += data.length
  }
  return { files:files.length, bytes, hash:hash.digest('hex') }
}
assert.ok(modules.size > 0)
const before = manifest(baseline)
const after = manifest(outDir)
console.log({ modules: modules.size, before, after })
assert.deepEqual(after, before)
