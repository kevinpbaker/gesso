import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * What only `gesso-devtools` says, in strings a minifier keeps: the hook
 * it leaves on the window, and the name on what it puts in the page.
 */
const TRACES = ['__GESSO_DEVTOOLS__', 'gesso-devtools'];

/**
 * The scripts under a built application's folder that carry the
 * devtools. A build made for people has to have none, and one made for
 * developing has to have some, or this looks for the wrong thing.
 */
export function devtoolsIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.(?:js|html)$/.test(file))
    .filter(file => {
      const text = readFileSync(join(folder, file), 'utf8');
      return TRACES.some(trace => text.includes(trace));
    });
}
