#!/usr/bin/env node
/**
 * check-registration-sync.mjs — source-level gate for the sync-registration
 * iron rule.
 *
 * The rule (SKILL.md rule 1): registration must complete synchronously inside
 * apply(). A fire-and-forget `readFile(...).then(register)` races the first
 * catalog snapshot and the skill silently never appears. This bug shipped in
 * this very template once (fixed 2026-12); this gate makes it hard to re-ship:
 * the built lib/index.js must not contain promise-chained registration, and
 * the headless test must not paper over a race with settle-waits.
 * (Heuristic — gates the shipped-bug shapes we've seen; it proves what it can
 * statically catch, not that no async registration can ever exist.)
 *
 * Note: scripts/ legitimately use async fs (they run standalone, no snapshot
 * race). Only the built plugin entry is checked.
 *
 * Scope: Route A. The checks encode "static register() must be synchronous at
 * the entry", not "never use promises in a plugin". A Route B
 * (registerProvider) entry is allowed async list()/get() and may await after
 * apply(); those are race-free because the registry awaits the provider.
 *
 * Usage: node scripts/check-registration-sync.mjs
 * Exits 0 when the plugin entry is synchronous.
 */
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = join(__dirname, '..')
const entry = join(PKG_ROOT, 'lib', 'index.js')

let code
try {
  code = readFileSync(entry, 'utf8')
} catch (error) {
  console.error(`FAIL: ${entry} not readable (${error.message}) — run pnpm build first`)
  process.exit(1)
}

let failed = false
const fail = (msg) => {
  console.error(`FAIL: ${msg}`)
  failed = true
}

// 1. no promise-chained registration in the built entry.
// Matches `readFile(...).then(`, `readdir(...).then(`, `.then((...) =>` etc.
// Promise-based async fs + .then in the entry is the exact shipped-bug shape.
//
// SCOPE: Route A only — this repo's entry (`lib/index.js`) calls static
// `register()` and must do so synchronously. It is NOT a rule about Route B:
// a `registerProvider()` entry legitimately implements `async list()`/`get()`,
// where `readdir(...)` and even `.then` are race-free because the registry
// awaits the provider. Do not lift this gate onto Route B scaffolding without
// narrowing it to "promise work started in apply() itself".
//
// Note: no /g flag. A global regex carries `lastIndex` between `.test()` calls
// and would return alternating true/false on identical input.
const thenChain = /\.then\s*\(/
const asyncFsImport = /from\s+['"]node:fs\/promises['"]/
if (asyncFsImport.test(code) && thenChain.test(code)) {
  fail('entry imports node:fs/promises AND chains .then() — fire-and-forget registration shape (SKILL.md rule 1 violation)')
}

// 2. await-based registration is the modern failure shape the .then() check
// misses: an `async apply()` (or an async fn) that `await readFile(...)` then
// `register(...)` also races the first catalog snapshot, but contains no
// `.then`. Catch `await <fs>(...)` combined with a `register(` call in the
// entry. Route A scope only — a Route B registerProvider may legitimately
// `await` inside list()/get() because the registry awaits the provider.
const awaitFs = /await\s+read(File|dir)\s*\(/
if (awaitFs.test(code) && /\.register\s*\(/.test(code)) {
  fail('entry awaits an fs read before register() — await-based fire-and-forget registration (SKILL.md rule 1 violation)')
}

// 2. the test must not hide an async race with settle-waits after apply().
// Same Route A scope: a Route B headless test may legitimately `await` the
// provider's list()/get() after apply() — that is proving the contract, not
// hiding a race. This check is about `setTimeout`-style sleeping.
const testPath = join(PKG_ROOT, 'scripts', 'test-register.mjs')
let test
try {
  test = readFileSync(testPath, 'utf8')
} catch { /* test file optional */ }
if (test) {
  const applyCall = test.indexOf('plugin.apply(')
  const afterApply = applyCall >= 0 ? test.slice(applyCall) : ''
  // Catch setTimeout(r, n) and the arrow-function form setTimeout(() => {...}, n).
  const settleWait = /setTimeout\s*\(\s*(?:r\s*,|\(\)\s*=>)/.exec(afterApply)
  if (settleWait) {
    fail(`test-register.mjs waits ${settleWait[0].trim()} after apply() — a settle-wait masks a registration race instead of proving sync registration`)
  }
}

if (failed) {
  console.error('check-registration-sync: FAILED — registration must complete synchronously inside apply()')
  process.exit(1)
}
console.log('OK: plugin entry registers synchronously; test proves it without settle-waits')
