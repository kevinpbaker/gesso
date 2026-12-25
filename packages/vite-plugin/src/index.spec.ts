import { describe, expect, it } from 'vitest';
import { build } from 'vite';

import { gesso, localAgentPart, pageMemory } from './index.ts';

/** The plugin's `config` hook, called the way Vite calls it. */
function configOf(plugin: ReturnType<typeof gesso>): unknown {
  const hook = plugin.config as unknown as (config: object, env: object) => unknown;
  return hook({}, { command: 'serve', mode: 'development' });
}

describe('the conditions dependencies resolve with', () => {
  it("prefers a dependency's worker build to its browser one", () => {
    // decode-named-character-reference's browser build reaches for
    // `document`, and a render worker that imported a markdown parser
    // died on start. Its worker build is listed first.
    const conditions = (configOf(gesso()) as { resolve: { conditions: string[] } }).resolve.conditions;
    expect(conditions[0]).toBe('worker');
    expect(conditions).toContain('browser');
  });

  it("takes rxjs's build for modern browsers, not its ES5 one", async () => {
    const built = (await build({
      configFile: false,
      logLevel: 'silent',
      root: import.meta.dirname,
      plugins: [
        gesso({ channelSchemas: false, agent: false }),
        {
          name: 'entry',
          enforce: 'pre',
          resolveId: id => (id.endsWith('rxjs-entry') ? `${import.meta.dirname}/rxjs-entry.js` : undefined),
          load: id => (id.endsWith('rxjs-entry.js') ? "export { Subject } from 'rxjs';" : undefined)
        }
      ],
      build: { write: false, lib: { entry: 'rxjs-entry', formats: ['es'], fileName: 'out' } }
    })) as unknown as readonly { output: readonly { moduleIds?: readonly string[] }[] }[];
    const rxjs = built[0]!.output.flatMap(chunk => chunk.moduleIds ?? []).filter(id => id.includes('/rxjs/'));
    expect(rxjs.length).toBeGreaterThan(0);
    expect(rxjs.filter(id => id.includes('/dist/esm5/'))).toEqual([]);
  });

  it('leaves them alone when asked to', () => {
    expect((configOf(gesso({ workerConditions: false })) as { resolve?: unknown }).resolve).toBeUndefined();
  });
});

describe('the format workers are built in', () => {
  it('is ES modules, so a worker can load a chunk on demand', () => {
    // Vite's default is IIFE, which cannot split: a dynamic import in
    // the render worker was inlined into it.
    expect((configOf(gesso()) as { worker: { format: string } }).worker.format).toBe('es');
  });

  it("is the application's when it chose one", () => {
    const hook = gesso().config as unknown as (config: object, env: object) => { worker?: unknown };
    expect(hook({ worker: { format: 'iife' } }, { command: 'build', mode: 'production' }).worker).not.toHaveProperty(
      'format'
    );
  });
});

describe('what the dev server tells an agent itself', () => {
  it("tells the application's instructions with the catalog off as well as on", () => {
    expect(localAgentPart(null, undefined)).toBeNull();
    const alone = localAgentPart(null, 'Use the sheet_ tools.');
    expect(alone?.instructions).toBe('Use the sheet_ tools.');
    expect(alone?.tools).toEqual([]);
    const both = localAgentPart({ call: async () => ({}) }, 'Use the sheet_ tools.');
    expect(both?.instructions).toMatch(/components[\s\S]*\n\nUse the sheet_ tools\.$/);
    expect(both?.tools.length).toBeGreaterThan(0);
  });
});

describe("what a project's page last listed", () => {
  it('is read by a server in a new process, from the file it was kept in', async () => {
    // An agent host renews its servers in new processes: a renewed server listed only its own tools until the page
    // answered, and an agent whose list was asked as the page reloaded kept library_* alone (budsense-mockz D21).
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const folder = mkdtempSync(join(tmpdir(), 'gesso-page-memory-'));
    try {
      const file = join(folder, 'cache', 'gesso-agent-page.json');
      const page = {
        tools: [{ name: 'screen_check' }, { name: 'build_compare' }],
        instructions: 'Read the board first.'
      };
      pageMemory('/projects/design', file).write(page);
      // Another process has nothing in the module: a root this one never saw stands for it.
      expect(pageMemory('/projects/design-in-a-new-process', file).read()).toEqual(page);
      expect(pageMemory('/projects/never-listed', join(folder, 'none.json')).read()).toBeUndefined();
      expect(pageMemory('/projects/no-file').read()).toBeUndefined();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
