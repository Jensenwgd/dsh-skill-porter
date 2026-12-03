# Verification & Debugging

Non-interactive verification first. It works in a plain shell, in CI, and inside a headless agent session where slash commands cannot be typed.

## Script Map

Two kinds of script live in `scripts/`. **Generic** scripts run unchanged against any ported plugin; **porter-only** scripts encode *this* repo's own layout contract and will mis-fire — or crash — on an unrelated skill. When you port a different skill, copy the generic ones; review or drop the porter-only ones.

| Script | Kind | Purpose | Exit code |
|---|---|---|---|
| `verify-migration.mjs <src> <dst>` | generic | byte-level integrity between two skill trees | 0 = zero diff |
| `verify-migration.mjs --precheck <src>` | generic | warn about migration-hostile patterns before migrating | always 0 |
| `verify-migration.mjs --diff <a> <b>` | generic | line-level diff, separates content from line endings | 0 = identical |
| `verify-migration.mjs --self` | generic | installed-package self check | 0 = healthy |
| `check-manifest.mjs` | generic | `dsh-plugin.json` shape against v0.15 | 0 = valid |
| `check-registration-sync.mjs` | generic | built entry registers synchronously (Route A shape) | 0 = synchronous |
| `test-register.mjs` | generic | headless mock-ctx registration test (counts skills in `skills/`) | 0 = all skills registered |
| `doctor.mjs` | generic (configurable) | runs the gates below; drop the porter-only rows for a non-porter plugin | 0 = healthy |
| `check-docs.mjs` | **porter-only** | pins *this* skill's doc claims (both routes, no disproven facts); hardcodes `skills/dsh-skill-porter` → **crashes on any other plugin** | 0 = correct |
| `check-skill-size.mjs` | **porter-only** | guards *this* skill's head/tail survivor-zone contract (expects `Base directory`/`Step 0`/registration rule in the head); a content skill like `brand-guidelines` **fails every head check as a false positive** | 0 = layout OK |

> **Why the split matters.** `doctor.mjs` calls `check-docs.mjs` and `check-skill-size.mjs`. If you scaffold a new plugin and copy `scripts/` verbatim, `doctor` will crash (`check-docs`) or report false failures (`check-skill-size`). Edit `doctor.mjs`'s `steps` array to keep only the gates that apply to your skill. The generic four — manifest, registration-sync, test-register, verify-self — are the trustworthy ones for any ported skill.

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
- [ ] skills listed by `/skills` **on the first session after install** (a late appearance means an async registration race)
- [ ] skill body shows the `Base directory for this skill: …` hint when loaded (Route B `resourceBase` reached the model)
- [ ] direct invocation `/skill-name` works
- [ ] TUI startup log free of registration errors

## Error Table

| Symptom | Cause | Fix |
|---|---|---|
| skills absent from `/skills` on first session | fire-and-forget async registration lost the race | register synchronously in `apply()` (Route B `registerProvider`, or Route A sync fs) |
| skills appear only after a restart or later call | same race, intermittent form | same fix — sync registration |
| skill listed, but model can't run `scripts/…` | no `resourceBase` in `get()`/`register()` | return `resourceBase: { kind: 'directory', path }` |
| `Base directory` hint missing from loaded skill | `resourceBase` not propagated | check `get()` return shape against `scaffolding.md` §Route B |
| duplicate skill entries in `/skills` | both routes registered the same name | pick one route per skill |
| skills absent, `apply()` runs | `list()` swallows errors / wrong directory resolved | log inside `list()`; verify `SKILLS_ROOT` against `import.meta.url` |
| plugin not loaded at all | `cordis.patch.yml` id/name mismatch | both must equal `package.json` name |
| `Module not found` on import | `outDir: "lib/types"` | set `outDir: "lib"` |
| skills missing from the installed package | not in `files` | add `skills` (and `scripts`) to `files` |
| `Property 'skills' does not exist on Context` | missing `inject` | add `export const inject = ['skills']` (Route B), or cast `ctx.get('skills')` (Route A) |
| `registerProvider is not a function` | mock ctx missing the provider surface | mock `ctx.skills.registerProvider`, not just `ctx.get` |
| DSH refuses to start | duplicate `config:` key in YAML | remove the duplicate; YAML forbids it |
| "repo newer than installed" but content looks same | CRLF vs LF | compare `sha256-norm` or run `--diff` |
| first-screen content missing at runtime | SKILL.md truncated at load | keep rules/paths in the first ~40 lines, push prose to `references/` |
| `/skill-name` "shouldn't exist" because `contributes.commands` is `[]` | misreading the manifest — the TUI synthesizes `/name` from the skill registry, not from `contributes.commands` | see §Slash Command Synthesis below |

## Slash Command Synthesis

`dsh-plugin.json`'s `contributes.commands` array lists commands a plugin **declares** up front (via the command service). It is **not** the source of `/skill-name`. A user-invocable skill becomes a slash command through the host, not the manifest:

- The TUI's skill-catalog adapter registers a command `{ name: skill.name }` for every skill whose `invocation.userInvocable` is true (`skill-catalog.js`), and invoking `/name` renders the SKILL.md body into the session as a `skill-invocation` user message.
- `skills.register()` **defaults `invocation` to `{ modelInvocable: true, userInvocable: true }`** when the field is omitted. So a bare Route A `register({ name, description, content, … })` — no `invocation` field — is directly invocable as `/name`.
- Therefore `contributes.commands: []` does **not** mean "no slash command". It only means the plugin declared none itself. The `/name` command still exists as long as the registered skill is user-invocable.

To make a skill **model-only** (not directly typeable as `/name`), pass `invocation: { modelInvocable: true, userInvocable: false }` to `register()` (Route A) or into the `get()` result (Route B). Otherwise assume `/name` works.

## Runtime Truncation

Long skill bodies are truncated when injected. This is normal budget behaviour, not a failure. Two consequences for authors:

- The **first ~40 lines** survive. They must carry: asset paths, the hard rules, and the checklist.
- The **last ~20 lines** also survive. Use them for a completion checklist.
- Everything between is expendable — that is precisely what belongs in `references/`.

`test-register.mjs` cannot detect this (it reads the file directly, untruncated). Guard it separately with a size assertion — see `lifecycle.md` §Size Gate.
