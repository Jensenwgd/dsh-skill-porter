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
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SKILL_PATH = join(__dirname, '../skills/dsh-tui-skill-dev/SKILL.md');
export const name = 'dsh-tui-skill-dev';
/** Empty schema — plugin takes no configuration. */
export const Config = {};
/**
 * Parse YAML frontmatter from a SKILL.md. Uses a regex that keeps any
 * colon inside the value (e.g. `description: Use: xyz`).
 */
function parseFrontmatter(content) {
    const match = content.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/);
    if (!match)
        return null;
    const fm = {};
    for (const line of match[1].split(/\r?\n/)) {
        const m = line.match(/^(\w+):\s*(.*)$/);
        if (m)
            fm[m[1]] = m[2];
    }
    if (!fm.name)
        return null;
    return {
        name: fm.name,
        description: fm.description ?? '',
        whenToUse: fm.whenToUse,
        body: match[2].trim(),
    };
}
export function apply(ctx) {
    readFile(SKILL_PATH, 'utf-8')
        .then((content) => {
        const parsed = parseFrontmatter(content);
        if (!parsed)
            return;
        ctx.get('skills')?.register?.({
            name: parsed.name,
            description: parsed.description,
            whenToUse: parsed.whenToUse,
            content: parsed.body,
            path: SKILL_PATH,
            provider: name,
            source: 'custom',
        });
    })
        .catch((error) => ctx.get('logger')?.error?.('plugin-dev skill registration failed', error));
}
// Named exports are the official contract. A default export is also provided
// for loaders that read it; verified working in the running TUI.
export default { name, apply };
