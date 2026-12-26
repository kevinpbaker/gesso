import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build, createServer, type Rolldown } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';

import { gesso, type GessoPluginOptions } from './index.ts';

const undo: (() => unknown)[] = [];

afterEach(async () => {
  for (const step of undo.splice(0).reverse()) {
    await step();
  }
});

/** An application on disk, with stand-ins for the packages it has installed. */
function application(...installed: readonly string[]): string {
  // Outside the repository: the plugin leaves everything under node_modules alone.
  const root = mkdtempSync(join(tmpdir(), 'gesso-page-'));
  undo.push(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['gesso-framework', ...installed]) {
    const folder = join(root, 'node_modules', name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, type: 'module', exports: './index.js' }));
    writeFileSync(join(folder, 'index.js'), `export const createApp = () => ${JSON.stringify(`this is ${name}`)};\n`);
  }
  writeFileSync(join(root, 'worker.ts'), 'console.log(1);\n');
  writeFileSync(join(root, 'main.ts'), "import { createApp } from 'gesso-framework';\ncreateApp().mount('#app');\n");
  return root;
}

const plugin = (options: GessoPluginOptions) => gesso({ channelSchemas: false, agent: false, ...options });

/** The shell as a dev server sends it, and what the server warned of on the way. */
async function served(root: string, options: GessoPluginOptions = {}): Promise<{ code: string; warned: string }> {
  const warned: string[] = [];
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [plugin(options)]
  });
  undo.push(() => server.close());
  server.config.logger.warn = message => warned.push(message);
  return { code: (await server.transformRequest('/main.ts'))!.code, warned: warned.join('\n') };
}

describe('the devtools in the page', () => {
  it('are put there by a dev server, and by no build', async () => {
    const root = application('gesso-devtools');
    const { code } = await served(root);
    expect(code).toContain('__gessoDevtools(createApp(');
    expect(code).toMatch(/import\("[^"]*gesso-devtools[^"]*"\)\.then\(\(\{ mountDevtools \}\)/);

    const built = (await build({
      configFile: false,
      logLevel: 'silent',
      root,
      plugins: [plugin({ devtools: true })],
      build: { write: false, minify: false, rolldownOptions: { input: join(root, 'main.ts') } }
    })) as Rolldown.RolldownOutput;
    const text = built.output.map(file => ('code' in file ? file.code : String(file.source))).join('\n');
    expect(text).toContain('this is gesso-framework');
    expect(text).not.toMatch(/devtools/i);
  });

  it('are left out when they are turned off, whatever the overlay does', async () => {
    const root = application('gesso-devtools');
    expect((await served(root, { devtools: false })).code).not.toContain('mountDevtools');
    expect((await served(root, { overlay: false, devtools: { button: false } })).code).toContain('{ "button": false }');
  });

  it('are left out of a project without the package, which is told only if it asked for them', async () => {
    const root = application();
    const quiet = await served(root, { overlay: false });
    expect(quiet.code).not.toContain('devtools');
    expect(quiet.warned).toBe('');
    const asked = await served(root, { overlay: false, devtools: true });
    expect(asked.code).not.toContain('mountDevtools');
    expect(asked.warned).toContain('gesso-devtools is not installed');
  });
});
