/**
 * dsh-tui-plugin-dev: Plugin development guide skill for dsh-TUI.
 *
 * Registers the plugin-dev skill into the host skill registry.
 * @module dsh-tui-plugin-dev
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const name = 'dsh-tui-plugin-dev';
export function apply(ctx) {
    // Register the plugin-dev skill
    const skillPath = join(__dirname, '../skills/dsh-tui-plugin-dev/SKILL.md');
    readFile(skillPath, 'utf-8').then(content => {
        const match = content.match(/^---[\r\n]+([\s\S]*?)[\r\n]+---[\r\n]+([\s\S]*)$/);
        if (!match)
            return;
        const fm = {};
        for (const line of match[1].split(/\r?\n/)) {
            const i = line.indexOf(':');
            if (i > 0)
                fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
        }
        if (!fm.name)
            return;
        ctx.get('skills')?.register?.({
            name: fm.name,
            description: fm.description ?? '',
            whenToUse: fm.whenToUse,
            content: match[2].trim(),
            path: join(__dirname, '../skills/dsh-tui-plugin-dev/SKILL.md'),
            provider: 'dsh-tui-plugin-dev',
            source: 'bundled',
        });
    }).catch(() => { });
}
export default { name, apply };
