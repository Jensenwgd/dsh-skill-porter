---
name: dsh-tui-skill-dev
description: Complete guide for creating, migrating, debugging, testing, and publishing dsh-TUI skills.
---
<HARD-GATE>
This skill is for **developing dsh-TUI skills**. Covers creation, migration from DSH core, debugging, testing, publishing, maintenance, and uninstall.
</HARD-GATE>

## Assets & Step 0
Base directory: `node_modules/dsh-tui-skill-dev/skills/dsh-tui-skill-dev/`
Full guide: `<base>/SKILL.md` — may be truncated at runtime, read with file tools
References: `<base>/references/` — `scaffolding.md`, `registration.md`, `verification.md`, `lifecycle.md`
Scripts: `node_modules/dsh-tui-skill-dev/scripts/` — `verify-migration.mjs`, `check-manifest.mjs`, `test-register.mjs`, `doctor.mjs`, `check-skill-size.mjs`
**Step 0 (mandatory):** `ls` the scripts/ and references/ dirs above to inventory what is installed. Never `git clone` for assets already in the package.

## Golden Rule
dsh-TUI registers static skills with `ctx.get('skills')?.register?.({ ... })`.
**Never** use `ctx.skills.registerProvider()` unless you need dynamic discovery.
DSH core vs dsh-TUI:
- `ctx.skills.registerProvider({ list, get })` → `ctx.get('skills')?.register?.({ ... })`
- dynamic `list()` / `get()` → static, pre-loaded at startup
- Host `skill-filesystem` visible → shadowed by Preset scope → only bundled `skills/` works

## Top Pitfalls
| Pitfall | Symptom | Fix |
|---|---|---|
| `registerProvider()` in TUI | skills invisible | `ctx.get('skills')?.register?.()` |
| relying on Host `skill-filesystem` | skills invisible | bundle `skills/` inside the plugin |
| `outDir: "lib/types"` | module not found | `outDir: "lib"` |
| `skills` missing from `files` | skills not shipped | add to `files` whitelist |
| duplicate `config:` key in YAML | DSH won't start | YAML forbids duplicate keys |
| CRLF vs LF hash mismatch | false "stale snapshot" verdict | compare `sha256-norm`, or use `--diff` |

## Verification (hard gates)
```bash
node scripts/verify-migration.mjs <src> <dst>   # exit 0 = zero diff
node scripts/verify-migration.mjs --precheck <src>     # warnings only
node scripts/verify-migration.mjs --diff <a> <b>       # line diff; content vs line-ending
node scripts/verify-migration.mjs --self               # installed-package sanity
node scripts/check-manifest.mjs                        # dsh-plugin.json shape
node scripts/test-register.mjs                         # headless mock-ctx registration
node scripts/doctor.mjs                                # assets + manifest + normalized compare
```
Zero diff is a **hard gate**: never declare migration complete without exit 0.

---

## 1. Lifecycle At A Glance
| Stage | Action | Reference |
|---|---|---|
| 1. Create | scaffold from templates | `references/scaffolding.md` |
| 2. Migrate | copy skills, rewrite registration | `references/registration.md` |
| 3. Build | compile TypeScript | `pnpm build` |
| 4. Install | add to a profile | `dsh plugin --profile <p> add <spec>` |
| 5. Verify | integrity + registration + manifest | `references/verification.md` |
| 6. Maintain | edit skills, rebuild, reinstall | `references/lifecycle.md` |
| 7. Uninstall | clean removal | `dsh plugin --profile <p> remove <name>` |

## 2. Creating a Plugin
Plugin may ship **one or many** skills; `src/index.ts` iterates the directory. Complete templates: `references/scaffolding.md`.
Two rules:
- `files` must list **everything shipped** (`skills`, `scripts`, `lib`). Missing entries silently drop assets.
- `provider` field: reference `name` constant (`provider: name`), not hardcoded string.

## 3. Migrating from DSH core
Full steps: `references/registration.md`.
Short version:
1. Copy skills into `skills/` — byte-identical, no edits.
2. Replace `registerProvider()` with `ctx.get('skills')?.register?.()`.
3. Update `package.json` name/entry/exports/`files`.
4. Update `cordis.patch.yml` id and name (both must match).
5. Update `dsh-plugin.json` id and entry.
6. `outDir: "lib"`.
7. Run `--precheck`, migrate, integrity-check for zero diff.
**Source preference:** if DSH core ships adapted version, use **that** — adaptation free. Fall back to upstream only when none exists.

## 4. Debugging
Non-interactive (any shell / headless):
```bash
node scripts/test-register.mjs     # asserts what apply() registers
node scripts/doctor.mjs            # assets + manifest + normalized compare
```
Interactive (running TUI):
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
Windows (PowerShell) and `dev.ps1`: `references/lifecycle.md` §Windows.

## 6. Publishing
Checklist, ordering, CI notes: `references/lifecycle.md` §Publish.
Minimum gate:
- [ ] `check-manifest.mjs` passes
- [ ] `pnpm build` succeeds
- [ ] `test-register.mjs` passes
- [ ] `verify-migration.mjs --self` passes
- [ ] `npm pack --dry-run` lists every asset
- [ ] `lib/` committed for no-build consumers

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
| `name` | yes | kebab-case, matches directory name |
| `description` | yes | shown in `/skill` |
| `whenToUse` | no | extra trigger guidance |
**Size matters.** Long SKILL.md truncated at load. Rules, paths, checklists in first ~40 lines; prose to `references/`.

---

## Reference Index
| File | Read it when |
|---|---|
| `references/scaffolding.md` | creating a plugin / need exact file templates |
| `references/registration.md` | writing `apply()`, multi-skill iteration, DSH core→TUI API mapping |
| `references/verification.md` | integrity checks, headless tests, debug tables |
| `references/lifecycle.md` | install/maintain/uninstall, publish checklist, Windows notes |

---

## Completion Checklist
- [ ] `files` whitelist covers `lib`, `skills`, `scripts`, and any `references`
- [ ] `cordis.patch.yml` id and name both match `package.json` name
- [ ] `dsh-plugin.json` id and entry match
- [ ] `tsconfig.json` has `outDir: "lib"`
- [ ] registration uses `ctx.get('skills')?.register?.()`
- [ ] `verify-migration.mjs <src> <dst>` exits 0
- [ ] `check-manifest.mjs` passes
- [ ] `test-register.mjs` passes
- [ ] `verify-migration.mjs --self` passes
- [ ] installed package lists the skill in `/skill`