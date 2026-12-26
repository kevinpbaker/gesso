/**
 * The devtools, in the page of a new application.
 *
 * Makes an application with `create-gesso-app`, from this checkout's
 * packages, and does not touch it: its dev server is what a person gets
 * who typed the two commands the CLI printed. Then
 * `scripts/devtools-probe/devtools.pw.ts` opens the devtools there in
 * Chromium, Firefox and WebKit, and looks for them in the build, where
 * they must not be.
 *
 * Needs Playwright's own browsers: `pnpm exec playwright install`.
 *
 *   node scripts/check-devtools.ts
 *   node scripts/check-devtools.ts --no-build    # trust the built dist
 *   node scripts/check-devtools.ts --no-browser  # everything but the browsers
 *   node scripts/check-devtools.ts --keep        # leave the project behind
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { waitFor } from './lib/devtools.ts';
import { devtoolsIn } from './lib/devtoolsTrace.ts';

const PORTS = { dev: 5191, preview: 5192 };
const root = join(import.meta.dirname, '..');
const servers: ChildProcess[] = [];

function run(command: string, args: string[], cwd: string, env: Record<string, string> = {}): void {
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
}

/** Starts one of the project's servers, in a process group of its own so that Vite stops with it. */
async function serve(script: 'dev' | 'preview', app: string): Promise<string> {
  const url = `http://localhost:${PORTS[script]}/`;
  servers.push(
    spawn('npm', ['run', '--silent', script, '--', '--port', String(PORTS[script]), '--strictPort'], {
      cwd: app,
      stdio: 'ignore',
      detached: true
    })
  );
  await waitFor(`npm run ${script}`, async () => ((await fetch(url)).ok ? true : undefined), 60_000);
  return url;
}

async function main(): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'gesso-devtools-'));
  const app = join(work, 'my-app');
  try {
    console.log('making an application…');
    const cli = join('packages', 'create-gesso-app', 'bin', 'create-gesso-app.ts');
    const build = process.argv.includes('--no-build') ? ['--no-build'] : [];
    run('node', [cli, app, '--name', 'my-app', '--local', ...build], root);
    run('npm', ['install', '--no-audit', '--no-fund', '--loglevel', 'error'], app);

    console.log('building it…');
    run('npm', ['run', '--silent', 'build', '--', '--logLevel', 'warn'], app);
    const found = devtoolsIn(join(app, 'dist'));
    if (found.length > 0) {
      throw new Error(`The build carries the devtools, in ${found.join(', ')}.`);
    }
    console.log('  the build carries no devtools');

    const [dev, built] = await Promise.all([serve('dev', app), serve('preview', app)]);
    if (!process.argv.includes('--no-browser')) {
      run('npx', ['playwright', 'test', '-c', 'scripts/devtools-probe/playwright.config.ts'], root, {
        DEVTOOLS_DEV: dev,
        DEVTOOLS_BUILT: built,
        DEVTOOLS_APP: app
      });
    }
    console.log('\ndevtools check ok: a new application has them while it is developed, and not once it is built.');
  } finally {
    for (const server of servers) {
      try {
        process.kill(-server.pid!, 'SIGTERM');
      } catch {
        server.kill();
      }
    }
    if (process.argv.includes('--keep')) {
      console.log(`project kept at ${app}`);
    } else {
      rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}

main().catch(error => {
  console.error(`\ndevtools check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
