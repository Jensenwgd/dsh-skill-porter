---
name: dsh-tui-plugin-dev
description: Complete guide for creating, migrating, debugging, and publishing dsh-TUI plugins. Covers full lifecycle: creation, migration from Core DSH, debugging, testing, publishing, and maintenance. This skill itself was created using this same methodology.
---

<HARD-GATE>
This skill is for **developing dsh-TUI plugins**. It covers the complete plugin lifecycle: creation, migration from Core DSH, debugging, testing, publishing, and maintenance. Use it whenever you work with dsh-TUI plugins.
</HARD-GATE>

# dsh-TUI Plugin Development Guide

Complete reference for building, migrating, and maintaining dsh-TUI plugins. Based on dsh-TUI's official plugin admission guide and real-world migration experience.

> **Note**: This skill itself demonstrates the methodology — it was created using this exact process. Once you have this skill, you can use it to create, migrate, debug, and publish any dsh-TUI plugin without needing the full superpowers suite.
>
> **Attribution**: This skill documents patterns discovered during the migration of [obra/superpowers](https://github.com/obra/superpowers) v7.0.2 (MIT License, Copyright © 2025 Jesse Vincent) to dsh-TUI.

---

## Core Concept: TUI ≠ Core DSH

**Most important difference:** TUI uses a **different skill registration API** than Core DSH.

| Core DSH (Desktop/Web) | dsh-TUI |
|------------------------|---------|
| `ctx.skills.registerProvider({ list, get })` | `ctx.get('skills')?.register?.({ name, content, ... })` |
| Dynamic provider with `list()`/`get()` | Direct skill definition registration |
| Host layer skill-filesystem works | Host layer shadowed by Preset scope |

**Golden Rule:** In TUI, use `ctx.get('skills')?.register?.({...})` for static skills. Never use `registerProvider()` unless you need dynamic discovery.

---

## 1. Creating a New Plugin

### 1.1 Standard Structure

```
my-plugin/
├── package.json
├── cordis.patch.yml
├── dsh-plugin.json
├── tsconfig.json
├── src/
│   └── index.ts
├── skills/
│   └── my-skill/
│       └── SKILL.md
├── pnpm-lock.yaml
└── .gitignore
```

### 1.2 package.json (Required Fields)

```json
{
  "name": "dsh-tui-my-plugin",
  "version": "0.1.0",
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/index.d.ts",
  "exports": {
    ".": { "types": "./lib/index.d.ts", "import": "./lib/index.js" },
    "./cordis.patch.yml": "./cordis.patch.yml"
  },
  "files": ["lib", "skills", "cordis.patch.yml", "dsh-plugin.json"],
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "peerDependencies": { "@deepseek-ai/cordis": "^4.0.1" },
  "devDependencies": {
    "@deepseek-ai/cordis": "^4.0.1",
    "@types/node": "^22.0.0",
    "typescript": "^5.4.0"
  }
}
```

### 1.3 cordis.patch.yml

```yaml
- insert:
    - id: my-plugin
      name: my-plugin
```

### 1.4 dsh-plugin.json

```json
{
  "$schema": "https://dsh.community/schemas/dsh-plugin-0.15.json",
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "0.1.0",
  "manifestVersion": "0.15",
  "facets": {
    "host": { "entry": "lib/index.js", "apiVersion": "v1alpha1" }
  },
  "requires": { "contracts": [] },
  "permissions": [],
  "contributes": { "commands": [] },
  "subscriptions": [],
  "license": "MIT"
}
```

### 1.5 tsconfig.json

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

### 1.5 src/index.ts (Standard Template)

```typescript
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SKILLS_ROOT = join(__dirname, '../skills')

function parseFrontmatter(content: string): { name: string; description: string; whenToUse?: string; body: string } | null {
  const match = content.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/)
  if (!match) return null
  const fm: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return { name: fm.name ?? '', description: fm.description ?? '', whenToUse: fm.whenToUse, body: match[2].trim() }
}

async function registerAllSkills(ctx: Context): Promise<void> {
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(SKILLS_ROOT, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const skillPath = join(SKILLS_ROOT, entry.name, 'SKILL.md')
    try {
      const content = await readFile(skillPath, 'utf-8')
      const parsed = parseFrontmatter(content)
      if (!parsed?.name) continue
      ctx.get('skills')?.register?.({
        name: parsed.name,
        description: parsed.description,
        whenToUse: parsed.whenToUse,
        content: parsed.body,
        path: skillPath,
        provider: 'my-plugin',
        source: 'bundled',
      })
    } catch {}
  }
}

export const name = 'my-plugin'

export function apply(ctx: Context): void {
  registerAllSkills(ctx).catch(() => {})
}

export default { name, apply }
```

---

## 2. Migrating from Core DSH

### 2.1 Key Changes Checklist

| Core DSH | dsh-TUI | Action |
|----------|---------|--------|
| `ctx.skills.registerProvider({ list, get })` | `ctx.get('skills')?.register?.({...})` | Replace provider with direct registration |
| `skill-filesystem` in Host layer | Shadowed by Preset | Use plugin's bundled `skills/` dir |
| `ctx.skills` host layer | Shadowed by Preset | Register in plugin `apply()` |
| Dynamic `list()`/`get()` | Static `register()` | Pre-load all skills at startup |

### 2.2 Migration Steps

1. **Copy skills** to new plugin's `skills/` directory
2. **Rewrite registration** using `ctx.get('skills')?.register?.()`
3. **Update package.json** with correct name, entry, exports
4. **Update cordis.patch.yml** with new plugin id
5. **Update dsh-plugin.json** with correct id, entry, apiVersion
6. **Fix tsconfig.json** → `outDir: "lib"` (not `lib/types`)
7. **Build & test** locally

### 2.3 Common Migration Pitfalls

| Pitfall | Symptom | Fix |
|---------|---------|-----|
| Using `registerProvider()` | Skills invisible | Use `registry.register()` |
| Host skill-filesystem | Skills not visible | Preset scope shadows Host |
| Duplicate `config:` in YAML | DSH fails to start | YAML forbids duplicate keys |
| `outDir: "lib/types"` | Module not found | Use `outDir: "lib"` |
| Missing `skills` in `files` | Skills not bundled | Add `"skills"` to `files` array |
|---|---|---|

---

## 2.4 完整性检查（强制步骤）

迁移完成后，**必须跑完整性检查**，确认迁移版与源技能目录零差异。

### 2.4.1 检查清单（自动化校验）

| 检查项 | 说明 | 失败即失败 |
|----------|------|------------|
| 技能数量一致 | 源目录与迁移版目录技能数量完全一致 | ✅ |
| 每技能文件数一致 | 每个技能目录下文件数完全一致 | ✅ |
| 文件字节级一致 | 所有文件 SHA256 哈希完全一致（字节级零差异） | ✅ |
| 目录结构一致 | 目录层级、文件名、相对路径完全一致 | ✅ |
| 无遗漏/无增删 | 源有、迁移版必有；迁移版无源没有的文件 | ✅ |

### 2.4.2 自动化校验脚本

在插件根目录放入 `scripts/verify-migration.mjs`（模板见下），迁移完成后跑：

```bash
node scripts/verify-migration.mjs <source-skills-dir> <migrated-skills-dir>
```

脚本返回码 0 = 通过，非 0 = 有差异并打印差异详情。

**CI 中强制跑此脚本，不通过不让合并。**

### 2.4.3 迁移前预检查（可选，只警告不阻塞）

迁移**开始前**可跑一次预检查，静态扫描源技能目录里 TUI 不支持的模式（`scripts/`、`references/`、SKILL.md 内相对路径引用、动态加载关键词、`package.json` 的 `scripts` 字段）：

```bash
node scripts/verify-migration.mjs --precheck <source-skills-dir>
```

**策略：只警告，不阻塞**——静态分析可能有误报，预检查始终返回 0，打印警告后继续迁移。发现问题时人工确认是否影响技能，不影响就照原样迁移。

### 2.4.4 校验脚本模板（`scripts/verify-migration.mjs`）

模板见本插件仓库 `scripts/verify-migration.mjs`（与 2.4.2/2.4.3 用法对应，含完整性检查与预检查两种模式）。

注意两个易踩的坑：

- Node `readdir(dir, { recursive: true })` 返回的 `entry.name` 只是文件名，拼全路径必须用 `join(entry.parentPath ?? dir, entry.name)`，否则嵌套目录文件会 ENOENT。
- Windows 下 `relative()` 返回 `\` 分隔，统一 `.replace(/\\/g, "/")` 再比较，避免跨平台路径不一致。

---

## 3. Debugging Plugins

### 3.1 Verification Commands

```bash
# List installed plugins
/plugin list

# Check skill registry
/skill

# Test specific skill
/your-skill-name

# Check plugin status
/plugin list
```

### 3.2 Debug Checklist

- [ ] Plugin appears in `/plugin list` with "enabled"
- [ ] Skills appear in `/skill` list
- [ ] Direct invocation `/skill-name` works
- [ ] No errors in TUI startup logs
- [ ] `ctx.get('skills')?.register?.()` called in `apply()`

### 3.3 Common Debug Issues

| Issue | Cause | Fix |
|-------|-------|-----|
| Skills not in `/skill` | Not registered | Check `ctx.get('skills')?.register?.()` called |
| Plugin not loading | `cordis.patch.yml` wrong | Check `id` and `name` match |
| Build fails | TS config wrong | Fix `outDir`, `rootDir`, `moduleResolution` |
| Skills not bundled | Missing in `files` | Add `"skills"` to `package.json` files |

---

## 4. Testing Plugins

### 4.1 Local Development Workflow

```bash
# 1. Build
pnpm build

# 2. Install locally
dsh plugin --profile dsh-tui add "file:../my-plugin"

# 3. Restart TUI
dsh-tui

# 4. Verify
/skill
/your-skill
```

### 4.2 Automated Dev Script

```bash
#!/bin/bash
# dev.sh - put in plugin root
set -e
pnpm build
dsh plugin --profile dsh-tui remove my-plugin 2>/dev/null || true
dsh plugin --profile dsh-tui add "file:$(pwd)"
echo "Restart TUI: dsh-tui"
```

---

## 5. Publishing Plugins

### 5.1 Pre-Publish Checklist

- [ ] `node scripts/check-manifest.mjs` passes
- [ ] `pnpm build` succeeds
- [ ] `npm pack --dry-run` shows correct files
- [ ] Version in `package.json` matches tag
- [ ] `pnpm-lock.yaml` committed
- [ ] `lib/` output committed (for consumers without build)

### 5.2 Publishing

```bash
# Tag and push (triggers CI/CD)
git tag v0.1.0
git push origin main --tags

# Or manual
npm publish --access public --provenance
```

### 5.3 dsh-plugin.json Requirements

```json
{
  "id": "unique-plugin-id",
  "name": "Display Name",
  "version": "0.1.0",
  "manifestVersion": "0.15",
  "facets": { "host": { "entry": "lib/index.js", "apiVersion": "v1alpha1" } },
  "requires": { "contracts": [] },
  "permissions": [],
  "contributes": { "commands": [] },
  "subscriptions": [],
  "license": "MIT"
}
```

---

## 6. Maintenance

### 6.1 Updating Skills

1. Edit `skills/skill-name/SKILL.md`
2. `pnpm build`
3. Reinstall: `dsh plugin --profile dsh-tui remove my-plugin && dsh plugin --profile dsh-tui add file:../my-plugin`
3. Restart TUI

### 6.2 Upgrading Dependencies

```bash
pnpm update @deepseek-ai/cordis @deepseek-ai/dsh-skill
pnpm build
# Test thoroughly before releasing
```

### 6.3 Common Maintenance Issues

| Issue | Solution |
|-------|----------|
| TS types drift | Regenerate with `pnpm build` |
| Peer dep warnings | Align peer deps with host version |
| Skill registration fails | Check frontmatter parsing |
| Build output missing | Check `outDir` and `files` array |

---

## 7. Skill File Format (SKILL.md)

### 7.1 Required Frontmatter

```markdown
---
name: skill-name
description: One-line description for /skill picker
whenToUse: Optional trigger guidance
---

# Skill content here...
```

### 7.2 Frontmatter Fields

| Field | Required | Description |
|-------|----------|-------------|
| `name` | ✅ | Kebab-case identifier, matches directory name |
| `description` | ✅ | Shown in `/skill` picker |
| `whenToUse` | ❌ | Optional trigger guidance for model |

### 7.3 Content Guidelines

- Keep body focused and actionable
- Use clear headings and bullet points
- Include examples for complex workflows
- Reference external files with relative paths

---

## 8. Quick Reference: File Templates

### 8.1 Minimal package.json

```json
{
  "name": "dsh-tui-my-plugin",
  "version": "0.1.0",
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/index.d.ts",
  "exports": { ".": { "types": "./lib/index.d.ts", "import": "./lib/index.js" }, "./cordis.patch.yml": "./cordis.patch.yml" },
  "files": ["lib", "skills", "cordis.patch.yml", "dsh-plugin.json"],
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "peerDependencies": { "@deepseek-ai/cordis": "^4.0.1" },
  "devDependencies": { "@deepseek-ai/cordis": "^4.0.1", "@types/node": "^22.0.0", "typescript": "^5.4.0" }
}
```

### 8.2 Minimal cordis.patch.yml

```yaml
- insert:
    - id: my-plugin
      name: my-plugin
```

### 8.3 Minimal dsh-plugin.json

```json
{
  "$schema": "https://dsh.community/schemas/dsh-plugin-0.15.json",
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "0.1.0",
  "manifestVersion": "0.15",
  "facets": { "host": { "entry": "lib/index.js", "apiVersion": "v1alpha1" } },
  "requires": { "contracts": [] },
  "permissions": [], "contributes": { "commands": [] }, "subscriptions": [],
  "license": "MIT"
}
```

### 8.4 Minimal tsconfig.json

```json
{ "compilerOptions": { "target": "es2024", "module": "esnext", "moduleResolution": "bundler", "lib": ["ES2024"], "declaration": true, "declarationMap": true, "skipLibCheck": true, "esModuleInterop": true, "strict": true, "types": ["node"], "rootDir": "src", "outDir": "lib" }, "include": ["src"] }
```

---

## 9. Common Errors & Solutions

| Error | Cause | Fix |
|-------|-------|-----|
| `Property 'skills' does not exist on type 'Context'` | Missing types | Import `SkillRegistry` from `@deepseek-ai/dsh-skill` |
| `registerProvider is not a function` | Wrong API | Use `ctx.get('skills')?.register?.()` |
| `Module not found` | Wrong outDir | Set `outDir: "lib"` in tsconfig |
| `Skills not visible in /skill` | Not registered | Use `ctx.get('skills')?.register?.()` in `apply()` |
| `YAML: duplicated mapping key` | Duplicate config | Remove duplicate `config:` in YAML |

---

## 10. Complete Plugin Lifecycle

This skill documents the **complete plugin lifecycle** from creation to removal:

| Stage | Action | Command |
|-------|--------|---------|
| **1. Create** | Scaffold plugin from template, write skills | `git clone plugin-template` → edit `src/index.ts`, `skills/` |
| **2. Migrate** | Copy skills from Core DSH, rewrite registration | `ctx.get('skills')?.register?.()` instead of `registerProvider()` |
| **3. Build** | Compile TypeScript | `pnpm build` |
| **4. Install** | Add to dsh-tui profile | `dsh plugin --profile dsh-tui add file:../my-plugin` |
| **5. Verify** | Restart TUI, check skills load | `dsh-tui` → `/skill` / `/skill-name` |
| **6. Run** | Use skills in conversations | `/skill-name` or natural language |
| **7. Maintain** | Update skills, bump version, rebuild | Edit `skills/`, `pnpm build`, reinstall |
| **8. Uninstall** | Clean removal from profile | `dsh plugin --profile dsh-tui remove <plugin-name>` |

### Uninstall Details (Stage 8)

```bash
# Clean uninstall from dsh-tui profile
dsh plugin --profile dsh-tui remove <plugin-name>
```

**What uninstall does:**
- Removes plugin from profile `package.json` dependencies
- Updates `pnpm-lock.yaml`
- Removes plugin package from `node_modules`
- Removes skill registrations from registry
- Next `dsh-tui` restart: skill no longer appears in `/skill`

**Do NOT manually delete the plugin directory** before running uninstall — that leaves orphaned dependencies in the profile. Always run `dsh plugin remove` first, then optionally delete local source code.

---

## 11. Resources

- **Official Admission Guide**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/tui-profile/docs/plugin-admission-and-development.md
- **Plugin Template**: https://github.com/dsh-tui-ecosystem/plugin-template
- **Seam Catalogue**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/docs/plugins.md
- **Manifest Schema**: https://dsh.community/schemas/dsh-plugin-0.15.json

---

## 11. Example: This Skill's Own Creation

> **This skill (`dsh-tui-plugin-dev`) was created using this exact methodology.** It documents the complete plugin development lifecycle because it was built using the same patterns it describes.

**Creation process:**
1. Created plugin scaffold from template
2. Added `skills/dsh-tui-plugin-dev/SKILL.md` with this content
3. Used `ctx.get('skills')?.register?.()` for registration
4. Built with `pnpm build` → `lib/index.js`
4. Installed via `dsh plugin --profile dsh-tui add file:../dsh-tui-plugin-dev`
5. Verified with `/skill` and direct invocation

**Result**: A self-documenting skill that teaches plugin development by example.

---

*This skill was created from real migration experience. Use it to avoid the same pitfalls and accelerate TUI plugin development.*