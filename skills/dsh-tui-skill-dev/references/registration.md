# Registration & Migration

How dsh-TUI discovers skills, and how to convert a DSH Core plugin.

## The One Thing That Matters

```typescript
// DSH Core (Desktop / Web)
ctx.skills.registerProvider({
  list: () => [...],
  get: (name) => ...,
})

// dsh-TUI
ctx.get('skills')?.register?.({
  name, description, whenToUse, content, path, provider, source: 'bundled',
})
```

In dsh-TUI, `ctx.get('skills')` returns the skill registry; `register()` takes one fully-formed skill at a time. There is no `list`/`get` provider object, and no lazy resolution — everything is pre-loaded during `apply()`.

**Never** call `registerProvider()` in a dsh-TUI plugin unless you genuinely need dynamic discovery, and if you do, expect it not to work: the registry surface differs.

## Why Host `skill-filesystem` Is Invisible

dsh-TUI runs with a **Preset scope** that shadows the Host layer. Any skill living in a user-level directory (`~/.dsh/skills/`, host skill-filesystem) is not visible from inside a TUI session. Only skills registered by a plugin's `apply()` reach the session.

Practical consequence: a plugin cannot rely on "the user already has these skills installed". It must bundle them under its own `skills/` and register them.

## Migration Checklist

| Step | DSH Core | dsh-TUI | Action |
|---|---|---|---|
| 1 | `ctx.skills.registerProvider({ list, get })` | `ctx.get('skills')?.register?.()` | replace provider with direct registration |
| 2 | `skill-filesystem` in Host layer | shadowed by Preset | bundle `skills/` inside the plugin |
| 3 | dynamic `list()` / `get()` | static `register()` | pre-load everything at startup |
| 4 | `outDir: "lib/types"` | must be `lib` | fix tsconfig |
| 5 | skills resolved from disk on demand | resolved at `apply()` | read file content eagerly |

## Step-by-step

1. **Copy the skills verbatim.** `skills/<name>/SKILL.md`, byte-identical to the source. Do not "improve" them during migration — if the source is a faithful port, byte equality is the acceptance criterion.
2. **Rewrite registration.** Replace `registerProvider` with a directory walk calling `ctx.get('skills')?.register?.()` per skill. See `scaffolding.md` for the full `src/index.ts`.
3. **Update `package.json`.** `name`, `main`, `types`, `exports`, and crucially `files` — every asset directory must be listed.
4. **Update `cordis.patch.yml`.** Both `id` and `name` must equal the new package name.
5. **Update `dsh-plugin.json`.** `id` and `facets.host.entry` must agree.
6. **`outDir: "lib"`.**
7. **Precheck, migrate, verify.**
   ```bash
   node scripts/verify-migration.mjs --precheck <source-skills>
   # migrate
   node scripts/verify-migration.mjs <source-skills> <migrated-skills>
   ```

## Multi-skill Registration

The template in `scaffolding.md` walks `skills/` and registers every subdirectory. Adding a skill is then purely additive: drop in `skills/new-skill/SKILL.md`, rebuild, no code change.

Sorting matters. `readdir` order is filesystem-dependent; sorting by name from `a.name.localeCompare(b.name)` keeps registration order deterministic, which in turn keeps the `/skill` listing stable and makes diff-based tests reproducible.

## Frontmatter Parsing

Use a regex, not `indexOf(':')`:

```typescript
const m = line.match(/^(\w+):\s*(.*)$/)
```

With `indexOf(':')`, a value containing a colon — `description: Use when X: do Y` — gets truncated at the first colon inside the value. The regex form keeps everything after the key delimiter.

## provider Field

```typescript
export const name = 'dsh-tui-my-plugin'
// ...
ctx.get('skills')?.register?.({
  // ...
  provider: name,       // not 'my-plugin' as a literal
})
```

Referencing the exported constant means one rename updates both the package identity and every registration's provenance. A hardcoded string drifts silently.

## Choosing the Migration Source

**Prefer an already platform-adapted source over the upstream original.**

If DSH-core ships an adapted version of the skill you want (with harness mappings, platform-specific sections, substitution notes), migrate from that. The adaptation layer arrives for free and the result works out of the box.

If you migrate from the upstream original instead, every place that needs adaptation is still unadapted: harness mapping tables lack a DSH column, tool-invocation guidance references Claude Code or Codex conventions, and Windows-specific notes are missing. You then have to write that layer yourself, which is exactly the work that introduces divergence from "100% faithful port".

Decision rule:

1. Does DSH-core already ship this skill, adapted? → use it as source.
2. No? → use upstream, and accept that you now own the adaptation layer.

This also settles where platform-mapping files belong: they are inherited from the adapted source, not hand-written during a pure upstream migration.
