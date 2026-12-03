# Verification & Debugging

Non-interactive verification first. It works in a plain shell, in CI, and inside a headless agent session where slash commands cannot be typed.

## Script Map

| Script | Purpose | Exit code |
|---|---|---|
| `verify-migration.mjs <src> <dst>` | byte-level integrity between two skill trees | 0 = zero diff |
| `verify-migration.mjs --precheck <src>` | warn about migration-hostile patterns before migrating | always 0 |
| `verify-migration.mjs --diff <a> <b>` | line-level diff, separates content from line endings | 0 = identical |
| `verify-migration.mjs --self` | installed-package self check | 0 = healthy |
| `check-manifest.mjs` | `dsh-plugin.json` shape against v0.15 | 0 = valid |
| `check-docs.mjs` | skill text teaches the correct registration API | 0 = correct |
| `test-register.mjs` | headless mock-ctx registration test (Route A: counts skills in `skills/`) | 0 = all skills registered |
| `doctor.mjs` | assets + manifest + layout + docs + registration | 0 = healthy |

## Headless Registration Test — Route A

The highest-value check, because it exercises the real `apply()` path with no TUI and no human. Route A mock: capture `register()` calls and assert the full body arrived:

```javascript
// scripts/test-register.mjs (Route A)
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

plugin.apply(ctx)          // Route A apply() is synchronous — no waiting needed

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
  if (s.source !== 'custom') console.error(`WARN: source ${s.source} — 'custom' expected for plugin skills`)
}
console.log(`OK: ${registered.length} skills registered`)
```

## Headless Registration Test — Route B

For provider plugins, mock the full `ctx.skills` surface: capture the provider, call its `list()`/`get()` yourself, and assert catalog lightness, `resourceBase`, and that advertised relative resources actually exist on disk:

```javascript
// scripts/test-register.mjs (Route B)
import { pathToFileURL } from 'node:url'
import { join, dirname } from 'node:path'
import { stat } from 'node:fs/promises'

const plugin = await import(pathToFileURL(join(process.cwd(), 'lib/index.js')).href)

let provider = null
const ctx = {
  skills: {
    registerProvider: (factory) => { provider = factory() },
  },
  get: () => undefined,
}

plugin.apply(ctx)                       // must be synchronous
if (!provider) { console.error('FAIL: registerProvider never called'); process.exit(1) }
if (!provider.list || !provider.get) {
  console.error('FAIL: provider missing list()/get()'); process.exit(1)
}

// 1. Light catalog: summaries only, no bodies.
const candidates = await provider.list()
if (candidates.length === 0) { console.error('FAIL: list() empty'); process.exit(1) }
for (const c of candidates) {
  if (!c.name || !c.description) { console.error(`FAIL: summary incomplete for ${c.name}`); process.exit(1) }
  if ('content' in c) { console.error(`FAIL: ${c.name} catalog carries body — not progressive disclosure`); process.exit(1) }
  if (!c.locator) { console.error(`FAIL: ${c.name} has no locator`); process.exit(1) }
}

// 2. get() returns body + resourceBase.
for (const c of candidates) {
  const skill = await provider.get(c)
  if (!skill?.content) { console.error(`FAIL: get(${c.name}) returned no body`); process.exit(1) }
  if (skill.resourceBase?.kind !== 'directory') {
    console.error(`FAIL: ${c.name} resourceBase missing — relative paths won't resolve`); process.exit(1)
  }
  const base = skill.resourceBase.path
  // 3. Resource hints in the body must resolve against resourceBase.
  const refs = [...skill.content.matchAll(/(?:scripts|references)\/[\w./-]+/g)].map((m) => m[0])
  for (const ref of [...new Set(refs)]) {
    try { await stat(join(base, ref)) }
    catch { console.error(`FAIL: ${c.name} references ${ref} — not found under resourceBase`); process.exit(1) }
  }
}
console.log(`OK: ${candidates.length} skill(s), catalog light, resourceBase resolves`)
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
- [ ] `node scripts/check-docs.mjs` → skill text teaches the correct API
- [ ] `node scripts/test-register.mjs` → `apply()` registers what you expect
- [ ] `node scripts/verify-migration.mjs --self` → installed assets complete
- [ ] plugin listed by `/plugin list` in a session, status enabled
- [ ] skills listed by `/skill` **on the first session after install** (a late appearance means an async registration race)
- [ ] skill body shows the `Base directory for this skill: …` hint when loaded (Route B `resourceBase` reached the model)
- [ ] direct invocation `/skill-name` works
- [ ] TUI startup log free of registration errors

## Error Table

| Symptom | Cause | Fix |
|---|---|---|
| skills absent from `/skill` on first session | fire-and-forget async registration lost the race | register synchronously in `apply()` (Route B `registerProvider`, or Route A sync fs) |
| skills appear only after a restart or later call | same race, intermittent form | same fix — sync registration |
| skill listed, but model can't run `scripts/…` | no `resourceBase` in `get()`/`register()` | return `resourceBase: { kind: 'directory', path }` |
| `Base directory` hint missing from loaded skill | `resourceBase` not propagated | check `get()` return shape against `scaffolding.md` §Route B |
| duplicate skill entries in `/skill` | both routes registered the same name | pick one route per skill |
| skills absent, `apply()` runs | `list()` swallows errors / wrong directory resolved | log inside `list()`; verify `SKILLS_ROOT` against `import.meta.url` |
| plugin not loaded at all | `cordis.patch.yml` id/name mismatch | both must equal `package.json` name |
| `Module not found` on import | `outDir: "lib/types"` | set `outDir: "lib"` |
| skills missing from the installed package | not in `files` | add `skills` (and `scripts`) to `files` |
| `Property 'skills' does not exist on Context` | missing `inject` | add `export const inject = ['skills']` (Route B), or cast `ctx.get('skills')` (Route A) |
| `registerProvider is not a function` | mock ctx missing the provider surface | mock `ctx.skills.registerProvider`, not just `ctx.get` |
| DSH refuses to start | duplicate `config:` key in YAML | remove the duplicate; YAML forbids it |
| "repo newer than installed" but content looks same | CRLF vs LF | compare `sha256-norm` or run `--diff` |
| first-screen content missing at runtime | SKILL.md truncated at load | keep rules/paths in the first ~40 lines, push prose to `references/` |

## Runtime Truncation

Long skill bodies are truncated when injected. This is normal budget behaviour, not a failure. Two consequences for authors:

- The **first ~40 lines** survive. They must carry: asset paths, the hard rules, and the checklist.
- The **last ~20 lines** also survive. Use them for a completion checklist.
- Everything between is expendable — that is precisely what belongs in `references/`.

`test-register.mjs` cannot detect this (it reads the file directly, untruncated). Guard it separately with a size assertion — see `lifecycle.md` §Size Gate.
