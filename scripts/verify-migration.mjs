#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { createHash } from "node:crypto"

async function hashFile(file) {
  const buf = await readFile(file)
  return createHash("sha256").update(buf).digest("hex")
}

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true })
  const files = []
  for (const entry of entries) {
    if (entry.isFile()) {
      const full = join(entry.parentPath ?? dir, entry.name)
      const rel = relative(dir, full).replace(/\\/g, "/")
      const hash = await hashFile(full)
      files.push({ rel, hash })
    }
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel))
}

/**
 * 预检查：只警告，不阻塞
 * 检查可能导致迁移后功能异常的模式
 */
async function precheck(sourceDir) {
  const entries = await readdir(sourceDir, { withFileTypes: true, recursive: true })
  const warnings = []

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const full = join(entry.parentPath ?? sourceDir, entry.name)
    const rel = relative(sourceDir, full).replace(/\\/g, "/")

    // 1. scripts/ 目录
    if (rel.startsWith("scripts/") || rel.includes("/scripts/")) {
      warnings.push("⚠️ 发现 scripts/ 目录: " + rel + " — 相对路径脚本在 TUI 中可能失效")
    }

    // 2. references/ 目录
    if (rel.startsWith("references/") || rel.includes("/references/")) {
      warnings.push("⚠️ 发现 references/ 目录: " + rel + " — 相对路径引用在 TUI 中可能失效")
    }

    // 3. SKILL.md 中的相对路径引用
    if (entry.name === "SKILL.md") {
      const content = await readFile(full, "utf-8")
      const relativePathMatches = content.match(/[./]+\/[^\s)]+/g)
      if (relativePathMatches) {
        warnings.push("⚠️ " + rel + " 包含相对路径引用: " + relativePathMatches.slice(0, 3).join(", ") + (relativePathMatches.length > 3 ? "..." : "") + " — 相对路径在 TUI 中可能失效")
      }

      // 检查动态行为关键词
      const dynamicKeywords = ["resourceBase", "动态", "运行时", "registerProvider", "list\\(", "get\\("]
      for (const kw of dynamicKeywords) {
        if (new RegExp(kw, "i").test(content)) {
          warnings.push("⚠️ " + rel + ' 疑似包含动态行为关键词 "' + kw + '" — 可能涉及动态加载，TUI 静态注册不支持')
          break
        }
      }
    }

    // 4. package.json 中的 scripts
    if (entry.name === "package.json") {
      const content = await readFile(full, "utf-8")
      try {
        const pkg = JSON.parse(content)
        if (pkg.scripts && Object.keys(pkg.scripts).length > 0) {
          warnings.push("⚠️ " + rel + " 包含 scripts 字段 — 可能包含运行时脚本，TUI 技能不支持运行时脚本")
        }
      } catch {}
    }
  }

  if (warnings.length > 0) {
    console.log("\n⚠️ 迁移前预检查发现潜在问题（仅警告，不阻塞）：\n")
    for (const w of warnings) {
      console.log(w)
    }
    console.log("\n⚠️ 以上仅为警告，不阻塞迁移。请确认上述问题是否影响您的技能。\n")
  } else {
    console.log("✅ 预检查通过：未发现明显潜在问题\n")
  }
}

async function main() {
  const args = process.argv.slice(2)
  const isPrecheck = args.includes("--precheck")

  if (isPrecheck) {
    const sourceDir = args[1]
    if (!sourceDir) {
      console.error("Usage: node verify-migration.mjs --precheck <source-skills-dir>")
      process.exit(1)
    }
    await precheck(sourceDir)
    process.exit(0)
    return
  }

  // 完整性检查（原有逻辑）
  const [, , sourceDir, migratedDir] = process.argv
  if (!sourceDir || !migratedDir) {
    console.error("Usage: node verify-migration.mjs [--precheck <source-skills-dir>] | <source-skills-dir> <migrated-skills-dir>")
    process.exit(1)
  }

  const [srcFiles, dstFiles] = await Promise.all([
    collectFiles(sourceDir),
    collectFiles(migratedDir),
  ])

  const srcMap = new Map(srcFiles.map(f => [f.rel, f.hash]))
  const dstMap = new Map(dstFiles.map(f => [f.rel, f.hash]))

  let hasError = false

  // 检查缺失
  for (const [rel, hash] of srcMap) {
    if (!dstMap.has(rel)) {
      console.error("MISSING: " + rel)
      hasError = true
    } else if (dstMap.get(rel) !== hash) {
      console.error("DIFF: " + rel)
      hasError = true
    }
  }

  // 检查多余
  for (const rel of dstMap.keys()) {
    if (!srcMap.has(rel)) {
      console.error("EXTRA: " + rel)
      hasError = true
    }
  }

  if (hasError) {
    console.error("\n完整性检查失败：存在差异")
    process.exit(1)
  } else {
    console.log("完整性检查通过：零差异")
    process.exit(0)
  }
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
