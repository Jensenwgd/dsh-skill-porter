#!/usr/bin/env node
/**
 * approve.mjs — non-interactively approve every pending pnpm skill, so an
 * install that printed "Agent skills awaiting approval ... Run \"pnpm approve\""
 * does not stall on the interactive TTY picker.
 *
 * pnpm 12's approval is OPTIONAL for DSH visibility — DSH registers skills via
 * plugin apply(), not pnpm's .agents/skills materialization — but approving is
 * harmless and silences the pending notice.
 *
 * Run from the profile directory:
 *   cd ~/.dsh/profiles/<你的-profile>
 *   node <path-to>/approve.mjs
 * or make it one command:
 *   node scripts/approve.mjs        # if copied into the profile
 */
import { execFileSync } from 'node:child_process'

function pnpm(args) {
  try {
    return execFileSync('pnpm', args, { encoding: 'utf8' })
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '')
  }
}

// Pending lines look like:  <pkg>@<source-url>  skills
const list = pnpm(['permissions', 'list'])
const pending = list
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !/^(Granted|Denied|Awaiting|Run|No packages|$)/i.test(l) && /\S+\s+\w+/.test(l))
  .map((l) => l.split(/\s+/)[0])

if (pending.length === 0) {
  console.log('No pending approvals.')
  process.exit(0)
}

console.log('Approving:')
for (const id of pending) {
  try {
    execFileSync('pnpm', ['approve', id], { encoding: 'utf8' })
    console.log('  granted  ' + id)
  } catch (e) {
    console.error('  FAILED   ' + id + ' :: ' + String(e.stderr || e.message).split('\n')[0])
  }
}