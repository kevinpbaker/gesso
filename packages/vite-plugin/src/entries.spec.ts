import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build, type Rolldown } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';

import { gesso } from './index.ts';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * The shell as a build writes it, for an application whose files beside
 * `main.ts` are these. The build runs over real files, because which
 * names resolve is the bundler's answer and not the plugin's.
 */
async function shellOf(...files: readonly string[]): Promise<string> {
  // Outside the repository: the plugin leaves everything under node_modules alone.
  const root = mkdtempSync(join(tmpdir(), 'gesso-entries-'));
  made.push(root);
  mkdirSync(join(root, 'src'));
  writeFileSync(
    join(root, 'src/main.ts'),
    "import { createApp } from 'gesso-framework';\ncreateApp().mount('#app');\n"
  );
  for (const file of files) {
    writeFileSync(join(root, 'src', file), `console.log(${JSON.stringify(`this is ${file}`)});\n`);
  }
  const built = (await build({
    configFile: false,
    logLevel: 'silent',
    root,
    plugins: [gesso({ channelSchemas: false, agent: false })],
    build: {
      write: false,
      minify: false,
      rolldownOptions: { input: join(root, 'src/main.ts'), external: ['gesso-framework'] }
    }
  })) as Rolldown.RolldownOutput;
  return built.output.map(file => ('code' in file ? file.code : String(file.source))).join('\n');
}

describe('finding the worker entries', () => {
  it.each(['RenderWorker', 'render.worker', 'app.render.worker', 'worker'])(
    'finds a render worker called %s with either ending',
    async name => {
      expect(await shellOf(`${name}.ts`)).toContain(`this is ${name}.ts`);
      expect(await shellOf(`${name}.tsx`)).toContain(`this is ${name}.tsx`);
    }
  );

  it.each(['AppWorker', 'app.worker', 'app.logic.worker'])(
    'finds an application worker called %s with either ending',
    async name => {
      expect(await shellOf('worker.ts', `${name}.ts`)).toContain(`this is ${name}.ts`);
      expect(await shellOf('worker.ts', `${name}.tsx`)).toContain(`this is ${name}.tsx`);
    }
  );

  it('takes the name that says what the file is over the generic one, whatever they end in', async () => {
    const shell = await shellOf('render.worker.tsx', 'worker.ts');
    expect(shell).toContain('this is render.worker.tsx');
    expect(shell).not.toContain('this is worker.ts');
  });

  it('names every file it looked for when there is none', async () => {
    await expect(shellOf()).rejects.toThrow(/found no render worker .*\.\/worker\.ts, \.\/worker\.tsx/);
  });
});
