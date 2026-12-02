#!/usr/bin/env node
/**
 * run-gates.mjs — single entry point for the publish gate.
 *
 * Delegates to scripts/doctor.mjs (the canonical check list) so the gate list
 * lives in exactly one place instead of two hand-maintained copies that can
 * drift. Prints one verdict. Exits 0 only when every gate passes.
 *
 * Usage: node tests/run-gates.mjs
 */
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = join(__dirname, '..')

const r = spawnSync(process.execPath, [join(PKG_ROOT, 'scripts', 'doctor.mjs')], {
  stdio: 'inherit',
  cwd: PKG_ROOT,
})

process.exit(r.status ?? 1)