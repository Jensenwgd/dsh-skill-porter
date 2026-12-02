/**
 * dsh-tui-skill-porter: Plugin development guide skill for dsh-TUI.
 *
 * Registers the plugin-dev skill into the host skill registry.
 *
 * Route A, deliberately: this plugin ships a single skill and uses the
 * minimal `register()` shape. Its one skill carries a `references/` set;
 * the SKILL.md body resolves those relative resources through a hardcoded
 * base-directory path (the packaged `node_modules/dsh-tui-skill-porter/skills/…`
 * path + a Step 0 `ls` of the references/ dir), which is a legitimate Route A
 * variant. A more robust alternative — carrying `resourceBase` on the
 * `register()` call (rule 2) so the model resolves references against an
 * injected Base directory — is documented in SKILL.md and recommended; it is
 * not used here so this repo stays the smallest Route A example.
 *
 * Registration is SYNCHRONOUS inside apply() — readFileSync, no promises —
 * per this guide's own iron rule (SKILL.md rule 1): an async registration
 * races the first catalog snapshot and the skill silently never appears.
 * Route B (`registerProvider` + `resourceBase`) is taught for multi-skill
 * bundles or lazy loading — see `references/scaffolding.md` for both.
 * @module dsh-tui-skill-porter
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-tui-skill-porter";
/** No configurable knobs; plugin has no settings. */
export type Config = Record<string, never>;
/** Empty schema — plugin takes no configuration. */
export declare const Config: {};
export declare function apply(ctx: Context): void;
declare const _default: {
    name: string;
    apply: typeof apply;
};
export default _default;
//# sourceMappingURL=index.d.ts.map