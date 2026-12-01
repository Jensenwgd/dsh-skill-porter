#!/usr/bin/env node
/**
 * test-register.mjs — headless registration test.
 *
 * Runs the plugin's real apply() against a mock ctx and asserts exactly what
 * was registered. Works without a TUI, a profile, or a human.
 *
 * Usage:   node scripts/test-register.mjs [expected-count]
 * Exits 0 when every assertion passes.
 */
import { pathToFileURL } from 'node:url'
import { join, dirname } from 'node:path'
import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = join(__dirname, '..')

const plugin = await import(pathToFileURL(join(PKG_ROOT, 'lib/index.js')).href)

const registered = []
const warns = []
const errors = []

const ctx = {
  get: (key) => {
    if (key === 'skills') return { register: (s) => registered.push(s) }
    if (key === 'logger') {
      return {
        warn: (...a) => warns.push(a.map(String).join(' ')),
        error: (...a) => errors.push(a.map(String).join(' ')),
      }
    }
    return undefined
  },
}

await plugin.apply(ctx)

// apply() kicks off async registration without returning its promise (that is
// the plugin contract). Give the event loop room to finish the directory walk
// and file reads before asserting.
for (let i = 0; i < 200 && registered.length === 0; i++) {
  await new Promise((r) => setTimeout(r, 25))
}
// One extra turn so a partially-completed loop is not read mid-flight.
await new Promise((r) => setTimeout(r, 100))

let failed = false
const fail = (msg) => {
  console.error('FAIL: ' + msg)
  failed = true
}

// 1. apply() must not have logged errors
for (const e of errors) fail('logger.error during apply(): ' + e)

// 2. expected count: arg, or derived from skills/ directory
let expected = process.argv[2] ? Number(process.argv[2]) : null
if (expected === null || Number.isNaN(expected)) {
  const dirs = (await readdir(join(PKG_ROOT, 'skills'), { withFileTypes: true }))
    .filter((d) => d.isDirectory())
  expected = dirs.length
}

if (registered.length !== expected) {
  fail(`registered ${registered.length} skill(s), expected ${expected}`)
}

// 3. every registration must be complete
const seen = new Set()
for (const s of registered) {
  if (seen.has(s.name)) fail(`duplicate registration for "${s.name}"`)
  seen.add(s.name)
  if (!s.name) fail('a registration is missing "name"')
  if (!s.description) fail(`"${s.name}" is missing "description"`)
  if (!s.content || s.content.length < 50) fail(`"${s.name}" has empty/trivial content`)
  if (!s.path) fail(`"${s.name}" is missing "path"`)
  if (s.provider !== plugin.name) {
    fail(`"${s.name}" provider "${s.provider}" != plugin name "${plugin.name}"`)
  }
  if (s.source !== 'bundled') fail(`"${s.name}" source is "${s.source}", expected "bundled"`)
}

// 4. registered names must match skills/ directory names
try {
  const dirs = (await readdir(join(PKG_ROOT, 'skills'), { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
  for (const dir of dirs) {
    if (!seen.has(dir)) fail(`skills/${dir}/ exists but was never registered`)
  }
  for (const name of seen) {
    if (!dirs.includes(name)) fail(`registered "${name}" has no skills/${name}/ directory`)
  }
} catch {}

// 5. content parity: registered content should match the SKILL.md body on disk
for (const s of registered) {
  try {
    const raw = await readFile(s.path, 'utf-8')
    const m = raw.match(/^---[\r\n]+[\s\S]*?[\r\n]+---[\r\n]+([\s\S]*)$/)
    const body = m ? m[1].trim() : raw.trim()
    if (body !== s.content) {
      fail(`"${s.name}" registered content differs from skills/${s.name}/SKILL.md body`)
    }
  } catch {
    fail(`"${s.name}" path "${s.path}" is unreadable`)
  }
}

if (warns.length) {
  console.log('warnings:')
  for (const w of warns) console.log('  ' + w)
}

if (failed) process.exit(1)
console.log(`OK: ${registered.length} skill(s) registered, content matches disk`)
