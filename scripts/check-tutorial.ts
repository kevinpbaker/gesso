/**
 * The tutorial, followed.
 *
 * `apps/docs/guide/tutorial.md` promises that a reader who does what it
 * says ends up with an app that works. This does what it says: it reads
 * the page's code blocks in order (`lib/tutorial.ts`), starts from an
 * empty directory, writes each file, makes each change and runs each
 * command, with the dev server running throughout as the page asks.
 * After each step it checks the types and tries in Chrome what the page
 * tells the reader to try. At the end it serves the build and reloads a
 * screen by its url, which is the part a static host gets wrong.
 *
 * The app's own specs cover the rest (`TutorialExample.spec.ts`), but
 * against the packages' source and with the data in the same thread.
 * Only here do two real workers, the browser's file storage, the
 * published shape of the packages and the page's own words meet.
 *
 * The packages come from this checkout, as in `check-scaffold.ts`, so
 * the gate is about the working tree. `--published` runs the page's
 * commands to the letter instead, which is what a reader gets today:
 * run it before a release changes the page, or when a reader is stuck.
 *
 *   node scripts/check-tutorial.ts
 *   node scripts/check-tutorial.ts --no-build     # trust the built dist
 *   node scripts/check-tutorial.ts --published    # the packages on npm
 *   node scripts/check-tutorial.ts --no-browser   # everything but the trying
 *   node scripts/check-tutorial.ts --keep         # leave the project behind
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium, type Locator, type Page } from 'playwright-core';

import { findChrome, waitFor } from './lib/devtools.ts';
import { applyChange, tutorialSteps } from './lib/tutorial.ts';

/** Not Vite's own, which belong to whatever the developer already has running. */
const PORTS = { dev: 5187, preview: 5188 };
const root = join(import.meta.dirname, '..');
const published = process.argv.includes('--published');
const keep = process.argv.includes('--keep');
const build = !process.argv.includes('--no-build');
const browserless = process.argv.includes('--no-browser');

const servers: ChildProcess[] = [];

function run(command: string, args: string[], cwd: string): void {
  execFileSync(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
}

/** Chrome's whole path: Playwright starts a file, where a shell would look a name up. */
function chromePath(): string {
  return execFileSync('which', [findChrome()], { encoding: 'utf8' }).trim();
}

/** Starts one of the project's servers, in a process group of its own so that Vite stops with it. */
async function serve(script: 'dev' | 'preview', app: string): Promise<void> {
  const port = PORTS[script];
  servers.push(
    spawn('npm', ['run', '--silent', script, '--', '--port', String(port), '--strictPort'], {
      cwd: app,
      stdio: 'ignore',
      detached: true
    })
  );
  await waitFor(
    `npm run ${script}`,
    async () => ((await fetch(`http://localhost:${port}/`)).ok ? true : undefined),
    60_000
  );
}

/** `gesso-testing` from this checkout, which the web template does not bring. */
function packTesting(app: string): string {
  const into = join(app, 'vendor', 'testing');
  mkdirSync(into, { recursive: true });
  execFileSync('pnpm', ['pack', '--pack-destination', into], { cwd: join(root, 'packages/testing'), stdio: 'ignore' });
  return `./vendor/testing/${readdirSync(into)[0]}`;
}

/**
 * Runs one line of the page. Each changes only what it must to run here:
 * nobody to answer npm's question, a port of our own, and, unless the
 * check is of what npm has, this checkout's packages.
 */
async function follow(command: string, at: { cwd: string }): Promise<void> {
  console.log(`  $ ${command}`);
  const [program, ...args] = command.split(' ');
  if (program === 'cd') {
    at.cwd = join(at.cwd, args[0]!);
  } else if (command.startsWith('npm create gesso-app@latest ')) {
    if (published) {
      run('npm', ['create', '--yes', ...args.slice(1)], at.cwd);
      return;
    }
    const cli = join(root, 'packages/create-gesso-app/bin/create-gesso-app.ts');
    run('node', [cli, join(at.cwd, args[2]!), '--local', ...(build ? [] : ['--no-build'])], root);
  } else if (command === 'npm run dev' || command === 'npm run preview') {
    await serve(args[1] as 'dev' | 'preview', at.cwd);
  } else if (!published && args.includes('gesso-testing')) {
    const testing = packTesting(at.cwd);
    run(
      program!,
      args.map(arg => (arg === 'gesso-testing' ? testing : arg)),
      at.cwd
    );
  } else {
    run(program!, args, at.cwd);
  }
}

/** The app as a person has it: what it says, through the mirror a screen reader reads, and a real pointer and keys. */
class Reader {
  private readonly page: Page;
  private readonly origin: string;

  constructor(page: Page, origin: string) {
    this.page = page;
    this.origin = origin;
  }

  async visit(path: string): Promise<void> {
    await this.page.goto(this.origin + path);
  }

  async reload(): Promise<void> {
    // The page says a change is saved about a quarter of a second after it is made.
    await this.page.waitForTimeout(1000);
    await this.page.reload();
  }

  async back(): Promise<void> {
    await this.page.goBack();
  }

  /** Waits until every one of these is on the screen, and none of `gone` is. */
  async sees(words: readonly string[], gone: readonly string[] = []): Promise<void> {
    let last = '';
    try {
      await waitFor(
        'the screen',
        async () => {
          last = await this.words();
          return words.every(word => last.includes(word)) && !gone.some(word => last.includes(word)) ? true : undefined;
        },
        15_000
      );
    } catch {
      throw new Error(
        `The screen at ${this.page.url()} should say ${JSON.stringify(words)}` +
          `${gone.length > 0 ? ` and not ${JSON.stringify(gone)}` : ''}. It says: ${last || 'nothing'}`
      );
    }
  }

  async press(role: 'button' | 'link' | 'radio', name: string): Promise<void> {
    await this.point(this.control(role, name));
  }

  async type(field: string, text: string): Promise<void> {
    await this.point(this.control('textbox', field));
    await this.page.keyboard.type(text);
  }

  async key(name: string): Promise<void> {
    await this.page.keyboard.press(name);
  }

  isAt(path: string): void {
    if (new URL(this.page.url()).pathname !== path) {
      throw new Error(`The address bar should be at ${path}, and it is at ${this.page.url()}.`);
    }
  }

  private control(role: 'button' | 'link' | 'radio' | 'textbox', name: string): Locator {
    return this.page.locator('[data-gesso-semantics]').getByRole(role, { name, exact: true });
  }

  /** Text, and the names of controls, which the mirror keeps in `aria-label`. */
  private words(): Promise<string> {
    return this.page.evaluate(() => {
      const mirror = document.querySelector('[data-gesso-semantics]');
      const labels = Array.from(mirror?.querySelectorAll('[aria-label]') ?? [], each =>
        each.getAttribute('aria-label')
      );
      return [mirror?.textContent ?? '', ...labels].join(' | ');
    });
  }

  /** Presses the canvas where a control is, once the control has stopped moving. */
  private async point(control: Locator): Promise<void> {
    let last = '';
    const box = await waitFor(
      `${control} to hold still`,
      async () => {
        const now = await control.boundingBox({ timeout: 1000 });
        const still = now !== null && now.width > 0 && JSON.stringify(now) === last;
        last = JSON.stringify(now);
        return still ? now : undefined;
      },
      15_000
    );
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
}

/** What each step ends by telling the reader to try, by its number. */
const TRIES: Record<number, (reader: Reader) => Promise<void>> = {
  1: async reader => {
    await reader.visit('/');
    await reader.sees(['Clicks: 0']);
    await reader.press('button', 'Add one');
  },
  3: async reader => {
    await reader.visit('/');
    await reader.sees(['Celadon', 'Rutile blue', 'Iron red']);
    await reader.type('Find a glaze', 'blue');
    await reader.sees(['Rutile blue'], ['Celadon', 'Iron red']);
  },
  4: async reader => {
    await reader.visit('/');
    await reader.press('link', 'Rutile blue');
    await reader.press('radio', 'Keep');
    await reader.type('Notes', 'Runs at the rim.');
    await reader.sees(['Runs at the rim.']);
    await reader.reload();
    reader.isAt('/glazes/rutile-blue');
    await reader.sees(['Rutile blue', 'Runs at the rim.']);
    await reader.back();
    await reader.sees(['Celadon', 'Iron red'], ['Untested']);
  },
  5: async reader => {
    await reader.visit('/');
    await reader.press('link', 'New glaze');
    await reader.press('button', 'Add glaze');
    await reader.sees(['Give the glaze a name']);
    await reader.type('Name', 'Oribe green');
    await reader.press('button', 'Add glaze');
    await reader.sees(['Oribe green', 'Celadon']);
    reader.isAt('/');
  },
  6: async reader => {
    await reader.visit('/');
    await reader.press('link', 'Iron red');
    await reader.press('button', 'Delete');
    await reader.sees(['Delete Iron red?']);
    await reader.key('Escape');
    await reader.sees(['All glazes'], ['Delete Iron red?']);
    await reader.press('button', 'Delete');
    await reader.press('button', 'Delete it');
    await reader.sees(['Oribe green', 'Celadon', 'Rutile blue'], ['Iron red']);
  },
  8: async reader => {
    await reader.visit('/');
    await reader.sees(['Celadon', 'Rutile blue', 'Iron red'], ['Oribe green']);
    await reader.visit('/glazes/celadon');
    await reader.sees(['Pools well in carved lines.']);
    await reader.reload();
    await reader.sees(['Pools well in carved lines.']);
  }
};

async function main(): Promise<void> {
  // Found first, so a machine without a browser fails in a sentence rather than after an install.
  const chrome = browserless ? undefined : chromePath();
  const work = mkdtempSync(join(tmpdir(), 'gesso-tutorial-'));
  const at = { cwd: work };
  const browser = chrome === undefined ? undefined : await chromium.launch({ executablePath: chrome });
  const problems: string[] = [];
  try {
    const page = await browser?.newPage({ viewport: { width: 900, height: 700 } });
    page?.on('pageerror', error => problems.push(error.message));
    page?.on('console', message => {
      const { url } = message.location();
      // Chrome asks every site for an icon, and a new project has none. And a step that is the first to import part of a
      // package makes Vite bundle the packages again: what the page asks for just then is turned away, and Vite reloads
      // the page. An address with a version on it is answered "504 (Outdated Optimize Dep)". The files the packages
      // share have a hash in their name and no version, and the new bundle names them afresh: those are a plain 404.
      const expected =
        url.endsWith('/favicon.ico') ||
        (url.includes('/.vite/deps/') && message.text().includes('Outdated Optimize Dep')) ||
        (/\/\.vite\/deps\/[^/?]+-[\w-]{8}\.js$/.test(url) && message.text().includes('404 (Not Found)'));
      if (message.type() === 'error' && !expected) {
        problems.push(`${message.text()} (${url})`);
      }
    });

    for (const { title, blocks } of tutorialSteps()) {
      console.log(`\n${title}`);
      for (const block of blocks) {
        if (block.kind === 'run') {
          for (const command of block.commands) {
            await follow(command, at);
          }
          continue;
        }
        const file = join(at.cwd, block.file);
        writeFileSync(file, block.kind === 'write' ? block.code : applyChange(readFileSync(file, 'utf8'), block));
        console.log(`  ${block.kind === 'write' ? 'wrote' : 'changed'} ${block.file}`);
      }
      run('npm', ['run', '--silent', 'typecheck'], at.cwd);

      const number = Number.parseInt(title, 10);
      const attempt = TRIES[number];
      if (page !== undefined && attempt !== undefined) {
        await attempt(new Reader(page, `http://localhost:${number === 8 ? PORTS.preview : PORTS.dev}`));
        console.log('  tried it in Chrome: it does what the page says');
        // Vite reloads an open page as each file lands, and half of a step is not something to try.
        await page.goto('about:blank');
      }
      if (problems.length > 0) {
        throw new Error(`Step ${number} works, and the browser's console has errors:\n${problems.join('\n')}`);
      }
    }
    console.log(
      `\ntutorial check ok: every step of the page, on the packages ${published ? 'npm has' : 'in this checkout'}` +
        `${browserless ? ', but for trying it in a browser' : ''}.`
    );
  } finally {
    await browser?.close();
    for (const { pid } of servers) {
      if (pid !== undefined) {
        try {
          process.kill(-pid, 'SIGTERM');
        } catch {
          // Already gone.
        }
      }
    }
    if (keep) {
      console.log(`project kept at ${at.cwd}`);
    } else {
      rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}

main().catch(error => {
  console.error(`\ntutorial check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
