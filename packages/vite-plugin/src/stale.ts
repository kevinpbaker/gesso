/**
 * Which of a project's files mean something else since they were last
 * read, so the catalog reads those again and keeps the rest.
 *
 * A component's description is its types, and a type comes from its own
 * file or from a file that one imports, however far. So a file is stale
 * when its text changed, when one of its imports leads somewhere else,
 * or when it imports a stale file. A change that reaches further than
 * imports do makes every file stale: the compiler's options, a file that
 * declares globals, a declaration file, an installed package.
 *
 * Erring toward stale costs a read. Erring the other way would leave an
 * agent a description of a component that is no longer there, so what is
 * not certain counts as changed.
 */

export interface ProjectSource {
  readonly file: string;
  readonly text: string;
}

interface Known {
  readonly text: string;
  readonly imports: readonly string[];
  /** Where each import led: a source's path, or what was asked for when none of the sources is it. */
  readonly led: readonly string[];
}

/**
 * Where an `import('…')` leads that the checker did not say: to whatever
 * changed. One in a file outside the project, a library's or the
 * framework's, leads to nothing of the project's.
 */
const UNSURE = '?';
const UNSURE_OUTSIDE = '?outside';

export class StaleSources {
  private known = new Map<string, Known>();
  private options: string | null = null;
  private readonly root: string;

  /** @param root The project's folder, without a slash at its end. */
  constructor(root: string) {
    this.root = root;
  }

  /**
   * The stale files among `sources`, or null when all of them are: the
   * first time, and after a change that imports do not show.
   *
   * @param options What the project is compiled with, as text.
   * @param touched Paths said to have changed, sources or not: a file
   *   imported for its type that is no source (`data.json`) is known only
   *   by its path.
   * @param resolve Where each import of a package or an alias leads, as
   *   the checker has it: the file, or nothing for none. Each is asked
   *   with the sources that write it.
   */
  next(
    sources: readonly ProjectSource[],
    options: string,
    touched: ReadonlySet<string>,
    resolve: (asked: ReadonlyMap<string, readonly string[]>) => ReadonlyMap<string, string | undefined>
  ): ReadonlySet<string> | null {
    const was = this.known;
    let everything = this.options === null || this.options !== options;
    this.options = options;

    const files = new Map(sources.map(source => [source.file.toLowerCase(), source.file]));
    const imports = new Map<string, readonly string[]>();
    const packages = new Map<string, string[]>();
    for (const { file, text } of sources) {
      const before = was.get(file);
      const found = before?.text === text ? before.imports : importsIn(text);
      imports.set(file, found);
      for (const specifier of found) {
        if (!specifier.startsWith('.')) {
          const writers = packages.get(specifier);
          if (writers === undefined) {
            packages.set(specifier, [file]);
          } else {
            writers.push(file);
          }
        }
      }
    }
    const resolved = packages.size === 0 ? new Map<string, string | undefined>() : resolve(packages);

    const changed = new Set<string>();
    const importers = new Map<string, string[]>();
    this.known = new Map();
    for (const { file, text } of sources) {
      const found = imports.get(file)!;
      const led = found.map(specifier =>
        specifier.startsWith('.')
          ? besideFile(file, specifier, files)
          : (files.get(resolved.get(specifier)?.toLowerCase() ?? '') ??
            resolved.get(specifier) ??
            (calls(text, specifier) ? (this.inside(file) ? UNSURE : UNSURE_OUTSIDE) : specifier))
      );
      this.known.set(file, { text, imports: found, led });
      for (const to of led) {
        const list = importers.get(to);
        if (list === undefined) {
          importers.set(to, [file]);
        } else {
          list.push(file);
        }
      }
      const before = was.get(file);
      if (before === undefined || before.text !== text) {
        everything ||= reachesEverywhere(text) || (before !== undefined && reachesEverywhere(before.text));
        changed.add(file);
      } else if (before.led.length !== led.length || before.led.some((to, at) => to !== led[at])) {
        changed.add(file);
      }
    }
    for (const [file, { text }] of was) {
      if (!this.known.has(file)) {
        everything ||= reachesEverywhere(text);
        changed.add(file);
      }
    }
    for (const path of touched) {
      everything ||= /\.d\.[^/]*[cm]?ts$|\/node_modules\/|\/package\.json$/.test(path);
      changed.add(path);
    }
    if (everything) {
      return null;
    }
    if (changed.size > 0) {
      if ([...changed].some(file => !this.inside(file))) {
        changed.add(UNSURE_OUTSIDE);
      }
      changed.add(UNSURE);
    }
    // A set is walked as it grows: what imports a stale file is stale.
    for (const file of changed) {
      for (const importer of importers.get(file) ?? []) {
        changed.add(importer);
      }
    }
    return changed;
  }

  private inside(file: string): boolean {
    return file.startsWith(`${this.root}/`);
  }

  /** Every file is stale the next time. */
  forget(): void {
    this.options = null;
  }
}

/**
 * Every specifier a module imports or exports from, types' `import('…')`
 * too. Read from the text alone: a word in a comment or a string that
 * looks like an import is one more file to be stale by, never one fewer.
 */
export function importsIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\b(?:from|import|require)\b\s*\(?\s*(['"`])([^'"`\n]+)\1/g)) {
    found.add(match[2]!);
  }
  for (const match of text.matchAll(/^\s*\/\/\/\s*<reference\s+path\s*=\s*(['"])([^'"]+)\1/gm)) {
    found.add(/^\.{0,2}\//.test(match[2]!) ? match[2]! : `./${match[2]!}`);
  }
  return [...found];
}

/**
 * Whether `text` writes `specifier` in a call, as a type's `import('…')`
 * is. The checker is asked about statements, so a call it did not answer
 * may lead anywhere; any other it did not answer is a word in a comment.
 */
function calls(text: string, specifier: string): boolean {
  return ["'", '"', '`'].some(quote =>
    new RegExp(
      `\\b(?:import|require)\\s*\\(\\s*${quote}${specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${quote}`
    ).test(text)
  );
}

/** Whether a file says things no import of it shows: globals, or another module's types. */
function reachesEverywhere(text: string): boolean {
  return /\bdeclare\s+(?:global|module)\b/.test(text) || !/^\s*(?:import|export)\b/m.test(text);
}

/** The source a relative specifier leads to, or the path it asks for when that is none of them. */
function besideFile(from: string, specifier: string, files: ReadonlyMap<string, string>): string {
  const parts = from.split('/').slice(0, -1);
  for (const part of specifier.replace(/[?#].*$/, '').split('/')) {
    if (part === '..') {
      parts.pop();
    } else if (part !== '.' && part !== '') {
      parts.push(part);
    }
  }
  const path = parts.join('/');
  const bare = path.replace(/\.[cm]?jsx?$/, '');
  for (const stem of bare === path ? [path] : [path, bare]) {
    for (const ending of [
      '',
      '.ts',
      '.tsx',
      '.mts',
      '.cts',
      '.js',
      '.jsx',
      '.mjs',
      '.cjs',
      '/index.ts',
      '/index.tsx',
      '/index.mts',
      '/index.js',
      '/index.jsx'
    ]) {
      const source = files.get(`${stem}${ending}`.toLowerCase());
      if (source !== undefined) {
        return source;
      }
    }
  }
  return path;
}
