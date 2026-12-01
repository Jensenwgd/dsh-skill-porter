# Verification & Debugging

Non-interactive verification first. It works in a plain shell, in CI, and inside a headless agent session where slash commands cannot be typed.

## Script Map

| Script | Purpose | Exit code |
|---|---|---|
| `verify-migration.mjs <src> <dst>` | byte-level integrity between two skill trees | 0 = zero diff |
| `verify-migration.mjs --precheck <src>` | warn about TUI-hostile patterns before migrating | always 0 |
| `verify-migration.mjs --diff <a> <b>` | line-level diff, separates content from line endings | 0 = identical |
| `verify-migration.mjs --self` | installed-package self check | 0 = healthy |
| `check-manifest.mjs` | `dsh-plugin.json` shape against v0.15 | 0 = valid |
| `test-register.mjs` | headless mock-ctx registration test | 0 = all skills registered |
| `doctor.mjs` | assets + manifest + normalized comparison | 0 = healthy |

## Headless Registration Test

The highest-value check, because it exercises the real `apply()` path with no TUI and no human:

```javascript
// scripts/test-register.mjs
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const plugin = await import(pathToFileURL(join(process.cwd(), 'lib/index.js')).href)

const registered = []
const warnings = []
const ctx = {
  get: (key) => {
    if (key === 'skills') return { register: (s) => registered.push(s) }
    if (key === 'logger') return {
      warn: (...a) => warnings.push(a.join(' ')),
      error: (...a) => { throw new Error('logger.error: ' + a.join(' ')) },
    }
    return undefined
  },
}

await plugin.apply(ctx)

// Assert against what the plugin claims to ship.
const expected = /* number, or the exact set of names */
if (registered.length !== expected) {
  console.error(`FAIL: registered ${registered.length}, expected ${expected}`)
  process.exit(1)
}
for (const s of registered) {
  if (!s.name || !s.content || !s.description) {
    console.error(`FAIL: incomplete skill ${JSON.stringify(Object.keys(s))}`)
    process.exit(1)
  }
  if (s.provider !== plugin.name) {
    console.error(`FAIL: provider ${s.provider} != ${plugin.name}`)
    process.exit(1)
  }
}
console.log(`OK: ${registered.length} skills registered`)
```

Adapt `expected` to your plugin. For a migration of N skills, assert exactly N and compare the name set — that catches both "one skill silently failed to parse" and "an extra file got picked up".

## Integrity Check

```bash
node scripts/verify-migration.mjs <source-skills-dir> <migrated-skills-dir>
```

Passes only when every file matches by name and SHA256, with no extras and no omissions. Exit 0 is a **hard gate** — never declare a migration complete without it.

## Line Endings — The Windows Trap

Same content, different bytes:

```
verify-migration.mjs   LF: 4878 bytes   CRLF: 5030 bytes   (152 CR)
check-manifest.mjs     LF: 5845 bytes   CRLF: 5992 bytes   (147 CR)
```

A `git clone` on Windows with default `core.autocrlf` produces CRLF; a `pnpm` install keeps LF. Comparing raw SHA256 across those two sources reports a difference that is purely line endings, and it is easy to misread that as "the repo is newer than the installed snapshot".

Defences, in order of strength:

1. `.gitattributes` with `* text=auto eol=lf` — eliminates the divergence at the source.
2. `--diff <a> <b>` — prints a line-level diff. Identical output means the difference is bytes-only.
3. `sha256-norm` — hash after normalizing CRLF→LF. Compare that column, not the raw one, when comparing across install channels.

## Debug Checklist

Run in this order; stop at the first failure.

- [ ] `node scripts/check-manifest.mjs` → manifest shape valid
- [ ] `node scripts/test-register.mjs` → `apply()` registers what you expect
- [ ] `node scripts/verify-migration.mjs --self` → installed assets complete
- [ ] plugin listed by `/plugin list` in a session, status enabled
- [ ] skills listed by `/skill`
- [ ] direct invocation `/skill-name` works
- [ ] TUI startup log free of registration errors

## Error Table

| Symptom | Cause | Fix |
|---|---|---|
| skills absent from `/skill` | `register()` never called | call it in `apply()` |
| skills absent, `apply()` runs | Host `skill-filesystem` assumed | bundle `skills/` in the plugin; Preset scope shadows Host |
| plugin not loaded at all | `cordis.patch.yml` id/name mismatch | both must equal `package.json` name |
| `Module not found` on import | `outDir: "lib/types"` | set `outDir: "lib"` |
| skills missing from the installed package | not in `files` | add `skills` (and `scripts`) to `files` |
| `Property 'skills' does not exist on Context` | missing types | `ctx.get('skills')` is untyped; cast or import `SkillRegistry` from `@deepseek-ai/dsh-skill` |
| `registerProvider is not a function` | Core DSH API in TUI | use `ctx.get('skills')?.register?.()` |
| DSH refuses to start | duplicate `config:` key in YAML | remove the duplicate; YAML forbids it |
| "repo newer than installed" but content looks same | CRLF vs LF | compare `sha256-norm` or run `--diff` |
| first-screen content missing at runtime | SKILL.md truncated at load | keep rules/paths in the first ~40 lines, push prose to `references/` |

## Runtime Truncation

Long skill bodies are truncated when injected. This is normal budget behaviour, not a failure. Two consequences for authors:

- The **first ~40 lines** survive. They must carry: asset paths, the hard rules, and the checklist.
- The **last ~20 lines** also survive. Use them for a completion checklist.
- Everything between is expendable — that is precisely what belongs in `references/`.

`test-register.mjs` cannot detect this (it reads the file directly, untruncated). Guard it separately with a size assertion — see `lifecycle.md` §Size Gate.
