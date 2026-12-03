#!/usr/bin/env node
/**
 * check-skill-size.mjs — guard the runtime truncation survivor zones.
 *
 * Long SKILL.md bodies are truncated when injected into a session. The first
 * ~40 lines and the last ~20 lines survive; everything between is expendable.
 * Therefore the rules, asset paths, and checklists must live in those zones.
 *
 * Note: the head/tail survivor zones are this script's own layout contract,
 * not a dsh-TUI host runtime guarantee; a host upgrade may change truncation.
 *
 * Usage: node scripts/check-skill-size.mjs
 * Exits 0 when every skill satisfies the layout contract.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILLS_ROOT = join(__dirname, '..', 'skills')

const HEAD_LINES = 40
const TAIL_LINES = 20
const MAX_LINES = 220

const skillDirs = (await readdir(SKILLS_ROOT, { withFileTypes: true }))
  .filter((e) => e.isDirectory())
  .map((e) => e.name)

let failed = false
const fail = (skill, msg) => {
  console.error(`FAIL [${skill}]: ${msg}`)
  failed = true
}

if (skillDirs.length === 0) {
  console.error('FAIL: no skill directories found')
  process.exit(1)
}

for (const name of skillDirs.sort()) {
  const path = join(SKILLS_ROOT, name, 'SKILL.md')
  let text
  try {
    text = await readFile(path, 'utf-8')
  } catch {
    fail(name, 'SKILL.md is missing')
    continue
  }

  const lines = text.split(/\r?\n/)
  const head = lines.slice(0, HEAD_LINES).join('\n')
  const tail = lines.slice(-TAIL_LINES).join('\n')

  // Per-skill flag, so one failing skill cannot silence the OK lines of the
  // skills that still pass (a global `failed` would swallow them after the
  // first failure).
  let skillFailed = false
  const failSkill = (msg) => {
    console.error(`FAIL [${name}]: ${msg}`)
    skillFailed = true
    failed = true
  }

  if (lines.length > MAX_LINES) {
    failSkill(`${lines.length} lines exceeds ${MAX_LINES}; move prose into references/`)
  }

  // Head must orient the reader without any other file.
  if (!/^---[\r\n]/.test(text)) failSkill('missing YAML frontmatter')

  const headChecks = [
    [/(Base directory|installed at|node_modules\/)/i, 'head must state where the assets live'],
    [/(Step 0|Step 1|Before you (start|begin))/i, 'head must carry an opening action/checklist step'],
    [/(Golden Rule|register\?\.|registerProvider)/i, 'head must state the registration rule'],
  ]
  for (const [re, msg] of headChecks) if (!re.test(head)) failSkill(msg)

  // Tail should let the reader confirm completion.
  if (!/^\s*- \[ \]/m.test(tail)) {
    failSkill('tail must carry a markdown checklist ("- [ ]")')
  }

  // References must be real files when the head or body points at them.
  const refMatches = [...text.matchAll(/references\/([\w.-]+\.md)/g)].map((m) => m[1])
  const uniqueRefs = [...new Set(refMatches)]
  for (const ref of uniqueRefs) {
    try {
      await readFile(join(SKILLS_ROOT, name, 'references', ref), 'utf-8')
    } catch {
      failSkill(`references ${ref} is referenced but missing on disk`)
    }
  }

  if (!skillFailed) {
    console.log(
      `OK [${name}]: ${lines.length} lines, head ${HEAD_LINES} / tail ${TAIL_LINES}, ` +
        `${uniqueRefs.length} reference file(s) resolved`
    )
  }
}

if (failed) process.exit(1)
