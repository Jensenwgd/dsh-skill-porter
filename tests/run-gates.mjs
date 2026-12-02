#!/usr/bin/env node
/**
 * run-gates.mjs — single entry point for the publish gate.
 *
 * Runs the same checks doctor.mjs uses plus an explicit skill-size assertion,
 * then prints one verdict. Exits 0 only when every gate passes.
 *
 * Usage: node tests/run-gates.mjs
 */
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = join(__dirname, '..')

const gates = [
  { name: 'asset completeness (--self)', script: 'scripts/verify-migration.mjs', args: ['--self'] },
  { name: 'manifest shape', script: 'scripts/check-manifest.mjs', args: [] },
  { name: 'layout contract (skill-size)', script: 'scripts/check-skill-size.mjs', args: [] },
  { name: 'doc claims', script: 'scripts/check-docs.mjs', args: [] },
  { name: 'sync registration', script: 'scripts/check-registration-sync.mjs', args: [] },
  { name: 'headless registration', script: 'scripts/test-register.mjs', args: [] },
]

let failed = 0

for (const g of gates) {
  console.log(`\n=== ${g.name} ===`)
  const r = spawnSync(process.execPath, [join(PKG_ROOT, g.script), ...g.args], {
    stdio: 'inherit',
    cwd: PKG_ROOT,
  })
  if (r.status !== 0) {
    failed++
    console.error(`--- ${g.name}: FAILED (exit ${r.status})`)
  }
}

console.log('\n')
if (failed) {
  console.error(`GATES: ${failed} of ${gates.length} gate(s) failed`)
  process.exit(1)
}
console.log(`GATES: all ${gates.length} gates passed`)