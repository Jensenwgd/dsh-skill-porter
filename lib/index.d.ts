/**
 * dsh-tui-plugin-dev: Plugin development guide skill for dsh-TUI.
 *
 * Registers the plugin-dev skill into the host skill registry.
 * @module dsh-tui-plugin-dev
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-tui-plugin-dev";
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