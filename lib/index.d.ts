/**
 * dsh-tui-skill-dev: Plugin development guide skill for dsh-TUI.
 *
 * Registers the plugin-dev skill into the host skill registry.
 *
 * Route A, deliberately: this plugin ships exactly one pure-documentation
 * skill (no scripts/ or references/ sub-resources), so static `register()` is
 * the correct call. For multi-skill bundles or skills with relative
 * resources, the guide's SKILL.md teaches Route B (`registerProvider` +
 * `resourceBase`) — see `references/scaffolding.md` for both templates.
 * @module dsh-tui-skill-dev
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-tui-skill-dev";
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