#!/usr/bin/env node
/**
 * test-register.mjs — headless registration test.
 *
 * Runs the plugin's real apply() against a mock ctx and asserts exactly what
 * was registered. Works without a TUI, a profile, or a human.
 *
 * Supports both registration routes:
 *   Route A — apply() calls ctx.get('skills').register({...}) synchronously,
 *             one call per skill. Captured in `registered`.
 *   Route B — apply() calls ctx.skills.registerProvider(create); the provider
 *             exposes async list()/get(). We invoke them and capture the full
 *             skill definitions. Captured in `routeBSkills`.
 *
 * The mock ctx exposes BOTH access shapes (`ctx.get('skills')` and the
 * `ctx.skills` attribute) so either template runs. A given plugin uses one
 * route; the assertions run over whichever list is populated.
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

const registered = []    // Route A: static register() objects
const providers = []     // Route B: registered provider factories
const warns = []
const errors = []

// One shared capability object behind both access shapes, so a plugin that
// reads `ctx.skills` (attribute) or `ctx.get('skills')` sees the same sink.
const skillsService = {
  register: (s) => registered.push(s),
  registerProvider: (create) => {
    const controller = new AbortController()
    const control = { signal: controller.signal, invalidate: () => {} }
    const provider = create(control)
    providers.push(provider)
    return () => {} // disposer (teardown ordering not asserted here)
  },
}

const ctx = {
  get: (key) => {
    if (key === 'skills') return skillsService
    if (key === 'logger') {
      return {
        warn: (...a) => warns.push(a.map(String).join(' ')),
        error: (...a) => errors.push(a.map(String).join(' ')),
      }
    }
    return undefined
  },
  // Route B attribute access: the real Context mixes services onto ctx.
  skills: skillsService,
}

await plugin.apply(ctx)

// No settle-wait here on purpose. apply() must register synchronously; if it
// does not, the sinks are empty right now and the assertions below fail.
// Adding a setTimeout here would mask a race instead of proving its absence
// (scripts/check-registration-sync.mjs enforces this).

// Resolve Route B providers into full skill definitions: invoke list(), then
// get() each candidate. list() returns a light catalog (no body), so the body
// and resourceBase only appear on get().
const routeBSkills = []
for (const provider of providers) {
  let candidates
  try {
    const result = await provider.list({})
    candidates = Array.isArray(result) ? result : result?.candidates ?? []
  } catch (err) {
    errors.push('provider.list() threw: ' + String(err))
    continue
  }
  for (const candidate of candidates) {
    try {
      const def = await provider.get(candidate, {})
      if (def) routeBSkills.push(def)
    } catch (err) {
      errors.push(`provider.get("${candidate.name}") threw: ` + String(err))
    }
  }
}

// Unified view: every full skill object the plugin exposes, whichever route.
const allSkills = [...registered, ...routeBSkills]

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

if (allSkills.length !== expected) {
  fail(`registered ${allSkills.length} skill(s), expected ${expected}`)
}

// 3. every registration must be complete
const seen = new Set()
for (const s of allSkills) {
  if (seen.has(s.name)) fail(`duplicate registration for "${s.name}"`)
  seen.add(s.name)
  if (!s.name) fail('a registration is missing "name"')
  if (!s.description) fail(`"${s.name}" is missing "description"`)
  // A block-scalar description (`description: >` / `|-`) that a naive parser
  // reduced to the literal indicator means we registered garbage, not the text.
  else if (/^[|>][-+]?$/.test(s.description.trim())) {
    fail(`"${s.name}" description is the literal block indicator "${s.description}" — the frontmatter parser did not join block lines`)
  }
  if (!s.content || s.content.length < 50) fail(`"${s.name}" has empty/trivial content`)
  if (!s.path) fail(`"${s.name}" is missing "path"`)
  if (s.provider !== plugin.name) {
    fail(`"${s.name}" provider "${s.provider}" != plugin name "${plugin.name}"`)
  }
  if (s.source !== 'custom') fail(`"${s.name}" source is "${s.source}", expected "custom"`)

  // 3b. a skill that carries any subdirectory (references/, scripts/, but also
  // examples/, themes/, canvas-fonts/, python/, …) must carry resourceBase so
  // the model resolves those relative assets (rule 2) — and it must point at
  // that skill's own directory. Checking only references/scripts missed the
  // common case of assets in a differently-named subdir.
  const skillDir = join(PKG_ROOT, 'skills', s.name)
  let subResources = []
  try {
    const sub = await readdir(skillDir, { withFileTypes: true })
    subResources = sub.filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {}
  if (subResources.length > 0) {
    if (!s.resourceBase) {
      fail(`"${s.name}" has subdir(s) [${subResources.join(', ')}] but no resourceBase — model cannot resolve them (rule 2)`)
    } else if (s.resourceBase.kind !== 'directory') {
      fail(`"${s.name}" resourceBase.kind is "${s.resourceBase.kind}", expected "directory"`)
    } else if (s.resourceBase.path !== skillDir) {
      fail(`"${s.name}" resourceBase.path "${s.resourceBase.path}" != "${skillDir}"`)
    }
  }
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
for (const s of allSkills) {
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
console.log(`OK: ${allSkills.length} skill(s) registered (${registered.length} route-A, ${routeBSkills.length} route-B), content matches disk`)
