#!/usr/bin/env node
/**
 * verify-migration.mjs — dsh-TUI plugin asset verification.
 *
 * Modes:
 *   <src> <dst>          byte-level integrity between two skill trees
 *   --precheck <src>     warn about TUI-hostile patterns (never blocks)
 *   --diff <a> <b>       line-level diff; separates content from line endings
 *   --self               verify the installed package's own assets
 *
 * Hashes are reported twice: sha256 (raw bytes) and sha256-norm (CRLF→LF
 * normalized). Cross-channel comparisons — a git checkout on Windows versus a
 * pnpm install — must use the normalized column, or pure line-ending
 * differences read as content changes.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = join(__dirname, '..')

const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const normalize = (buf) => Buffer.from(buf.toString('utf-8').replace(/\r\n/g, '\n'), 'utf-8')

async function hashFile(file) {
  const buf = await readFile(file)
  return { sha256: sha(buf), sha256Norm: sha(normalize(buf)) }
}

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true })
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const full = join(entry.parentPath ?? dir, entry.name)
    const rel = relative(dir, full).replace(/\\/g, '/')
    files.push({ rel, full, ...(await hashFile(full)) })
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel))
}

// ─── precheck ────────────────────────────────────────────────────────────────

async function precheck(sourceDir) {
  const entries = await readdir(sourceDir, { withFileTypes: true, recursive: true })
  const warnings = []
  // Route A/B 自动判断依据：TUI 不自动发现技能，必须由插件显式注册。
  // Route A（register()）适合少量纯 Markdown 技能，一次性注册完事；
  // Route B（registerProvider + get()）适合带 scripts/、references/、相对路径引用，
  // 或需要懒加载的多技能场景。
  let skillCount = 0
  let hasScripts = false
  let hasReferences = false
  let hasRelativeRefs = false
  let hasRegisterProvider = false

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const full = join(entry.parentPath ?? sourceDir, entry.name)
    const rel = relative(sourceDir, full).replace(/\\/g, '/')

    if (rel.startsWith('scripts/') || rel.includes('/scripts/')) {
      hasScripts = true
      warnings.push(`⚠️  scripts/: ${rel} — relative-path scripts may not resolve in TUI`)
    }
    if (rel.startsWith('references/') || rel.includes('/references/')) {
      hasReferences = true
      warnings.push(`⚠️  references/: ${rel} — relative-path references may not resolve in TUI`)
    }

    if (entry.name === 'SKILL.md') {
      skillCount++
      const content = await readFile(full, 'utf-8')
      const refs = content.match(/[./]+\/[^\s)]+/g)
      if (refs) {
        hasRelativeRefs = true
        const shown = refs.slice(0, 3).join(', ')
        warnings.push(`⚠️  ${rel}: relative path refs (${shown}${refs.length > 3 ? '…' : ''}) — resolve only with Route B resourceBase (or when served read-only)`)
      }
      for (const kw of ['resourceBase', 'registerProvider']) {
        if (new RegExp(kw, 'i').test(content)) {
          if (kw === 'registerProvider') hasRegisterProvider = true
          warnings.push(`ℹ️  ${rel}: mentions "${kw}" — fine; that is Route B. Confirm registration is synchronous (no fire-and-forget async).`)
          break
        }
      }
    }

    if (entry.name === 'package.json') {
      try {
        const pkg = JSON.parse(await readFile(full, 'utf-8'))
        if (pkg.scripts && Object.keys(pkg.scripts).length > 0) {
          warnings.push(`⚠️  ${rel}: has "scripts" field — TUI skills do not run build scripts at load time`)
        }
      } catch {}
    }
  }

  // —— 自动路由判断（不询问用户） ——
  // TUI 的默认行为是关闭 skill-filesystem / tool-skill，技能只能由插件显式注册。
  // 带附属资源或需要懒加载的，走 Route B；否则走最简单的 Route A。
  const routeB = hasScripts || hasRegisterProvider || skillCount > 3 || (hasReferences && hasRelativeRefs)
  const chosenRoute = routeB ? 'B' : 'A'
  console.log(`\n🗺️  Route decision: ${chosenRoute} — ${routeB ? 'scripts/references/relative refs or >3 skills detected; use registerProvider + resourceBase' : 'few pure-Markdown skills; use plain register()'}\n`)

  if (warnings.length === 0) {
    console.log('✅ precheck: nothing suspicious\n')
    return
  }
  console.log('⚠️  precheck warnings (informational, never blocking):\n')
  for (const w of warnings) console.log(w)
  console.log('\n⚠️  Warnings only. Migration proceeds; confirm each is irrelevant before ignoring.\n')
}

// ─── integrity ───────────────────────────────────────────────────────────────

async function integrity(srcDir, dstDir) {
  const [src, dst] = await Promise.all([collectFiles(srcDir), collectFiles(dstDir)])
  const srcMap = new Map(src.map((f) => [f.rel, f]))
  const dstMap = new Map(dst.map((f) => [f.rel, f]))

  let bad = 0
  for (const [rel, s] of srcMap) {
    const d = dstMap.get(rel)
    if (!d) {
      console.error(`MISSING: ${rel}`)
      bad++
    } else if (d.sha256 !== s.sha256) {
      const eolOnly = d.sha256Norm === s.sha256Norm
      console.error(`DIFF: ${rel}${eolOnly ? '  (line endings only — content identical)' : ''}`)
      if (!eolOnly) bad++
    }
  }
  for (const rel of dstMap.keys()) {
    if (!srcMap.has(rel)) {
      console.error(`EXTRA: ${rel}`)
      bad++
    }
  }

  if (bad) {
    console.error(`\nFAIL: ${bad} difference(s) across ${src.length} source file(s)`)
    process.exit(1)
  }
  console.log(`PASS: zero differences across ${src.length} file(s)`)
}

// ─── diff ────────────────────────────────────────────────────────────────────

async function diffFiles(a, b) {
  const [sa, sb] = await Promise.all([stat(a), stat(b)])
  if (!sa.isFile() || !sb.isFile()) {
    console.error('--diff expects two file paths')
    process.exit(1)
  }

  const [bufA, bufB] = await Promise.all([readFile(a), readFile(b)])
  const sameBytes = sha(bufA) === sha(bufB)
  const sameNorm = sha(normalize(bufA)) === sha(normalize(bufB))

  console.log(`a: ${a}`)
  console.log(`b: ${b}`)
  console.log(`bytes:    ${bufA.length} vs ${bufB.length}`)
  console.log(`sha256:   ${sha(bufA)}`)
  console.log(`          ${sha(bufB)}`)
  console.log(`sha256-norm: ${sha(normalize(bufA))}`)
  console.log(`             ${sha(normalize(bufB))}`)

  if (sameBytes) {
    console.log('\nIDENTICAL: byte-for-byte equal')
    return
  }
  if (sameNorm) {
    console.log('\nLINE-ENDINGS ONLY: content identical after CRLF→LF normalization')
    return
  }

  const la = bufA.toString('utf-8').replace(/\r\n/g, '\n').split('\n')
  const lb = bufB.toString('utf-8').replace(/\r\n/g, '\n').split('\n')
  const max = Math.max(la.length, lb.length)
  let shown = 0

  console.log('\nCONTENT DIFFERS:')
  for (let i = 0; i < max; i++) {
    if (la[i] === lb[i]) continue
    if (shown++ >= 40) {
      console.log('  … (truncated)')
      break
    }
    console.log(`  line ${i + 1}:`)
    console.log(`    a: ${la[i] === undefined ? '<absent>' : JSON.stringify(la[i])}`)
    console.log(`    b: ${lb[i] === undefined ? '<absent>' : JSON.stringify(lb[i])}`)
  }
  process.exit(1)
}

// ─── self ────────────────────────────────────────────────────────────────────

async function selfCheck() {
  const failures = []

  const need = async (p, label) => {
    try {
      await stat(join(PKG_ROOT, p))
    } catch {
      failures.push(`missing ${label}: ${p}`)
    }
  }

  await need('package.json', 'manifest')
  await need('cordis.patch.yml', 'patch')
  await need('dsh-plugin.json', 'manifest')
  await need('lib/index.js', 'build output')
  await need('skills', 'skills dir')

  // package.json files whitelist must cover shipped assets
  let pkg = null
  try {
    pkg = JSON.parse(await readFile(join(PKG_ROOT, 'package.json'), 'utf-8'))
  } catch {
    failures.push('package.json is not valid JSON')
  }

  if (pkg?.files) {
    for (const required of ['lib', 'skills', 'scripts', 'cordis.patch.yml', 'dsh-plugin.json']) {
      if (!pkg.files.includes(required)) {
        failures.push(`package.json "files" is missing "${required}" — it will not be packed`)
      }
    }
  } else if (pkg) {
    failures.push('package.json has no "files" whitelist')
  }

  // every skills/<dir>/SKILL.md must exist and carry frontmatter
  try {
    const skillDirs = (await readdir(join(PKG_ROOT, 'skills'), { withFileTypes: true }))
      .filter((e) => e.isDirectory())
    if (skillDirs.length === 0) failures.push('skills/ contains no skill directories')

    for (const dir of skillDirs) {
      const p = join(PKG_ROOT, 'skills', dir.name, 'SKILL.md')
      try {
        const content = await readFile(p, 'utf-8')
        if (!/^---[\r\n]/.test(content)) failures.push(`skills/${dir.name}/SKILL.md has no frontmatter`)
        const nm = content.match(/^---[\r\n]+[\s\S]*?^name:\s*(.+)$/m)
        if (!nm) failures.push(`skills/${dir.name}/SKILL.md has no name field`)
        else if (nm[1].trim() !== dir.name) {
          failures.push(`skills/${dir.name}/SKILL.md name "${nm[1].trim()}" != directory "${dir.name}"`)
        }
      } catch {
        failures.push(`skills/${dir.name}/SKILL.md is missing`)
      }
    }
  } catch {
    failures.push('skills/ is not readable')
  }

  // cordis.patch.yml id/name must match package name
  if (pkg) {
    try {
      const patch = await readFile(join(PKG_ROOT, 'cordis.patch.yml'), 'utf-8')
      const names = [...patch.matchAll(/^\s*(?:id|name):\s*(\S+)\s*$/gm)].map((m) => m[1])
      for (const n of names) {
        if (n !== pkg.name) failures.push(`cordis.patch.yml references "${n}" but package name is "${pkg.name}"`)
      }
    } catch {
      failures.push('cordis.patch.yml is unreadable')
    }
  }

  // .gitattributes should pin LF — but it only matters in a git checkout.
  // An installed package has no .git and no line-ending conversion, so the
  // requirement is not applicable there.
  let inGitRepo = true
  try {
    await stat(join(PKG_ROOT, '.git'))
  } catch {
    inGitRepo = false
  }

  if (inGitRepo) {
    try {
      const ga = await readFile(join(PKG_ROOT, '.gitattributes'), 'utf-8')
      if (!/eol=lf/.test(ga)) failures.push('.gitattributes does not force eol=lf')
    } catch {
      failures.push('.gitattributes is missing (line endings may diverge across platforms)')
    }
  }

  if (failures.length) {
    console.error(`FAIL: ${failures.length} issue(s) in the installed package\n`)
    for (const f of failures) console.error(`  - ${f}`)
    process.exit(1)
  }
  console.log('PASS: installed package assets complete')
}

// ─── main ────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2)

  if (args[0] === '--precheck') {
    if (!args[1]) {
      console.error('Usage: node verify-migration.mjs --precheck <source-skills-dir>')
      process.exit(1)
    }
    await precheck(args[1])
    process.exit(0)
  }

  if (args[0] === '--diff') {
    if (!args[1] || !args[2]) {
      console.error('Usage: node verify-migration.mjs --diff <file-a> <file-b>')
      process.exit(1)
    }
    await diffFiles(args[1], args[2])
    process.exit(0)
  }

  if (args[0] === '--self') {
    await selfCheck()
    process.exit(0)
  }

  const [srcDir, dstDir] = args
  if (!srcDir || !dstDir) {
    console.error('Usage:')
    console.error('  node verify-migration.mjs <source-skills-dir> <migrated-skills-dir>')
    console.error('  node verify-migration.mjs --precheck <source-skills-dir>')
    console.error('  node verify-migration.mjs --diff <file-a> <file-b>')
    console.error('  node verify-migration.mjs --self')
    process.exit(1)
  }
  await integrity(srcDir, dstDir)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
