# Registration & Migration

How DSH hosts discover skills, and how to package a skill as a DSH plugin.

## The One Thing That Matters

`ctx.skills` exposes **both** entry points on every DSH host — Core, TUI, Web, Desktop. They are two shapes of the same registry, not different capabilities:

```typescript
// Route A: static, per-skill registration (few pure-doc skills)
ctx.get('skills')?.register?.({
  name, description, whenToUse, content, path, provider, source: 'custom',
  resourceBase: { kind: 'directory', path: skillDir },   // optional, supported
})

// Route B: provider with lazy bodies (many skills, or skills with resources)
ctx.skills.registerProvider(() => ({
  name,                       // provider name, not a skill name
  async list() { ... },       // light catalog: summaries only, no bodies
  async get(candidate) { ... } // lazy load: body + resourceBase on demand
}))
```

The `SkillRegistration` type (`@deepseek-ai/dsh-skill@0.2.2-rc.5`) is
`Omit<SkillDefinition, 'invocation' | 'provider'>`, and `SkillDefinition` carries
`resourceBase`. So `register()` **can** take `resourceBase`; historically the
calling sites just didn't pass it.

## The Real Decision: Route A vs Route B

Choose by **skill shape**, not by "Core vs TUI":

| Signal | Route |
|---|---|
| 1–3 skills, Markdown only, no relative refs | A |
| any skill references `scripts/`, `references/`, assets | B |
| 10+ skills, or catalog token cost matters | B |
| porting a Core plugin that already calls `registerProvider` | keep B — it works on DSH hosts |
| porting a tiny pure-doc bundle | A keeps the code smallest |

- **Route A** preloads every body at startup. Simple, one file read per skill.
- **Route B** advertises a light catalog (`list()`) and reads bodies on demand (`get()`), plus `resourceBase` so relative paths resolve. This mirrors the official `dsh-superpowers-preset` reference implementation.

**Never stack both routes for the same skill** — two entries for one name create duplicate or shadowed catalog rows.

## Four Rules That Hold on Both Routes

1. **Register synchronously inside `apply()`.** `readFile().then(register)` and fire-and-forget `walk().catch()` race the first catalog snapshot — if the snapshot happens first, the skill never appears in `/skills`. Use sync `registerProvider()` (Route B), or sync fs calls (Route A).
2. **Carry `resourceBase` whenever the skill references relative paths.** `renderSkillContent` renders a "Base directory for this skill: …" hint from it, so the model can actually run `scripts/...` with its bash tool.
3. **`source: 'custom'`** for plugin-supplied skills. `'bundled'` is reserved for what ships with DSH itself and misranks the catalog.
4. **`provider: name`** referencing the exported constant, never a hardcoded string.

## Layers: Only Same-Name Shadows

The registry is host + per-scope layered; **the nearest layer's entry wins a duplicate skill name outright**. It does **not** hide the whole Host layer: when both layers register a same-named skill, the nearer one wins and the Host entry is shadowed (not deleted).

Caveat on directory discovery: that precedence is about *registered* entries. Some DSH hosts disable auto-discovery of user-level skill dirs (`~/.dsh/skills/` or `~/.agents/skills/`, project `.agents/skills/`) — files dropped there are **not** auto-registered, there is nothing to shadow until a plugin registers the skill. Do not claim "user skill dirs just work"; they only work where the host enables discovery.

Practical consequence: bundle the skills under the plugin's own `skills/` so provenance is explicit.

## Step-by-step (both routes)

1. **Copy the skills verbatim.** `skills/<name>/SKILL.md`, byte-identical to the source. Do not "improve" them during migration — byte equality is the acceptance criterion.
2. **Choose the route** by the table above, then rewrite registration. Route B template: `scaffolding.md` §Route B Template. Route A template: §Route A Template.
3. **Update `package.json`.** `name`, `main`, `types`, `exports`, and crucially `files` — every asset directory must be listed.
4. **Update `cordis.patch.yml`.** Both `id` and `name` must equal the new package name.
5. **Update `dsh-plugin.json`.** `id` and `facets.host.entry` must agree with the package, and every field `check-manifest.mjs` requires must be present — `name`, `version` (equal to `package.json`), `manifestVersion`, `facets.host.apiVersion`, `requires`, `permissions`, `contributes`, `subscriptions`. Copy the full shape from `scaffolding.md` §dsh-plugin.json; a minimal `{$schema,id,facets}` object fails the gate.
6. **`outDir: "lib"`.**
7. **Precheck, migrate, verify.**
   ```bash
   node scripts/verify-migration.mjs --precheck <source-skills>
   # migrate
   node scripts/verify-migration.mjs <source-skills> <migrated-skills>
   ```

## Multi-skill Registration

Both templates walk `skills/` and handle every subdirectory. Adding a skill is purely additive: drop in `skills/new-skill/`, rebuild, no code change.

Sorting matters. `readdir` order is filesystem-dependent; `a.name.localeCompare(b.name)` keeps registration order deterministic, which keeps the `/skills` listing stable and makes diff-based tests reproducible.

## Frontmatter Parsing

Use a regex, not `indexOf(':')`:

```typescript
const m = line.match(/^(\w+):\s*(.*)$/)
```

With `indexOf(':')`, a value containing a colon — `description: Use when X: do Y` — gets truncated at the first colon inside the value. The regex form keeps everything after the key delimiter. Handle quoted scalars and BOM: see `scaffolding.md` §Route B Template (`decodeScalar`, BOM strip).

## provider Field

```typescript
export const name = 'dsh-my-plugin'
// ...
provider: name,       // not 'my-plugin' as a literal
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
