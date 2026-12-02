/**
 * dsh-tui-skill-porter: Plugin development guide skill for dsh-TUI.
 *
 * Registers the plugin-dev skill into the host skill registry.
 *
 * Route A, deliberately: this plugin ships exactly one pure-documentation
 * skill (no scripts/ or references/ sub-resources), so static `register()` is
 * the correct call. Registration is SYNCHRONOUS inside apply() — readFileSync,
 * no promises — per this guide's own iron rule (SKILL.md rule 1): an async
 * registration races the first catalog snapshot and the skill silently
 * never appears. For multi-skill bundles or skills with relative resources,
 * the guide teaches Route B (`registerProvider` + `resourceBase`) — see
 * `references/scaffolding.md` for both templates.
 * @module dsh-tui-skill-porter
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SKILL_PATH = join(__dirname, '../skills/dsh-tui-skill-porter/SKILL.md')

export const name = 'dsh-tui-skill-porter'

/** No configurable knobs; plugin has no settings. */
export type Config = Record<string, never>

/** Empty schema — plugin takes no configuration. */
export const Config = {}

/**
 * Parse YAML frontmatter from a SKILL.md. Uses a regex that keeps any
 * colon inside the value (e.g. `description: Use: xyz`).
 */
function parseFrontmatter(content: string): { name: string; description: string; whenToUse?: string; body: string } | null {
  const match = content.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/)
  if (!match) return null
  const fm: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^(\w+):\s*(.*)$/)
    if (m) fm[m[1]] = m[2]
  }
  if (!fm.name) return null
  return {
    name: fm.name,
    description: fm.description ?? '',
    whenToUse: fm.whenToUse,
    body: match[2].trim(),
  }
}

export function apply(ctx: Context): void {
  // Synchronous by contract. The registry may snapshot the catalog immediately
  // after apply() returns; anything async here races that snapshot and the
  // skill silently never appears. Read + parse + register, all inline.
  const content = readFileSync(SKILL_PATH, 'utf-8')
  const parsed = parseFrontmatter(content)
  if (!parsed) {
    ctx.get('logger')?.warn?.(`plugin-dev skill: no valid frontmatter in ${SKILL_PATH}`)
    return
  }
  ctx.get('skills')?.register?.({
    name: parsed.name,
    description: parsed.description,
    whenToUse: parsed.whenToUse,
    content: parsed.body,
    path: SKILL_PATH,
    provider: name,
    source: 'custom',
  })
}

// Named exports are the official contract. A default export is also provided
// for loaders that read it; verified working in the running TUI.
export default { name, apply }