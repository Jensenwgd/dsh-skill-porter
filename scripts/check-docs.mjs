#!/usr/bin/env node
/**
 * check-docs.mjs — documentation regression gate.
 *
 * The biggest historical failure of this skill was teaching a wrong fact:
 * "registerProvider() doesn't work on TUI", "Preset shadows the whole Host
 * layer", "register() cannot carry resourceBase". Each was disproven, but the
 * skill kept teaching it until a reader hit the failure. This gate pins the
 * corrected claims: the doc files must teach both routes and must not regress
 * to the disproven claims.
 *
 * Usage: node scripts/check-docs.mjs
 * Exits 0 when every checked claim holds.
 */
import { readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', 'skills', 'dsh-tui-skill-porter')

const files = [
  'SKILL.md',
  'references/registration.md',
  'references/scaffolding.md',
  'references/verification.md',
]

const bodies = {}
for (const f of files) {
  bodies[f] = await readFile(join(SKILL_ROOT, f), 'utf-8')
}
const all = Object.values(bodies).join('\n')

let failed = false
const fail = (where, msg) => {
  console.error(`FAIL [${where}]: ${msg}`)
  failed = true
}

// ─── Required claims (must appear somewhere in the skill) ────────────────────

const required = [
  [/registerProvider/i, 'Route B (registerProvider) must be documented'],
  [/resourceBase/i, 'resourceBase must be documented'],
  [/synchronous/i, 'the synchronous-registration rule must be documented'],
  [/source: 'custom'|`source: 'custom'`/i, "source: 'custom' guidance must be present"],
]
for (const [re, msg] of required) {
  if (!re.test(all)) fail('skill text', msg)
}

// Both route templates must exist in scaffolding.
if (!/Route B Template/i.test(bodies['references/scaffolding.md'])) {
  fail('scaffolding.md', 'missing Route B Template section')
}
if (!/Route A Template/i.test(bodies['references/scaffolding.md'])) {
  fail('scaffolding.md', 'missing Route A Template section')
}

// verification.md must cover the Route B test variant.
if (!/Route B/i.test(bodies['references/verification.md'])) {
  fail('verification.md', 'missing Route B registration test')
}

// ─── Forbidden claims (regressions to disproven facts) ──────────────────────

// The disproven absolute claims. Matched against whole doc set; a bare
// "registerProvider is the wrong call" style sentence re-appearing anywhere
// is a regression.
const forbidden = [
  [/never\s+use\s+`?ctx\.skills\.registerProvider/i, '"Never use registerProvider" — disproven: both entry points exist on TUI'],
  [/never\s+call\s+`?registerProvider/i, '"Never call registerProvider" — disproven: it works on TUI'],
  [/registerProvider[^.\n]{0,80}(doesn'?t|does not|never)\s+work/i, '"registerProvider does not work" — disproven'],
  [/TUI registers statically/i, '"TUI registers statically (only)" — disproven: TUI exposes both entry points'],
  [/no\s+`?list`?\/`?get`?\s+provider/i, '"no list/get provider object" — disproven'],
  [/preset scope\s+shadows\s+the\s+host/i, '"Preset scope shadows the Host layer" — disproven: only same-name entries shadow'],
  [/expect it not to work/i, '"expect it not to work" — disproven'],
  [/dsh-plugin-v0\.15\.schema\.json/i, 'schema URL "dsh-plugin-v0.15.schema.json" — wrong filename (packaged asset is dsh-plugin-0.15.schema.json) and dsh.community has no hosted canonical schema'],
]
for (const [where, text] of Object.entries(bodies)) {
  for (const [re, msg] of forbidden) {
    if (re.test(text)) fail(where, msg)
  }
}

// ─── SKILL.md survivor-zone contract ─────────────────────────────────────────

const head = bodies['SKILL.md'].split(/\r?\n/).slice(0, 40).join('\n')
const tail = bodies['SKILL.md'].split(/\r?\n/).slice(-20).join('\n')
if (!/registerProvider/i.test(head)) fail('SKILL.md head', 'head must teach both routes within survivor zone')
if (!/resourceBase/i.test(head)) fail('SKILL.md head', 'head must teach resourceBase within survivor zone')
if (!/source: 'custom'/i.test(head)) fail('SKILL.md head', "head must teach source: 'custom' within survivor zone")

if (!failed) {
  console.log('OK: skill docs teach both routes; no disproven claims present')
}
if (failed) process.exit(1)
