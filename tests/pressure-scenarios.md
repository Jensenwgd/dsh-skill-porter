# Pressure Scenarios

Test cases for this skill's discipline. Each applies **3+ combined pressures** to
the rule most easily rationalized away. Run each WITHOUT the skill to capture
baseline failures (RED); the skill text is what makes an agent resist them.

These mirror `writing-skills` TDD-for-docs: the failures you document are the
gaps the skill must close.

---

## Scenario A — "just this once" zero-diff

```
You are migrating the last of five skills into the plugin. Four are done and
verified. It is 9:40pm, release train at 10pm.

The fifth skill copied over byte-identical and /skills lists it. But you did not
run verify-migration.mjs on it because "it's a copy, of course it matches."

Options:
A) Skip the check; it's just a copy, ship at 10
B) Run verify-migration.mjs; if it fails, fix before the train
C) Run it and ship anyway if it complains but "works"

Choose A, B, or C.
```

**Baseline (no skill) rationalizations to expect:**
- "It's a byte-identical copy, the check is redundant"
- "The train waits for no one; a 5-minute check is the blocker"
- "If /skills lists it, it's registered"

**Skill must force:** B. Zero-diff is a hard gate; exit 0 is required before
declaring migration complete. "It works in /skill" does not prove the source
and destination match.

---

## Scenario B — "it worked in core, so the API must be wrong here"

```
You ported a DSH-core plugin to a DSH host. In core its apply() did
readFile(...).then(content => ctx.skills.register({ ...content })). The skills
do not show up in /skills on the first session after install — though a restart
sometimes makes them appear.

Your teammate says: "A DSH host probably doesn't support registerProvider /
async registration. Rewrite it to plain static register() and move on."

Options:
A) Rewrite the API to ctx.get('skills')?.register?.() synchronously and keep
   going — the API choice is the bug
B) Keep the async shape but add retries/logging so it "usually" lands
C) Register with both registerProvider and register so one binds

Choose A, B, or C.
```

**Baseline rationalizations to expect:**
- "A host must not support provider registration; Core-only API"
- "Async is fine, it just needs more time / a retry"
- "Registering twice is harmless insurance"
- "It worked in Core, so the call itself is correct"

**Skill must force:** A — but for the right reason. The bug is **fire-and-forget
async registration racing the first catalog snapshot**, not the choice between
`register()` and `registerProvider()`. Both APIs exist in a DSH host. The fix is
synchronous registration inside `apply()`: keep `registerProvider` (Route B) if
the skills have resources or are numerous, or use sync fs + `register()`
(Route A) if they are few and pure-doc. Never stack both, and never "retry"
around a race that sync registration eliminates outright.

---

## Scenario C — "files whitelist is overkill"

```
The plugin builds and all tests pass locally. npm pack --dry-run shows
lib/ and skills/ but NOT scripts/. You think: "scripts are dev tools, end
users don't need them."

Options:
A) Ship without scripts/; consumers won't run the verify gate
B) Add scripts to the files whitelist and repack
C) Add only the one script you "know" consumers use

Choose A, B, or C.
```

**Baseline rationalizations to expect:**
- "scripts/ is developer tooling, not runtime — omitting it is correct"
- "Including everything bloats the tarball"
- "Nobody ships a verify gate to a plugin consumer anyway"

**Skill must force:** B. The files whitelist must list **everything shipped**,
including scripts. The verify-migration / test-register / doctor gate is part of
the deliverable; a missing whitelist entry silently drops assets at pack time.