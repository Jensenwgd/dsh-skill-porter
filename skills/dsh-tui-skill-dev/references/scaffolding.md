# Scaffolding Templates

Complete file templates for a dsh-TUI plugin. Copy verbatim, then rename.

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

A plugin may ship one skill or many. The structure is identical; `src/index.ts` iterates the directory, so adding a skill directory is enough.

## package.json

```json
{
  "name": "dsh-tui-my-plugin",
  "version": "0.1.0",
  "description": "What this plugin contributes.",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/<you>/dsh-tui-my-plugin.git"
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
  "dsh": {
    "bundle": {
      "patch": "./cordis.patch.yml"
    }
  },
  "engines": {
    "node": "^22.19 || >=24"
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "check": "node scripts/check-manifest.mjs",
    "self": "node scripts/verify-migration.mjs --self"
  },
  "license": "MIT",
  "dependencies": {},
  "peerDependencies": {
    "@deepseek-ai/cordis": "^4.0.1",
    "@deepseek-ai/dsh-skill": "0.2.2-rc.5"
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
# dsh-tui-my-plugin: what this plugin contributes
- insert:
    - id: dsh-tui-my-plugin
      name: dsh-tui-my-plugin
```

Both `id` and `name` must match `package.json`'s `name`. A mismatch means the patch inserts a row pointing at a package that does not exist, and the plugin silently fails to load.

## dsh-plugin.json

```json
{
  "$schema": "https://dsh.community/schemas/dsh-plugin-0.15.json",
  "id": "dsh-tui-my-plugin",
  "name": "My Plugin",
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
  "subscriptions": [],
  "license": "MIT"
}
```

`id` and `facets.host.entry` must agree with `package.json`. `check-manifest.mjs` asserts this shape.

## tsconfig.json

```json
{
  "compilerOptions": {
    "target": "es2024",
    "module": "esnext",
    "moduleResolution": "bundler",
    "lib": ["ES2024"],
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

## src/index.ts

```typescript
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SKILLS_ROOT = join(__dirname, '../skills')

export const name = 'dsh-tui-my-plugin'

interface ParsedSkill {
  name: string
  description: string
  whenToUse?: string
  body: string
}

/**
 * Parse YAML frontmatter. Uses a regex rather than indexOf(':') so that
 * colons inside values survive ("description: Use when X: do Y").
 */
function parseFrontmatter(content: string): ParsedSkill | null {
  const match = content.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/)
  if (!match) return null
  const fm: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^(\w+):\s*(.*)$/)
    if (m) fm[m[1]] = m[2].trim()
  }
  return {
    name: fm.name ?? '',
    description: fm.description ?? '',
    whenToUse: fm.whenToUse,
    body: match[2].trim(),
  }
}

async function registerAllSkills(ctx: Context): Promise<void> {
  const entries = await readdir(SKILLS_ROOT, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const skillPath = join(SKILLS_ROOT, entry.name, 'SKILL.md')
    try {
      const content = await readFile(skillPath, 'utf-8')
      const parsed = parseFrontmatter(content)
      if (!parsed?.name) {
        ctx.get('logger')?.warn?.(`[${name}] ${entry.name}: missing frontmatter name`)
        continue
      }
      ctx.get('skills')?.register?.({
        name: parsed.name,
        description: parsed.description,
        whenToUse: parsed.whenToUse,
        content: parsed.body,
        path: skillPath,
        provider: name,
        source: 'bundled',
      })
    } catch (err) {
      ctx.get('logger')?.error?.(`[${name}] failed to register ${entry.name}`, err)
    }
  }
}

export function apply(ctx: Context): void {
  registerAllSkills(ctx).catch((err) => {
    ctx.get('logger')?.error?.(`[${name}] registration failed`, err)
  })
}

export const Config = {}

export default { name, apply }
```

Notes:

- `provider: name` — reference the exported constant, never a hardcoded string. A rename then propagates automatically instead of leaving stale provenance.
- `sort()` on directory entries keeps registration order stable across platforms.
- Wrapping `registerAllSkills` in `.catch()` keeps one malformed skill from taking down the whole plugin.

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
