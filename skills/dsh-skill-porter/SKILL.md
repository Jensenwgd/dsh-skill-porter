---
name: dsh-skill-porter
description: Package any skill as a DSH plugin. Use when a skill is not a DSH plugin (no dsh-plugin.json / cordis.patch.yml), from DSH Core, other ecosystem, or your own creation.
---
<HARD-GATE>
**DSH host does not auto-discover skills.** A skill can only reach the registry by being registered from a plugin. This skill covers the whole job: take a skill you have (e.g. from DSH Core), package it as a DSH plugin, register it correctly, verify it, and publish it if you want others to install it.

**Current verification:** tested on dsh-TUI `0.20.2` / DSH Core `0.2.2-rc.5`. Other DSH hosts (desktop, web, etc.) are not yet tested — verify before shipping there.
</HARD-GATE>

**Version anchor:** verified against dsh-TUI `0.20.2` / DSH Core `0.2.2-rc.5`. DSH-TUI ships near-daily; if you upgrade the host, re-run `pnpm verify` and re-check the SKILL.md rules below against the new preset before shipping.

## Assets & Step 0
Base directory: `node_modules/dsh-skill-porter/skills/dsh-skill-porter/`
Full guide: `<base>/SKILL.md` — may be truncated at runtime, read with file tools
References: `<base>/references/` — `scaffolding.md`, `registration.md`, `verification.md`, `lifecycle.md`
Scripts: `node_modules/dsh-skill-porter/scripts/` — `verify-migration.mjs`, `check-manifest.mjs`, `check-docs.mjs`, `test-register.mjs`, `doctor.mjs`, `check-skill-size.mjs`, `check-registration-sync.mjs`
> Paths above are the pnpm default install location; your actual location may differ by profile or install method — `ls` to confirm before referencing them.
**Step 0 (mandatory):** `ls` the scripts/ and references/ dirs above to inventory what is installed. Never `git clone` for assets already in the package.

## Golden Rule
`ctx.skills` exposes **both** entry points on DSH hosts — same registry, two shapes:
- **Route A** `ctx.get('skills')?.register?.(oneSkill)` — few pure-doc skills, bodies preloaded.
- **Route B** `ctx.skills.registerProvider({ list, get })` — many skills, or skills with `scripts/` / `references/`.

Four rules hold on both routes:
1. **Register synchronously inside `apply()`.** No `readFile(...).then(register)`, no `walk().catch()`. The first catalog snapshot can run before an async walk finishes, so the skill silently never appears.
2. **Carry `resourceBase: { kind: 'directory', path }`** whenever the skill body references relative paths. Both `register()` and `get()` accept it.
3. **`source: 'custom'`** for plugin-supplied skills. `'bundled'` means "shipped with DSH itself" and misranks your catalog.
4. **Never stack both routes for the same skill.** Two registrations create duplicate or shadowed entries.

Layers are host + per-scope; only a **same-name** entry in a nearer scope wins. Note: some DSH hosts disable auto-discovery of user-level skill dirs (`~/.dsh/skills`, `~/.agents/skills`, project `.agents/skills`) — a skill has to reach the registry through a plugin (Route A/B) to be visible. The same-name precedence only matters once entries exist.

## Which Route
| Signal | Route |
|---|---|
| 1–3 skills, Markdown only | A |
| any skill has `scripts/`, `references/`, assets | B |
| 10+ skills, or token budget matters | B |
| porting a DSH-core plugin that already calls `registerProvider` | keep B |

> **例外**：Route A 也可以带 `references/` / `scripts/`，只要在 `register()` 里传 `resourceBase`，相对路径就能解析（本仓库即为该例外）。多技能或懒加载仍优先 B。
>
> **Route A + `resourceBase` variant.** Route A (`register()`) can also serve a
> few skills that carry `references/`/`scripts/`, by passing `resourceBase` on
> the `register()` call so relative paths resolve against the skill directory.
> This repo ships exactly that as its minimal Route A example (single skill,
> one `references/` set, `resourceBase` on the `register()` call). Prefer B
> when you have many skills or want lazy loading.

## Top Pitfalls
| Pitfall | Symptom | Fix |
|---|---|---|
| fire-and-forget registration (`readFile().then()`, `walk().catch()`) | skill missing on first session; appears late or never | register synchronously; Route A uses `readFileSync`, Route B `registerProvider` |
| resources referenced, no `resourceBase` | model cannot resolve `scripts/` / `references/` | pass the skill directory as `resourceBase` |
| `source: 'bundled'` on a plugin | wrong provenance / catalog ranking | `source: 'custom'` |
| `register()` + `registerProvider()` both | duplicate or shadowed skills | pick one route |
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
node scripts/check-registration-sync.mjs               # sync registration gate (rule 1)
node scripts/test-register.mjs                         # headless mock-ctx registration
node scripts/doctor.mjs                                # runs the gates below
```
Zero diff is a **hard gate**: never declare migration complete without exit 0.

**Generic vs porter-only scripts.** `check-manifest`, `check-registration-sync`, `test-register`, `verify-migration --self`, and `verify-migration` are generic — they run on any ported plugin. `check-docs.mjs` and `check-skill-size.mjs` are **porter-only**: they encode this skill's own doc claims and survivor-zone layout, hardcode `skills/dsh-skill-porter`, and will crash or false-fail on another skill. When you port a different skill, edit `doctor.mjs`'s `steps` to drop them (or replace with your own equivalent). See `references/verification.md` §Script Map.

---

## 1. Lifecycle At A Glance
| Stage | Action | Reference |
|---|---|---|
| 1. Create | scaffold from templates | `references/scaffolding.md` |
| 2. Migrate | copy skills, choose route, rewrite registration | `references/registration.md` |
| 3. Build | compile TypeScript | `pnpm build` |
| 4. Install | add to a profile | `dsh plugin --profile <p> add <spec>` |
| 5. Verify | integrity + registration + manifest | `references/verification.md` |
| 6. Maintain | edit skills, rebuild, reinstall | `references/lifecycle.md` |
| 7. Uninstall | clean removal | `dsh plugin --profile <p> remove <name>` |

## 2. Creating a Plugin
Plugin may ship **one or many** skills. Complete templates: `references/scaffolding.md`.
Two rules:
- `files` must list **everything shipped** (`skills`, `scripts`, `lib`). Missing entries silently drop assets.
- `provider` field: reference `name` constant (`provider: name`), not a hardcoded string.

`export const inject = ['skills']` is **optional**: `ctx.get('skills')` works without it; the export only gives you typed `ctx.skills` via `@deepseek-ai/dsh-skill`. Route A needs optional chaining / a cast either way.

## 3. Migrating from DSH core
Full steps: `references/registration.md`.
Short version:
1. Copy skills into `skills/` — byte-identical, no edits.
2. Decide the route by shape, **not** by "Core vs TUI". Both APIs exist in both hosts.
3. Route B → keep `registerProvider({ list, get })`, make it synchronous, return `resourceBase` from `get()`.
4. Route A → walk `skills/` with `readdirSync` + `readFileSync` and call `register()` per skill.
5. Update `package.json` name/entry/exports/`files`, `cordis.patch.yml` id+name, `dsh-plugin.json` id+entry.
6. `outDir: "lib"`.
7. `--precheck`, migrate, integrity-check for zero diff.
**Source preference:** if DSH core ships adapted version, use **that** — adaptation free. Fall back to upstream only when none exists.

## 4. Debugging
Non-interactive (any shell / headless):
```bash
node scripts/test-register.mjs     # asserts what apply() registers
node scripts/doctor.mjs            # full health check
```
Interactive (running TUI):
```
/plugin list     # plugin present and enabled?
/skills          # skill listed?
/skill-name      # direct invocation
```
`/skill-name` works without declaring anything: the TUI synthesizes a `/name`
command for every skill whose `invocation.userInvocable` is true, and injecting
the rendered SKILL.md body on invocation. `skills.register()` **defaults to
`userInvocable: true`** when `invocation` is omitted, so a Route A `register()`
call with no `invocation` field is directly invocable. Do not read
`contributes.commands: []` in `dsh-plugin.json` as "no slash command" — that
array only covers commands the plugin declares up front, not the ones the TUI
synthesizes from the skill registry.

Checklist and error table: `references/verification.md`.

## 5. Testing
Local loop, cross-platform:
```bash
pnpm build
dsh plugin --profile <你的-profile> remove my-plugin 2>/dev/null || true
dsh plugin --profile <你的-profile> add "file:$(pwd)"
node scripts/test-register.mjs
```
Windows (PowerShell) and `dev.ps1`: `references/lifecycle.md` §Windows.

## 6. Publishing
Checklist, ordering, CI notes: `references/lifecycle.md` §Publish.
Minimum gate:
- [ ] `check-manifest.mjs` passes
- [ ] `check-registration-sync.mjs` passes
- [ ] `pnpm build` succeeds
- [ ] `test-register.mjs` passes
- [ ] `verify-migration.mjs --self` passes
- [ ] `npm pack --dry-run` lists every asset
- [ ] `lib/` committed for no-build consumers
- [ ] porter-only gates (`check-docs`, `check-skill-size`) dropped or replaced for non-porter skills

## 7. Skill File Format
```markdown
---
name: skill-name
description: One-line description for the /skills picker
whenToUse: Optional trigger guidance
---
# Skill body
```
| Field | Required | Notes |
|---|---|---|
| `name` | yes | kebab-case, matches directory name |
| `description` | yes | shown in `/skills` |
| `whenToUse` | no | extra trigger guidance |
**Size matters.** Long SKILL.md truncated at load. Rules, paths, checklists in first ~40 lines; prose to `references/`.

---

## Reference Index
| File | Read it when |
|---|---|
| `references/scaffolding.md` | creating a plugin / need exact templates for both routes |
| `references/registration.md` | choosing A vs B, writing `apply()`, `resourceBase`, Core→TUI mapping |
| `references/verification.md` | integrity checks, headless tests for both routes, debug tables |
| `references/lifecycle.md` | install/maintain/uninstall, publish checklist, Windows notes |

---

## Completion Checklist
- [ ] `files` whitelist covers `lib`, `skills`, `scripts`, and any `references`
- [ ] `cordis.patch.yml` id and name both match `package.json` name
- [ ] `dsh-plugin.json` id and entry match
- [ ] `tsconfig.json` has `outDir: "lib"`
- [ ] registration is synchronous inside `apply()` (no `.then()` / fire-and-forget walk)
- [ ] route chosen by skill shape; only one route used per skill
- [ ] `resourceBase` supplied for every skill with relative resources
- [ ] `source: 'custom'` on plugin-supplied skills
- [ ] `verify-migration.mjs <src> <dst>` exits 0
- [ ] `check-manifest.mjs` and `check-docs.mjs` pass
- [ ] `test-register.mjs` passes
- [ ] `verify-migration.mjs --self` passes
- [ ] installed package lists the skill in `/skills`
