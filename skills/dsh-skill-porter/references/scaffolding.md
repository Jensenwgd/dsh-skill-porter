# Scaffolding Templates

Complete file templates for a DSH plugin. Copy verbatim, then rename.

## Structure

```
my-plugin/
├── package.json
├── cordis.patch.yml
├── dsh-plugin.json
├── tsconfig.json
├── src/index.ts
├── skills/
│   ├── skill-one/SKILL.md
│   └── skill-two/SKILL.md
├── scripts/
│   ├── verify-migration.mjs
│   ├── check-manifest.mjs
│   └── test-register.mjs
├── pnpm-lock.yaml
└── .gitignore
```

A plugin may ship one skill or many. The structure is identical; `src/index.ts` handles every subdirectory, so adding a skill directory is enough.

## package.json

```json
{
  "name": "dsh-my-plugin",
  "version": "0.1.0",
  "description": "What this plugin contributes.",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/<you>/dsh-my-plugin.git"
  },
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/index.d.ts",
  "exports": {
    ".": {
      "types": "./lib/index.d.ts",
      "import": "./lib/index.js"
    },
    "./cordis.patch.yml": "./cordis.patch.yml",
    "./package.json": "./package.json"
  },
  "files": [
    "lib",
    "src",
    "tsconfig.json",
    "skills",
    "scripts",
    "cordis.patch.yml",
    "dsh-plugin.json"
  ],
  "engines": {
    "node": "^22.19 || >=24"
  },
  "dsh": {
    "bundle": {
      "patch": "./cordis.patch.yml"
    }
  },
  "peerDependencies": {
    "@deepseek-ai/cordis": "^4.0.1",
    "@deepseek-ai/dsh-skill": ">=0.2.2-rc.5"
  },
  "peerDependenciesMeta": {
    "@deepseek-ai/cordis": { "optional": true },
    "@deepseek-ai/dsh-skill": { "optional": true }
  },
  "devDependencies": {
    "@deepseek-ai/cordis": "^4.0.1",
    "@deepseek-ai/dsh-skill": "0.2.2-rc.5",
    "@types/node": "^22.0.0",
    "typescript": "^5.4.0"
  }
}
```

### Why `files` carries `src` and `tsconfig.json`

Build output alone is enough to *consume* the plugin. Shipping `src` and `tsconfig.json` additionally makes it *auditable and rebuildable in place* — someone can read the source, change a skill, and run `pnpm build` without cloning the repo. Cost is roughly 20 KB. Both is standard practice for plugins whose main artifact is documentation.

## cordis.patch.yml

```yaml
# dsh-my-plugin: what this plugin contributes
- insert:
    - id: dsh-my-plugin
      name: dsh-my-plugin
```

Both `id` and `name` must match `package.json`'s `name`. A mismatch means the patch inserts a row pointing at a package that does not exist, and the plugin silently fails to load.

## dsh-plugin.json

```json
{
  "$schema": "https://dsh.community/schemas/dsh-plugin-0.15.schema.json",
  "id": "dsh-my-plugin",
  "name": "dsh My Plugin",
  "version": "0.1.0",
  "manifestVersion": "0.15",
  "facets": {
    "host": {
      "entry": "lib/index.js",
      "apiVersion": "v1alpha1"
    }
  },
  "requires": {
    "contracts": []
  },
  "permissions": [],
  "contributes": {
    "commands": []
  },
  "subscriptions": []
}
```

`facets.host.entry` must agree with `main`. A stale entry pointing at a file that is not built is the most common "plugin not loaded" cause.

**All of these fields are required by `check-manifest.mjs`** — an earlier revision of this template shipped only `$schema`, `id`, and `facets.host.entry`, which fails the manifest gate on `version`, `manifestVersion`, `facets.host.apiVersion`, `requires`, `permissions`, `contributes`, and `subscriptions`. `version` must equal `package.json`'s `version`. `facets.host.apiVersion` is a facet version (`v1alpha1`), not a protocol coordinate. Copy the shape above verbatim, then change `id`/`name` and the version.

**About `$schema`:** the validator (`@dsh-std/manifest`) only requires an absolute URI — it never fetches it and never compares it with the local packaged schema `@dsh-std/manifest/schema/dsh-plugin-0.15.schema.json`. Keep the value an absolute `https:` URI; do not expect anything to resolve there. (An earlier revision of this template invented a `v0.15` filename variant; that was wrong twice over — wrong filename, and `dsh.community` has no DNS record, so there is no hosted canonical schema at all. The name above mirrors the packaged asset so an editor lookup has a chance of matching a local copy.)

## tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "declaration": true,
    "declarationMap": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "strict": true,
    "types": ["node"],
    "rootDir": "src",
    "outDir": "lib"
  },
  "include": ["src"]
}
```

`outDir` must be `lib`, never `lib/types`. With `outDir: "lib/types"` the emitted entry lands at `lib/types/index.js`, which contradicts `main: "lib/index.js"` and fails at import time.

## src/index.ts — Route B Template (provider + resourceBase)

Use this when skills have `scripts/` / `references/`, or there are many of them. Matches the official `dsh-superpowers-preset` provider shape; the shipped `dsh-superpowers` plugin is a working example of exactly this file.

```typescript
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SkillCandidate } from '@deepseek-ai/dsh-skill'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SKILLS_ROOT = join(__dirname, '../skills')

const SOURCE = 'custom'   // plugin-supplied skills; 'bundled' is reserved for DSH itself
const RANK = 550          // behind project/user skills, ahead of DSH's bundled ones

export const name = 'dsh-my-plugin'

/** The one service this plugin consumes. */
export const inject = ['skills']

export type Config = Record<string, never>
export const Config = {}

interface SkillLocator {
  readonly directory: string
  readonly path: string
}

/** Decode a single-line YAML scalar: plain, single-quoted, or double-quoted. */
function decodeScalar(raw: string): string | undefined {
  const value = raw.trim()
  if (value === '' || value === '|' || value === '>' || value === '|-' || value === '>-') return undefined
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value) as string } catch { return value.slice(1, -1) }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

/**
 * Split SKILL.md into frontmatter scalars and body. Strips a UTF-8 BOM.
 * Handles block scalars (`description: >` / `|-`): the following indented
 * lines are joined, so a real skill's multi-line description is not reduced
 * to the literal ">".
 */
function parseFrontmatter(text: string) {
  const raw = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const match = raw.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/)
  if (!match) return null
  const fields: Record<string, string> = {}
  const lines = match[1].split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/)
    if (!m || !['name', 'description', 'whenToUse'].includes(m[1])) continue
    const key = m[1]
    const inline = m[2].trim()
    if (/^[|>][-+]?$/.test(inline)) {
      const block: string[] = []
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s+\S/.test(lines[j]) || lines[j].trim() === '') block.push(lines[j].replace(/^\s+/, ''))
        else break
      }
      fields[key] = (inline.startsWith('|') ? block.join('\n') : block.join(' ')).trim()
    } else {
      const value = decodeScalar(inline)
      if (value !== undefined) fields[key] = value
    }
  }
  return { fields, body: match[2].trim() }
}

/** Read one skill bundle; undefined when missing name/description. */
async function readSkill(skillFile: string) {
  let text
  try { text = await readFile(skillFile, 'utf8') } catch { return undefined }
  const parsed = parseFrontmatter(text)
  if (parsed === null) return undefined
  const { name: skillName, description, whenToUse } = parsed.fields
  if (!skillName || !description) return undefined
  return { name: skillName, description, ...(whenToUse ? { whenToUse } : {}), content: parsed.body }
}

/**
 * Register the packaged skills provider. Synchronous inside apply(): the
 * registry awaits list()/get(), so there is no race against the first
 * catalog snapshot.
 */
export function apply(ctx: Context): void {
  ctx.skills.registerProvider(() => ({
    name,
    async list() {
      // Light catalog: name/description/whenToUse only — no bodies.
      let entries
      try {
        entries = await readdir(SKILLS_ROOT, { withFileTypes: true })
      } catch { return [] }
      const dirs = entries.filter((e) => e.isDirectory())
        .map((e) => e.name).sort((a, b) => a.localeCompare(b))
      const out = []
      for (const dir of dirs) {
        const skillFile = join(SKILLS_ROOT, dir, 'SKILL.md')
        const skill = await readSkill(skillFile)
        if (!skill) continue
        const { content: _c, ...summary } = skill
        out.push({
          ...summary,
          invocation: { modelInvocable: true, userInvocable: true },
          source: SOURCE,
          provider: name,
          rank: RANK,
          locator: { directory: join(SKILLS_ROOT, dir), path: skillFile },
          path: skillFile,
        })
      }
      return out
    },
    async get(candidate: SkillCandidate) {
      const locator = candidate.locator as SkillLocator | undefined
      if (!locator || typeof locator !== 'object') return undefined
      const skill = await readSkill(locator.path)
      if (!skill) return undefined
      return {
        ...skill,
        invocation: { modelInvocable: true, userInvocable: true },
        source: SOURCE,
        provider: name,
        resourceBase: { kind: 'directory' as const, path: locator.directory },
        path: locator.path,
      }
    },
  }))
}

export default { name, inject, apply }
```

## src/index.ts — Route A Template (static register)

Use this for **few, mostly-documentation** skills. If a skill carries `references/`/`scripts/`, carry `resourceBase` on the `register()` call (rule 2) so relative paths resolve against the skill directory — this repo ships that as its minimal Route A example (single skill, one `references/` set, `resourceBase`). Prefer B when you have many skills or want lazy loading.

```typescript
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SKILLS_ROOT = join(__dirname, '../skills')

export const name = 'dsh-my-plugin'

export type Config = Record<string, never>
export const Config = {}

/** Decode a single-line YAML scalar: plain, single-quoted, or double-quoted. */
function decodeScalar(raw: string): string | undefined {
  const value = raw.trim()
  if (value === '' || value === '|' || value === '>' || value === '|-' || value === '>-') return undefined
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value) as string } catch { return value.slice(1, -1) }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

/**
 * Parse the frontmatter keys we care about. Handles plain, quoted, and the
 * block scalars real skills use (`description: >` / `description: |-`). A
 * first-line-only parser silently turns a block description into the literal
 * string ">" or "|-", registering an empty description — strip the block
 * indicator and join the following indented lines instead.
 */
function parseFrontmatter(content: string) {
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
    // Block scalar: `key: >`, `key: |-`, `key: |`, `key: >-`
    if (/^[|>][-+]?$/.test(inline)) {
      const block: string[] = []
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s+\S/.test(lines[j]) || lines[j].trim() === '') block.push(lines[j].replace(/^\s+/, ''))
        else break
      }
      const joined = inline.startsWith('|') ? block.join('\n') : block.join(' ')
      fm[key] = joined.trim()
    } else {
      const value = decodeScalar(inline)
      if (value !== undefined) fm[key] = value
    }
  }
  return { fm, body: match[2].trim() }
}

/**
 * Register every skills/ subdirectory synchronously. Sync fs calls are what
 * make this safe: apply() returns only after every register() has run, so the
 * first catalog snapshot can never race the registration.
 */
export function apply(ctx: Context): void {
  let entries
  try {
    entries = readdirSync(SKILLS_ROOT, { withFileTypes: true })
  } catch {
    ctx.get('logger')?.warn?.(`[${name}] skills/ not found next to lib/`)
    return
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const skillDir = join(SKILLS_ROOT, entry.name)
    const skillPath = join(skillDir, 'SKILL.md')
    try {
      const parsed = parseFrontmatter(readFileSync(skillPath, 'utf-8'))
      if (!parsed?.fm.name) {
        ctx.get('logger')?.warn?.(`[${name}] ${entry.name}: missing frontmatter name`)
        continue
      }
      ctx.get('skills')?.register?.({
        name: parsed.fm.name,
        description: parsed.fm.description ?? '',
        whenToUse: parsed.fm.whenToUse,
        content: parsed.body,
        path: skillPath,
        provider: name,
        source: 'custom',
        // rule 2: always carry the skill directory so any relative asset
        // (references/, scripts/, examples/, themes/, custom dirs) resolves.
        resourceBase: { kind: 'directory', path: skillDir },
      })
    } catch (err) {
      ctx.get('logger')?.error?.(`[${name}] failed to register ${entry.name}`, err)
    }
  }
}

export default { name, apply }
```

Notes:

- `provider: name` — reference the exported constant, never a hardcoded string. A rename then propagates automatically instead of leaving stale provenance.
- `sort()` on directory entries keeps registration order stable across platforms.
- **`resourceBase` is carried unconditionally.** Any skill subdirectory — `references/`, `scripts/`, but also `examples/`, `themes/`, `canvas-fonts/`, or a language tree like `python/` — is only resolvable if `resourceBase` points at the skill directory. Leaving it off because a skill has no `references/`/`scripts/` is the most common silent breakage after migration.
- **The frontmatter parser must handle block scalars.** Real skills write `description: >` or `description: |-`; a first-line-only parser registers the literal string `">"`/`"|-"` as the description. `decodeScalar` + the block-scalar branch above cover plain, quoted, and folded/literal YAML.
- **Sync registration is the whole point of Route A.** The old async `registerAllSkills(ctx).catch(...)` pattern is a bug: the first catalog snapshot can run before the walk finishes, and the skill silently never appears. If you cannot go sync, use Route B — `registerProvider()` is synchronous and the registry awaits `list()`/`get()`.
- Wrap each skill's read in try/catch so one malformed skill logs and skips instead of taking down the plugin.

## .gitignore

```
node_modules/
lib/*.tsbuildinfo
```

Never commit `node_modules/`. Once tracked, it bloats every clone and makes `pnpm` installs in a fresh checkout behave unpredictably.

## .gitattributes

```
* text=auto eol=lf
*.png binary
*.jpg binary
```

Forces LF in the working tree on every platform. Without it, `core.autocrlf` on Windows rewrites checked-out files to CRLF, and any checksum comparison against an installed package (which keeps LF) reports differences that are purely line endings.
