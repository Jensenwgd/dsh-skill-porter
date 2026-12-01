# tests

Pressure scenarios that verify the skill's discipline holds up when an agent is
rationalizing about skipping a gate. These are TDD test cases for the process
documentation, not unit tests of code. See `pressure-scenarios.md`.

## Run the automated gate

```bash
pnpm verify          # doctor.mjs — 4 checks, hard gate
node tests/run-gates.mjs   # same checks + explicit skill-size assertion, one verdict
```

`pnpm verify` is the publish gate: every check must exit 0.
