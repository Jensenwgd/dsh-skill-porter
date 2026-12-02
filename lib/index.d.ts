/**
 * dsh-tui-skill-porter: Plugin development guide skill for dsh-TUI.
 *
 * Registers the plugin-dev skill into the host skill registry.
 *
 * Route A, deliberately: this plugin ships a single skill and uses the
 * minimal `register()` shape. Its one skill carries a `references/` set;
 * per the guide's routing table that leans Route B, but Route A can serve a
 * few skills with sub-resources by carrying `resourceBase` (rule 2). This
 * repo does exactly that: the `register()` call passes `resourceBase` so the
 * model resolves `references/` against an injected Base directory rather than
 * a hardcoded install path.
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
/**
 * Declared as a type/value pair with the same name (declaration merge) so the
 * host can read both the schema type and the empty value: `Config` is the
 * config schema (Record<string, never> = no keys), `Config = {}` is the
 * instance the plugin passes when registering.
 */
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