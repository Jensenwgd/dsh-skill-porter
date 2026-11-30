#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

async function hashFile(file) {
  const buf = await readFile(file)
  return createHash('sha256').update(buf).digest('hex')
}

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true })
  const files = []
  for (const entry of entries) {
    if (entry.isFile()) {
      const full = join(dir, entry.name)
      const rel = relative(dir, full)
      const hash = await hashFile(full)
      files.push({ rel, hash })
    }
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel))
}

async function main() {
  const [, , sourceDir, migratedDir] = process.argv
  if (!sourceDir || !migratedDir) {
    console.error('Usage: node verify-migration.mjs <source-skills-dir> <migrated-skills-dir>')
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
      console.error(`MISSING: ${rel}`)
      hasError = true
    } else if (dstMap.get(rel) !== hash) {
      console.error(`DIFF: ${rel}`)
      hasError = true
    }
  }

  // 检查多余
  for (const rel of dstMap.keys()) {
    if (!srcMap.has(rel)) {
      console.error(`EXTRA: ${rel}`)
      hasError = true
    }
  }

  if (hasError) {
    console.error('\n完整性检查失败：存在差异')
    process.exit(1)
  } else {
    console.log('完整性检查通过：零差异')
    process.exit(0)
  }
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})