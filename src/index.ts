/**
 * dsh-skill-porter: Plugin development guide skill for DSH.
 *
 * Registers the plugin-dev skill into the host skill registry.
 *
 * Route A, deliberately: this plugin ships a single skill and uses the
 * minimal `register()` shape. Its one skill carries a `references/` set;
 * per the guide's routing table that leans Route B, but Route A can serve a
 * few skills with sub-resources by carrying `resourceBase` (rule 2). This
 * repo does exactly that: the `register()` call passes `resourceBase` so the
 * model resolves `references/` against an injected Base directory rather than
 * a hardcoded install path.
 *
 * Registration is SYNCHRONOUS inside apply() — readFileSync, no promises —
 * per this guide's own iron rule (SKILL.md rule 1): an async registration
 * races the first catalog snapshot and the skill silently never appears.
 * Route B (`registerProvider` + `resourceBase`) is taught for multi-skill
 * bundles or lazy loading — see `references/scaffolding.md` for both.
 * @module dsh-skill-porter
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SKILL_PATH = join(__dirname, '../skills/dsh-skill-porter/SKILL.md')
const SKILL_DIR = join(__dirname, '../skills/dsh-skill-porter')

export const name = 'dsh-skill-porter'

/** No configurable knobs; plugin has no settings. */
/**
 * Declared as a type/value pair with the same name (declaration merge) so the
 * host can read both the schema type and the empty value: `Config` is the
 * config schema (Record<string, never> = no keys), `Config = {}` is the
 * instance the plugin passes when registering.
 */
export type Config = Record<string, never>

/** Empty schema — plugin takes no configuration. */
export const Config = {}

/**
 * Decode a single-line YAML scalar: plain, single-quoted, or double-quoted.
 */
function decodeScalar(raw: string): string | undefined {
  const value = raw.trim()
  if (value === '' || value === '|' || value === '>' || value === '|-' || value === '>-') return undefined
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value) as string
    } catch {
      return value.slice(1, -1)
    }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

/**
 * Parse YAML frontmatter from a SKILL.md. Strips a UTF-8 BOM, handles quoted
 * scalars and block scalars (`description: >` / `|-`), and keeps any colon
 * inside a value. Dogfoods the parser taught in `references/scaffolding.md`
 * (decodeScalar + BOM strip + block-join), not a toy subset.
 */
function parseFrontmatter(content: string): { name: string; description: string; whenToUse?: string; body: string } | null {
  const raw = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content
  const match = raw.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/)
  if (!match) return null
  const fm: Record<string, string> = {}
  const lines = match[1].split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/)
    if (!m) continue
    const key = m[1]
    const inline = m[2].trim()
    if (/^[|>][-+]?$/.test(inline)) {
      const block: string[] = []
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s+\S/.test(lines[j]) || lines[j].trim() === '') block.push(lines[j].replace(/^\s+/, ''))
        else break
      }
      fm[key] = (inline.startsWith('|') ? block.join('\n') : block.join(' ')).trim()
    } else {
      const value = decodeScalar(inline)
      if (value !== undefined) fm[key] = value
    }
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
    // rule 2: carry resourceBase so the model resolves references/ against an
    // injected Base directory instead of a hardcoded install path.
    resourceBase: { kind: 'directory', path: SKILL_DIR },
    path: SKILL_PATH,
    provider: name,
    source: 'custom',
  })
}

// Named exports are the official contract. A default export is also provided
// for loaders that read it; verified working in the running TUI.
export default { name, apply }