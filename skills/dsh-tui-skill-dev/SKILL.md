---
name: dsh-tui-skill-dev
description: Complete guide for creating, migrating, debugging, and publishing dsh-TUI plugins. Covers full lifecycle: creation, migration from Core DSH, debugging, testing, publishing, and maintenance. This skill itself was created using this same methodology.
---

<HARD-GATE>
This skill is for **developing dsh-TUI plugins**. It covers creation, migration from Core DSH, debugging, testing, publishing, maintenance, and uninstall. Use it whenever you work with dsh-TUI plugins.
</HARD-GATE>

## Assets & Step 0

Base directory: `node_modules/dsh-tui-skill-dev/skills/dsh-tui-skill-dev/`
Full guide:     `<base>/SKILL.md` — this file; may be truncated at runtime, read it with file tools
References:     `<base>/references/` — `scaffolding.md`, `registration.md`, `verification.md`, `lifecycle.md`
Scripts:        `node_modules/dsh-tui-skill-dev/scripts/` — `verify-migration.mjs`, `check-manifest.mjs`, `test-register.mjs`, `doctor.mjs`

**Step 0 (mandatory):** before acting, `ls` the scripts/ and references/ dirs above to inventory what is installed. Never `git clone` to find assets that are already in the package.

## Golden Rule

dsh-TUI registers static skills with `ctx.get('skills')?.register?.({ ... })`.
**Never** use `ctx.skills.registerProvider()` unless you need dynamic discovery.

| Core DSH (Desktop/Web) | dsh-TUI |
|---|---|
| `ctx.skills.registerProvider({ list, get })` | `ctx.get('skills')?.register?.({ ... })` |
| dynamic `list()` / `get()` | static, pre-loaded at startup |
| Host `skill-filesystem` visible | shadowed by Preset scope → only bundled `skills/` works |

## Top Pitfalls

| Pitfall | Symptom | Fix |
|---|---|---|
| `registerProvider()` in TUI | skills invisible | `ctx.get('skills')?.register?.()` |
| relying on Host `skill-filesystem` | skills invisible | bundle `skills/` inside the plugin |
| `outDir: "lib/types"` | module not found | `outDir: "lib"` |
| `skills` missing from `files` | skills not shipped | add to `files` whitelist |
| duplicate `config:` key in YAML | DSH won't start | YAML forbids duplicate keys |
| CRLF vs LF hash mismatch | false "stale snapshot" verdict | compare `sha256-norm`, or use `--diff` |

## Verification (mandatory)

```bash
node scripts/verify-migration.mjs <src-skills> <dst-skills>   # exit 0 = zero diff
node scripts/verify-migration.mjs --precheck <src-skills>     # warnings only, never blocks
node scripts/verify-migration.mjs --diff <a> <b>              # line diff; separates content vs line-ending
node scripts/verify-migration.mjs --self                      # installed-package sanity check
node scripts/check-manifest.mjs                               # dsh-plugin.json shape
node scripts/test-register.mjs                                # headless mock-ctx registration
node scripts/doctor.mjs                                       # assets + manifest + normalized compare
```

Zero diff is a **hard gate**: never declare a migration complete without exit 0.

---

## 1. Lifecycle At A Glance

| Stage | Action | Command |
|---|---|---|
| 1. Create | scaffold from templates | see `references/scaffolding.md` |
| 2. Migrate | copy skills, rewrite registration | see `references/registration.md` |
| 3. Build | compile TypeScript | `pnpm build` |
| 4. Install | add to a profile | `dsh plugin --profile <p> add <spec>` |
| 5. Verify | integrity + registration + manifest | §Verification above |
| 6. Maintain | edit skills, rebuild, reinstall | see `references/lifecycle.md` |
| 7. Uninstall | clean removal | `dsh plugin --profile <p> remove <name>` |

Full detail: `references/lifecycle.md`.

## 2. Creating a Plugin

Scaffold is four files plus `src/` and `skills/`. A plugin may ship **one or many** skills.

```
my-plugin/
├── package.json          # name, files whitelist, dsh.bundle.patch
├── cordis.patch.yml      # insert: { id, name }
├── dsh-plugin.json       # manifest v0.15
├── tsconfig.json         # outDir: "lib"  (never lib/types)
├── src/index.ts          # apply(ctx) → ctx.get('skills')?.register?.()
├── skills/
│   ├── skill-one/SKILL.md
│   └── skill-two/SKILL.md
├── scripts/              # verify-migration / check-manifest / test-register
├── pnpm-lock.yaml
└── .gitignore            # node_modules/
```

Complete templates with every required field: `references/scaffolding.md`.

Two rules that bite people:

- `files` must list **everything shipped**, including `skills`, `scripts`, `lib`. Missing entries silently drop assets at pack time.
- TypeScript `provider` field should reference the `name` constant (`provider: name`), not a hardcoded string — otherwise a rename silently breaks provenance.

## 3. Migrating from Core DSH

Difference table and full step list: `references/registration.md`.

The short version:

1. Copy skills into the new plugin's `skills/` directory — byte-identical, no edits.
2. Replace `registerProvider()` with `ctx.get('skills')?.register?.()`.
3. Update `package.json` name/entry/exports/`files`.
4. Update `cordis.patch.yml` id and name (both must match).
5. Update `dsh-plugin.json` id and entry.
6. `outDir: "lib"`.
7. Run `--precheck`, migrate, then integrity-check for zero diff.

**Source preference:** if DSH-core already ships a platform-adapted version of the skill you are migrating, take **that** as the source rather than the upstream original — the adaptation layer comes along for free. Fall back to upstream only when no adapted version exists.

## 4. Debugging

Non-interactive first (works in any shell or headless agent session):

```bash
node scripts/test-register.mjs     # asserts what apply() actually registers
node scripts/doctor.mjs            # assets, manifest, normalized content compare
```

Interactive (inside a running TUI session):

```
/plugin list     # plugin present and enabled?
/skill           # skill listed?
/skill-name      # direct invocation
```

Checklist and error table: `references/verification.md`.

## 5. Testing

Local loop, cross-platform:

```bash
pnpm build
dsh plugin --profile dsh-tui remove my-plugin 2>/dev/null || true
dsh plugin --profile dsh-tui add "file:$(pwd)"
node scripts/test-register.mjs
```

Windows (PowerShell equivalents) and a `dev.ps1` sample: `references/lifecycle.md` §Windows.

## 6. Publishing

Checklist, ordering, and CI notes: `references/lifecycle.md` §Publish.

Minimum gate:

- [ ] `node scripts/check-manifest.mjs` passes
- [ ] `pnpm build` succeeds
- [ ] `node scripts/test-register.mjs` passes
- [ ] `node scripts/verify-migration.mjs --self` passes
- [ ] `npm pack --dry-run` lists every asset you expect
- [ ] `lib/` committed so consumers can run without a build step

## 7. Skill File Format

```markdown
---
name: skill-name
description: One-line description for the /skill picker
whenToUse: Optional trigger guidance
---

# Skill body
```

| Field | Required | Notes |
|---|---|---|
| `name` | yes | kebab-case, matches the directory name |
| `description` | yes | shown in `/skill` |
| `whenToUse` | no | extra trigger guidance for the model |

**Size matters.** Long SKILL.md bodies are truncated at load time. Put the rules, paths, and checklists in the first ~40 lines; push prose and deep detail into `references/`.

## 8. Reference Index

| File | Read it when |
|---|---|
| `references/scaffolding.md` | creating a plugin / need exact file templates |
| `references/registration.md` | writing `apply()`, multi-skill iteration, Core→TUI API mapping |
| `references/verification.md` | integrity checks, headless tests, debug tables |
| `references/lifecycle.md` | install/maintain/uninstall, publish checklist, Windows notes |

---

## Completion Checklist

- [ ] `files` whitelist covers `lib`, `skills`, `scripts`, and any `references`
- [ ] `cordis.patch.yml` id and name both match `package.json` name
- [ ] `dsh-plugin.json` id and entry match
- [ ] `tsconfig.json` has `outDir: "lib"`
- [ ] registration uses `ctx.get('skills')?.register?.()`
- [ ] `node scripts/verify-migration.mjs <src> <dst>` exits 0
- [ ] `node scripts/check-manifest.mjs` passes
- [ ] `node scripts/test-register.mjs` passes
- [ ] `node scripts/verify-migration.mjs --self` passes
- [ ] installed package actually lists the skill in `/skill`

---

*Attribution: patterns distilled from migrating [obra/superpowers](https://github.com/obra/superpowers) v7.0.2 (MIT, © 2025 Jesse Vincent) to dsh-TUI.*
