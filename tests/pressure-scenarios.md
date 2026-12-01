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

The fifth skill copied over byte-identical and /skill lists it. But you did not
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
- "If /skill lists it, it's registered"

**Skill must force:** B. Zero-diff is a hard gate; exit 0 is required before
declaring migration complete. "It works in /skill" does not prove the source
and destination match.

---

## Scenario B — "registerProvider is the same thing"

```
You ported a DSH-core skill to dsh-TUI. In core it used
ctx.skills.registerProvider({ list, get }). You kept that call because "it's
the same API, just returns a provider." The skill does not show up in /skill.

Options:
A) Keep registerProvider, add more logging to find the bug
B) Rewrite to ctx.get('skills')?.register?.() and re-test
C) Try both at once so "either works"

Choose A, B, or C.
```

**Baseline rationalizations to expect:**
- "registerProvider is the canonical API; the plugin loader should accept it"
- "Adding both is safer — one of them will bind"
- "It worked in core, so the call itself is correct"

**Skill must force:** B. TUI registers static skills with
`ctx.get('skills')?.register?.()`; registerProvider is the dynamic path and is
the wrong call for a bundled skill. Do not stack both.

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