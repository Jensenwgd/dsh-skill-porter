#!/usr/bin/env node
/**
 * doctor.mjs — one command that answers "is this install healthy?".
 *
 * Runs, in order: asset presence, package.json files coverage, manifest shape,
 * head/tail layout contract, and headless registration. Prints a single verdict.
 *
 * Usage: node scripts/doctor.mjs
 */
import { spawn } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

const steps = [
  { name: 'asset completeness', script: 'verify-migration.mjs', args: ['--self'] },
  { name: 'manifest shape', script: 'check-manifest.mjs', args: [] },
  { name: 'layout contract', script: 'check-skill-size.mjs', args: [] },
  { name: 'doc claims', script: 'check-docs.mjs', args: [] },
  { name: 'sync registration', script: 'check-registration-sync.mjs', args: [] },
  { name: 'headless registration', script: 'test-register.mjs', args: [] },
]

function run(script, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(__dirname, script), ...args], {
      stdio: 'inherit',
      cwd: join(__dirname, '..'),
    })
    child.on('close', (code) => resolve(code ?? 1))
    child.on('error', () => resolve(1))
  })
}

let failed = 0

for (const step of steps) {
  console.log(`\n=== ${step.name} ===`)
  const code = await run(step.script, step.args)
  if (code !== 0) {
    failed++
    console.error(`--- ${step.name}: FAILED (exit ${code})`)
  }
}

console.log('')
if (failed) {
  console.error(`DOCTOR: ${failed} of ${steps.length} check(s) failed`)
  process.exit(1)
}
console.log(`DOCTOR: all ${steps.length} check(s) passed`)
