# Lifecycle: Install, Maintain, Uninstall

## Install

```bash
# from a git remote (recommended for consumers)
dsh plugin --profile <你的-profile> add https://github.com/<you>/dsh-tui-my-plugin.git

# from a local checkout (development)
dsh plugin --profile <你的-profile> add "file:../my-plugin"
```

`dsh plugin` forwards its arguments to `pnpm` inside the profile directory. A bare `https://github.com/...` URL is resolved as a git dependency and fetched as a tarball; the `git+` prefix is also accepted.

Then confirm the skill appears in `/skill`. A **newly installed** plugin hot-loads: the running host's admission loader picks it up within ~200 ms, no restart needed. A **full restart** (quit and relaunch the host) is required only when **upgrading an already-loaded plugin** — the old module stays in the import cache and hot-load will not re-run `apply()` — or as a fallback when `/plugin list` shows the plugin failed to admit.

## Maintaining

```bash
# after editing skills/ or src/
pnpm build
node scripts/test-register.mjs          # headless sanity first
dsh plugin --profile <你的-profile> remove my-plugin
dsh plugin --profile <你的-profile> add "file:$(pwd)"
```

Removing before adding is not strictly required for `file:` deps, but it guarantees the profile lockfile and `node_modules` copy are refreshed. A plain `add` over an existing install may keep the previous snapshot.

Bump `version` in `package.json`, `dsh-plugin.json`, and the git tag together, or the tag stops meaning anything.

## Uninstall

```bash
dsh plugin --profile <你的-profile> remove my-plugin
```

What it does:

- removes the dependency from the profile's `package.json`
- updates `pnpm-lock.yaml`
- deletes the package from the profile's `node_modules`
- drops the skill registrations from the registry
- on the next TUI restart, the skill is gone from `/skill`

**Do not delete the plugin directory first.** Removing the source before uninstalling leaves an orphaned dependency in the profile — pnpm can no longer resolve the `file:` spec, and the profile may fail to install cleanly afterwards. Always `remove` first, then delete the source if you want it gone.

## Publishing Checks

Ordered; each step assumes the previous passed.

1. `node scripts/check-manifest.mjs` — manifest shape
2. `node scripts/check-docs.mjs` — skill text still teaches the correct API
3. `pnpm build` — compiles clean
4. `node scripts/test-register.mjs` — registration works
5. `node scripts/verify-migration.mjs --self` — installed assets complete
6. `node scripts/verify-migration.mjs <src> <dst>` — for migrations, zero diff
7. `npm pack --dry-run` — eyeball the file list; every asset directory present
8. version bumped in all three places (`package.json`, `dsh-plugin.json`, tag)
9. `lib/` committed, so consumers can run without a build step

Only then tag and push, or `npm publish`.

## Size Gate

Runtime truncation means SKILL.md length is a functional property, not a style preference. Assert it:

```javascript
// scripts/check-skill-size.mjs
import { readFile } from 'node:fs/promises'

const path = new URL('../skills/my-skill/SKILL.md', import.meta.url)
const text = await readFile(path, 'utf-8')
const lines = text.split(/\r?\n/)

const head = lines.slice(0, 40).join('\n')
const tail = lines.slice(-20).join('\n')

const failures = []
if (!/Base directory:/i.test(head)) failures.push('head must declare the base directory')
if (!/Step 0/i.test(head)) failures.push('head must carry the Step 0 inventory instruction')
if (!/(Golden Rule|register\(\?\.)/i.test(head)) failures.push('head must state the registration rule')
if (!/- \[ \]/.test(tail)) failures.push('tail must carry a checklist')
if (lines.length > 220) failures.push(`SKILL.md is ${lines.length} lines; keep rules in head/tail and move prose to references/`)

if (failures.length) {
  for (const f of failures) console.error('FAIL: ' + f)
  process.exit(1)
}
console.log('OK: skill size and survivor zones')
```

Wire it into `pnpm check` so it runs before every publish.

## Windows

The bash samples assume a POSIX shell. PowerShell equivalents:

```powershell
# build + reinstall
pnpm build
dsh plugin --profile <你的-profile> remove my-plugin
dsh plugin --profile <你的-profile> add "file:$PWD"

# headless checks
node scripts/test-register.mjs
node scripts/check-manifest.mjs
```

`dev.ps1`, same content as `dev.sh`:

```powershell
# dev.ps1 - put in plugin root
$ErrorActionPreference = 'Stop'
pnpm build
dsh plugin --profile <你的-profile> remove my-plugin 2>$null
dsh plugin --profile <你的-profile> add "file:$PWD"
Write-Host 'Restart host: dsh-tui'
```

Windows-specific gotchas:

| Problem | Cause | Fix |
|---|---|---|
| hash mismatch against install | `core.autocrlf` rewrites checkouts to CRLF | `.gitattributes` with `* text=auto eol=lf`; compare `sha256-norm` |
| `dsh` not found in PowerShell | shim resolution | use `dsh.cmd` or ensure the npm global bin is on `PATH` |
| path with spaces breaks `file:` spec | unquoted argument | quote it: `"file:C:\path with spaces\plugin"` |
| `$(pwd)` empty | that is bash syntax | use `$PWD` in PowerShell |

## Dependency Upgrades

```bash
pnpm update @deepseek-ai/cordis @deepseek-ai/dsh-skill
pnpm build
node scripts/test-register.mjs
```

Re-run the registration test after any peer-dependency bump. The registry surface is stable but not frozen; a change there shows up as a registration failure, not a type error.
