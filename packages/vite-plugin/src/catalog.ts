import type { ComponentSchemaOut, ContractReader } from './contracts.ts';
import { slashed } from './paths.ts';
import { StaleSources, type ProjectSource } from './stale.ts';

/**
 * The project's components, as tools an AI agent designs with.
 *
 * An agent asked for a settings screen will draw one from boxes unless
 * it knows the project already has a `SettingsRow`, a `Toggle` and a
 * `PageHeader`, what each takes, and where the others are used. Those
 * are the project's own: what its designers and its agents made, not a
 * kit the framework ships. So the catalog is read from the project's
 * source, by the checker that already describes its channels, and a
 * library joins it only when the project names one.
 *
 * Three tools, from cheap to complete, so an agent reads only what it
 * needs:
 *
 *   library_overview   every component, one line each, a page at a time
 *   library_search     the ones a few words find
 *   library_get        one, with every input it takes and where it is used
 *
 * They are answered on the dev server rather than in the page, because
 * the checker runs here and a page need not be open for an agent to
 * learn what it can build with.
 */

/** One component in the catalog. */
export interface CatalogEntry {
  readonly name: string;
  /**
   * Where to import it from: the module's path from the project root
   * without its extension (`src/ui/Picker`), or the library's name.
   */
  readonly from: string;
  /** The library it came from, when it is not the project's own. */
  readonly library?: string;
  readonly schema: ComponentSchemaOut;
  /** Project files that write it as a tag, from the root, its own file left out. */
  readonly usedIn: readonly string[];
}

export interface CatalogLibrary {
  /** The name it is imported by, such as `gesso-components`. */
  readonly name: string;
  /** The module that exports its components: its entry, resolved. */
  readonly file: string;
}

export interface ComponentCatalogOptions {
  /** The tsconfig whose files are the project's source. */
  readonly tsconfig: string;
  /**
   * Libraries whose components join the project's own, resolved when the
   * catalog is first read. None by default.
   */
  readonly libraries?: () => Promise<readonly CatalogLibrary[]>;
  /**
   * Folders under the root whose files are not the project's
   * components nor uses of them, from the root: generated code, say,
   * which names the same components in another framework.
   */
  readonly exclude?: readonly string[];
}

/** A tool, in the shape MCP's `tools/list` returns. */
export interface CatalogTool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly annotations: {
    readonly readOnlyHint: true;
    readonly openWorldHint: false;
  };
}

/** A tool's answer, in the shape MCP's `tools/call` returns. */
export interface CatalogResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError: boolean;
}

/** What tells an agent, when it connects, that the catalog is here and to use it. */
export const CATALOG_INSTRUCTIONS =
  'This project has its own components. Before building anything, read them: library_overview lists them (a folder ' +
  'at a time with folder, a page at a time with from), ' +
  'library_search finds the ones that fit, and library_get gives one in full with the inputs it takes. Use them, ' +
  "and write the theme's names from tokens_view rather than raw colours and sizes.";

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

export const CATALOG_TOOLS: readonly CatalogTool[] = [
  {
    name: 'library_overview',
    title: "List the project's components",
    description:
      'Every component this project has, one line each: its name, what it is for, where to import it from and how ' +
      'many files use it, under the module it is in. Read it before building anything, and use what is here. A big ' +
      'catalog comes a page at a time (about 3k tokens), with the folders and how many each holds, and the from of ' +
      'the next page; folder lists one folder or library alone. Example: {"folder": "src/ui/forms"}.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: {
          type: 'string',
          description:
            'Only the components under this folder (src/ui, src/ui/forms) or of this library (gesso-components).'
        },
        from: {
          type: 'integer',
          description: 'The row to start at, from 1, as the last answer said. Default: 1.'
        }
      },
      additionalProperties: false
    },
    annotations: READ_ONLY
  },
  {
    name: 'library_search',
    title: 'Find components',
    description:
      'The components whose name, purpose or inputs match a few words, such as "date range" or "avatar". ' +
      'Best matches first, 15 at a time, with how many there are in all. Example: {"query": "date range"}.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'A few words for what the component should be or do.'
        },
        from: {
          type: 'integer',
          description: 'The match to start at, from 1, as the last answer said. Default: 1.'
        },
        most: {
          type: 'integer',
          description: 'How many matches, 1 to 50. Default: 15.'
        }
      },
      required: ['query'],
      additionalProperties: false
    },
    annotations: READ_ONLY
  },
  {
    name: 'library_get',
    title: 'Read a component',
    description:
      'One component in full: what it is for, every input it takes with its type, default and meaning, examples, ' +
      'and the files that already use it, which show how this project writes it. Example: {"name": "Button"}.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'The component, as library_overview names it.'
        },
        from: {
          type: 'string',
          description: 'Where it is imported from, when two components share the name. Without it, each is given.'
        },
        uses: {
          type: 'integer',
          description:
            'The file that uses it to list from, from 1, as the last answer said: 10 at first, then 50 at a time.'
        }
      },
      required: ['name'],
      additionalProperties: false
    },
    annotations: READ_ONLY
  }
];

export class ComponentCatalog {
  private cached: Promise<readonly CatalogEntry[]> | null = null;
  /** Counts changes, so a read that one overtook starts again. */
  private changes = 0;
  /** What changed since the last read. */
  private readonly touched = new Set<string>();
  private readonly sources: StaleSources;
  /** What each file declares, by file, until a change reaches it. */
  private readonly declared = new Map<string, ReadonlyMap<string, ComponentSchemaOut>>();
  /** The tags each file writes, with the text they were read from. */
  private readonly tags = new Map<string, { readonly text: string; readonly tags: ReadonlySet<string> }>();
  private readonly reader: () => Promise<ContractReader | null>;
  private readonly root: string;
  private readonly options: ComponentCatalogOptions;

  constructor(reader: () => Promise<ContractReader | null>, root: string, options: ComponentCatalogOptions) {
    this.reader = reader;
    this.root = slashed(root).replace(/\/+$/, '');
    this.options = options;
    this.sources = new StaleSources(this.root);
  }

  /**
   * Something in the project changed: `file`, or anything when none is
   * said. The next call reads again what the change reaches (`stale.ts`)
   * and keeps the rest. A save can move a component between files,
   * rename it, or start using it somewhere else, so which files there are
   * and what each writes is looked at every time; describing one takes
   * the checker some 12 ms, and a project can have hundreds.
   */
  invalidate(file?: string): void {
    this.cached = null;
    this.changes++;
    if (file === undefined) {
      this.sources.forget();
    } else {
      this.touched.add(file.replace(/\\/g, '/'));
    }
  }

  /**
   * The components, read once until something changes. A read that
   * fails (TypeScript refusing a project mid-change) is a warning and an
   * empty catalog, tried again on the next call, never a rejection left
   * for nobody to catch, which ends the dev server.
   */
  entries(): Promise<readonly CatalogEntry[]> {
    return (this.cached ??= this.read().catch((error: unknown) => {
      this.cached = null;
      console.warn(`[gesso] The component catalog could not be read: ${String((error as Error).message ?? error)}`);
      return [];
    }));
  }

  async call(name: string, args: Readonly<Record<string, unknown>> = {}): Promise<CatalogResult> {
    const reader = await this.reader();
    if (reader === null) {
      return failure('The catalog needs TypeScript 7, which reads the components. Add `typescript` (7 or later).');
    }
    const entries = await this.entries();
    switch (name) {
      case 'library_overview':
        return overviewPage(entries, args);
      case 'library_search': {
        if (typeof args.query !== 'string' || args.query.trim() === '') {
          return failure('library_search needs query: a few words for what the component should be or do.');
        }
        return searchPage(entries, args.query, args);
      }
      case 'library_get': {
        if (typeof args.name !== 'string') {
          return failure('library_get needs name: the component, as library_overview names it.');
        }
        const uses =
          typeof args.uses === 'number' && Number.isFinite(args.uses) ? Math.max(1, Math.floor(args.uses)) : 1;
        const named = entries.filter(entry => entry.name === args.name);
        const matches = typeof args.from === 'string' ? named.filter(entry => entry.from === args.from) : named;
        if (matches.length === 0) {
          const near = search(entries, args.name).slice(0, 3);
          return failure(
            `There is no component called ${args.name}` +
              (near.length === 0 ? '.' : `. Did you mean ${near.map(entry => entry.name).join(', ')}?`)
          );
        }
        // Two of one name (the project's Button and a library's): each in full, not a failure an agent must
        // call again for, which shows as a failed call in its app (seen in a Mockz recording, 2026-12-22).
        if (matches.length > 1) {
          return success(
            `${matches.length} components are called ${args.name}, so each follows; from reads one alone.\n\n` +
              matches.map(entry => formatEntry(entry, uses)).join('\n\n'),
            {
              components: matches.map(entry => ({
                ...entry,
                schema: entry.schema
              }))
            } as unknown as Record<string, unknown>
          );
        }
        const entry = matches[0]!;
        return success(formatEntry(entry, uses), {
          ...entry,
          schema: entry.schema
        } as unknown as Record<string, unknown>);
      }
      default:
        return failure(`There is no tool called ${name}.`);
    }
  }

  /**
   * Why a `render_frame` call would draw the wrong thing, or undefined
   * to let it through: a component of the project's drawn without an
   * input it requires. The frame cannot tell, because a component given
   * nothing for a required string mostly draws without it, and the agent
   * is told it drew. Callbacks and children are left out: JSON carries
   * neither. A module the catalog does not know, or one with more than
   * one component and no `export`, is let through for the page to answer.
   */
  async checkRender(args: Readonly<Record<string, unknown>> | undefined): Promise<string | undefined> {
    if (typeof args?.module !== 'string') return undefined;
    const from = args.module.replace(/^\.?\/+/, '').replace(/\.[cm]?[jt]sx?$/, '');
    let entries: readonly CatalogEntry[];
    try {
      entries = (await this.entries()).filter(entry => entry.library === undefined && entry.from === from);
    } catch {
      return undefined;
    }
    const chosen =
      typeof args.export === 'string'
        ? entries.filter(entry => entry.name === args.export)
        : entries.length === 1
          ? entries
          : [];
    const entry = chosen[0];
    if (chosen.length !== 1 || entry === undefined) return undefined;
    const inputs = entry.schema.inputs;
    const properties = (inputs.properties ?? {}) as Record<string, Record<string, unknown>>;
    const given = (typeof args.inputs === 'object' && args.inputs !== null ? args.inputs : {}) as Record<
      string,
      unknown
    >;
    const missing = ((inputs.required ?? []) as string[]).filter(
      name =>
        given[name] === undefined &&
        properties[name]?.['x-gesso-callback'] !== true &&
        properties[name]?.['x-gesso-child'] !== true
    );
    if (missing.length === 0) return undefined;
    const said = missing.map(name => {
      const type = properties[name]?.['x-gesso-type'];
      return typeof type === 'string' ? `${name} (${type})` : name;
    });
    return (
      `${entry.name} needs ${said.join(' and ')} in inputs, and was not given ${missing.length === 1 ? 'it' : 'them'}. ` +
      `library_get ${entry.name} lists every input it takes.`
    );
  }

  private async read(): Promise<readonly CatalogEntry[]> {
    const reader = await this.reader();
    if (reader === null) {
      return [];
    }
    const { tsconfig } = this.options;
    const all = reader.sources(tsconfig);
    this.forgetStale(reader, all);
    const excluded = (this.options.exclude ?? []).map(folder => `${this.root}/${folder.replace(/^\.?\/+|\/+$/g, '')}/`);
    const sources = all.filter(
      source =>
        source.file.startsWith(`${this.root}/`) &&
        !/\.(?:spec|test)\.[cm]?[jt]sx?$/.test(source.file) &&
        !excluded.some(folder => source.file.startsWith(folder))
    );
    const libraries = (await this.options.libraries?.()) ?? [];
    const started = this.changes;
    let rested = performance.now();
    const found: {
      name: string;
      from: string;
      library?: string;
      file?: string;
      schema: ComponentSchemaOut;
    }[] = [];
    const modules = [
      ...sources
        .filter(source => mayDeclareComponent(source.text))
        .map(({ file }) => ({
          file,
          from: file.slice(this.root.length + 1).replace(/\.[cm]?[jt]sx?$/, ''),
          library: false
        })),
      // Through the project's own tsconfig: an installed package's declarations belong to no project of
      // their own, only to the one that imports them, so read alone they gave no components at all.
      ...libraries.map(({ file, name }) => ({
        file,
        from: name,
        library: true
      }))
    ];
    for (const { file, from, library } of modules) {
      let components = this.declared.get(file);
      if (components === undefined) {
        // The checker is asked while the dev server waits. Between files the server answers what came meanwhile:
        // a project of hundreds of components took it seconds, and every module a page asked for waited them out.
        if (performance.now() - rested > 10) {
          await new Promise(resolve => setImmediate(resolve));
          rested = performance.now();
          if (this.changes !== started) {
            return this.entries();
          }
        }
        ({ components } = reader.readComponents(file, tsconfig));
        this.declared.set(file, components);
      }
      for (const [name, schema] of components) {
        found.push(library ? { name, from, library: from, schema } : { name, from, file, schema });
      }
    }
    const users = this.filesByUse(sources, found);
    return found.map(component => ({
      name: component.name,
      from: component.from,
      ...(component.library === undefined ? {} : { library: component.library }),
      schema: component.schema,
      // Its own file too, where that file draws it (a part drawn by the page beside it): a use is a tag written, not a name.
      usedIn: (users.get(useKey(component)) ?? []).map(file => file.slice(this.root.length + 1))
    }));
  }

  /** Lets go of what was read from each file a change since the last read reaches. */
  private forgetStale(reader: ContractReader, sources: readonly ProjectSource[]): void {
    const { tsconfig } = this.options;
    const touched = new Set(this.touched);
    this.touched.clear();
    const stale = this.sources.next(sources, reader.compilerOptions(tsconfig), touched, asked =>
      reader.resolved(tsconfig, asked)
    );
    const here = new Set(sources.map(source => source.file));
    for (const file of this.declared.keys()) {
      // A library's entry is no source: read again when something outside the project's folder changed, as a
      // library being worked on beside it does.
      const reached = here.has(file)
        ? stale?.has(file)
        : [...(stale ?? [])].some(path => path.includes('/') && !path.startsWith(`${this.root}/`));
      if (stale === null || reached === true) {
        this.declared.delete(file);
      }
    }
    for (const file of this.tags.keys()) {
      if (!here.has(file)) {
        this.tags.delete(file);
      }
    }
  }

  /**
   * The files that use each component, by `useKey`, in the order of `sources`. A use is a tag the file writes
   * for what it imports from the component's file: `<StatusPill` for `import { StatusPill } from './StatusPill'`,
   * an alias under its own name, `<C.StatusPill` for `import * as C`. A tag a file imports from elsewhere (a
   * library, an alias path the folder does not spell) counts for the component of that name only when one has it.
   * By name alone, two components of one name (a modal in two apps) were each said to be used wherever either
   * was, and an examples file's `<C.Pill />` was no use at all.
   */
  private filesByUse(
    sources: readonly ProjectSource[],
    components: readonly {
      readonly name: string;
      readonly from: string;
      readonly file?: string;
      readonly library?: string;
    }[]
  ): Map<string, string[]> {
    const users = new Map<string, string[]>();
    const add = (key: string, file: string) => {
      const files = users.get(key);
      if (files === undefined) users.set(key, [file]);
      else if (files.at(-1) !== file) files.push(file);
    };
    // A component's file without its extension (and without /index), as a relative import names it.
    const byModule = new Map<string, Map<string, string>>();
    const byName = new Map<string, string[]>();
    for (const component of components) {
      const key = useKey(component);
      byName.set(component.name, [...(byName.get(component.name) ?? []), key]);
      if (component.file === undefined) continue;
      const module = component.file.replace(/\.[cm]?[jt]sx?$/, '').replace(/\/index$/, '');
      const named = byModule.get(module) ?? new Map<string, string>();
      named.set(component.name, key);
      byModule.set(module, named);
    }
    for (const { file, text } of sources) {
      let written = this.tags.get(file);
      if (written?.text !== text) {
        written = {
          text,
          tags: new Set(Array.from(text.matchAll(/<([^\s/<>]+)(?=[\s/>])/g), match => match[1]!))
        };
        this.tags.set(file, written);
      }
      const folder = file.slice(0, file.lastIndexOf('/'));
      // What each local name stands for: a component of an imported file, or `*` for a whole file under a namespace.
      const local = new Map<string, string>();
      const spaces = new Map<string, ReadonlyMap<string, string>>();
      const imported = new Set<string>();
      for (const match of text.matchAll(/import\s+(?!type\b)([^;]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
        const [, clause, specifier] = match as unknown as [string, string, string];
        const names = /\{([^}]*)\}/.exec(clause)?.[1];
        const pairs = (names ?? '')
          .split(',')
          .map(each => each.trim().replace(/^type\s+/, ''))
          .filter(each => each !== '')
          .map(each => {
            const [name, alias] = each.split(/\s+as\s+/);
            return [name!.trim(), (alias ?? name)!.trim()] as const;
          });
        const space = /\*\s+as\s+([\w$]+)/.exec(clause)?.[1];
        for (const [, alias] of pairs) imported.add(alias);
        if (space !== undefined) imported.add(space);
        const module = specifier.startsWith('.')
          ? normalized(`${folder}/${specifier}`)
              .replace(/\.[cm]?[jt]sx?$/, '')
              .replace(/\/index$/, '')
          : null;
        const there = module === null ? undefined : (byModule.get(module) ?? byModule.get(`${module}/index`));
        if (there === undefined) continue;
        for (const [name, alias] of pairs) {
          const key = there.get(name);
          if (key !== undefined) local.set(alias, key);
        }
        if (space !== undefined) spaces.set(space, there);
      }
      // The file's own components are used where it writes them, as before.
      const own = byModule.get(file.replace(/\.[cm]?[jt]sx?$/, '').replace(/\/index$/, ''));
      for (const tag of written.tags) {
        const dot = tag.indexOf('.');
        if (dot > 0) {
          const key = spaces.get(tag.slice(0, dot))?.get(tag.slice(dot + 1));
          if (key !== undefined) add(key, file);
          continue;
        }
        const key = local.get(tag) ?? own?.get(tag);
        if (key !== undefined) {
          add(key, file);
          continue;
        }
        // Imported from somewhere this cannot follow (a library, an alias path): the one component of that name.
        const keys = byName.get(tag);
        if (keys?.length === 1 && imported.has(tag)) add(keys[0]!, file);
      }
    }
    return users;
  }
}

/** Which component a use is of: its file and name, or a library's name and the component's. */
function useKey(component: { readonly name: string; readonly from: string }): string {
  return `${component.from}#${component.name}`;
}

/** A path with its `.` and `..` folded away. */
function normalized(path: string): string {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') out.pop();
    else if (part !== '.' && part !== '') out.push(part);
  }
  return `${path.startsWith('/') ? '/' : ''}${out.join('/')}`;
}

/**
 * Whether a module could declare a component, without asking the
 * checker: it imports from `gesso-framework` and names `Inputs` or
 * `Component`. Most of a project's files are neither, and each one the
 * checker is spared is a round trip to its process.
 */
export function mayDeclareComponent(text: string): boolean {
  return text.includes('gesso-framework') && /\b(?:Inputs|Component)\b/.test(text);
}

function summaryOf(entry: CatalogEntry): Record<string, unknown> {
  return {
    name: entry.name,
    from: entry.from,
    ...(entry.library === undefined ? {} : { library: entry.library }),
    ...(entry.schema.summary === undefined ? {} : { summary: entry.schema.summary }),
    ...(entry.schema.deprecated === undefined ? {} : { deprecated: entry.schema.deprecated }),
    usedIn: entry.usedIn.length
  };
}

/**
 * About how many characters of an overview's page, its text and its
 * structured content together: some 9k tokens, 3k of them its text, which
 * is all an agent is sent unless it asks for the data. Read whole, budsense-mockz's 850
 * components were 560 KB (2026-12-22).
 */
export const OVERVIEW_PAGE_CHARACTERS = 36_000;

/**
 * library_overview's answer: every component when they fit on a page,
 * else a page of them with the folders and the `from` of the next page;
 * `folder` keeps the components under a folder, or of a library.
 */
export function overviewPage(
  entries: readonly CatalogEntry[],
  args: Readonly<Record<string, unknown>> = {},
  pageCharacters = OVERVIEW_PAGE_CHARACTERS
): CatalogResult {
  const folder = typeof args.folder === 'string' ? args.folder.trim().replace(/^\.?\/+|\/+$/g, '') : '';
  const listed =
    folder === ''
      ? entries
      : entries.filter(
          entry => entry.library === folder || entry.from === folder || entry.from.startsWith(`${folder}/`)
        );
  if (listed.length === 0) {
    if (folder === '') {
      return success(NO_COMPONENTS, { components: [] });
    }
    return failure(`No component is under ${folder}. ${folderLines(entries).join(' ')}`);
  }
  // In the order formatLines writes them, under their module, so a page cuts between rows of the text.
  const ordered = [...grouped(listed).values()].flat();
  const from = typeof args.from === 'number' && Number.isFinite(args.from) ? Math.max(1, Math.floor(args.from)) : 1;
  if (from > ordered.length) {
    return failure(
      `from ${from} is past the last component: there are ${ordered.length}${folder === '' ? '' : ` under ${folder}`}.`
    );
  }
  const page: CatalogEntry[] = [];
  let used = 0;
  for (let at = from - 1; at < ordered.length; at++) {
    const entry = ordered[at]!;
    const cost = formatLines([entry]).length + JSON.stringify(summaryOf(entry)).length + 2;
    if (page.length > 0 && used + cost > pageCharacters) {
      break;
    }
    page.push(entry);
    used += cost;
  }
  const last = from - 1 + page.length;
  const whole = from === 1 && last === ordered.length;
  const own = listed.filter(entry => entry.library === undefined);
  const counted =
    `${own.length} component${own.length === 1 ? '' : 's'}` +
    (folder === '' ? ' in this project' : ` under ${folder}`) +
    (own.length === listed.length
      ? ''
      : `, and ${listed.length - own.length} from ${[...new Set(listed.flatMap(entry => entry.library ?? []))].join(' and ')}`);
  const lines = [
    whole
      ? `${counted}. library_get gives one in full.`
      : `${counted}. Components ${from} to ${last} of ${ordered.length}` +
        `${last < ordered.length ? `; the next page: from ${last + 1}` : ''}. library_get gives one in full.`
  ];
  // The folders, on the first page of a catalog too big for one: where to narrow it.
  if (!whole && from === 1) {
    lines.push(...folderLines(listed, folder));
  }
  lines.push('', formatLines(page));
  return success(lines.join('\n'), {
    components: page.map(summaryOf),
    total: ordered.length,
    from,
    next: last < ordered.length ? last + 1 : null
  });
}

/** How many matches library_search gives when not told, and the most it gives. */
const SEARCH_PAGE = 15;
const SEARCH_MOST = 50;

/**
 * library_search's answer: the best matches, and how many more there
 * are. Whole, "primary button" was 181 of budsense-mockz's 730
 * components and 44,000 characters, down to its print cards.
 */
export function searchPage(
  entries: readonly CatalogEntry[],
  query: string,
  args: Readonly<Record<string, unknown>> = {}
): CatalogResult {
  const found = search(entries, query);
  if (found.length === 0) {
    return success(`Nothing matches "${query}". library_overview lists every component.`, {
      components: [],
      total: 0,
      from: 1,
      next: null
    });
  }
  const whole = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.floor(value)) : fallback;
  const from = whole(args.from, 1);
  if (from > found.length) {
    return failure(`from ${from} is past the last match: ${found.length} match "${query}".`);
  }
  const page = found.slice(from - 1, from - 1 + Math.min(SEARCH_MOST, whole(args.most, SEARCH_PAGE)));
  const last = from - 1 + page.length;
  const next = last < found.length ? last + 1 : null;
  const head =
    from === 1 && next === null
      ? `${found.length} ${found.length === 1 ? 'component matches' : 'components match'}, best first. library_get gives one in full.`
      : `Matches ${from} to ${last} of ${found.length}, best first. library_get gives one in full.` +
        (next === null ? '' : ` The next: from ${next}; more words find fewer.`);
  // One line each, in order of the match: grouped by module, as the overview is, the best would not come first.
  const lines = page.map(
    entry => `${lineOf(entry)}\n    ${entry.from}${entry.library === undefined ? '' : ' (library)'}`
  );
  return success([head, '', ...lines].join('\n'), {
    components: page.map(summaryOf),
    total: found.length,
    from,
    next
  });
}

/** The folders the components are in, a level under `within`, each with how many it holds; then the libraries. */
function folderLines(entries: readonly CatalogEntry[], within = ''): string[] {
  const counts = new Map<string, number>();
  const depth = within === '' ? 0 : within.split('/').length;
  for (const entry of entries) {
    const parts = entry.from.split('/');
    // A module straight in the folder counts as the folder's own; one deeper, as the folder a level down's.
    const key =
      entry.library ??
      (parts.length - 1 > depth + 1 ? parts.slice(0, depth + 2).join('/') : parts.slice(0, -1).join('/') || '.');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [
    `The folders${within === '' ? '' : ` under ${within}`}, for folder: ${[...counts].map(([key, count]) => `${key} (${count})`).join(', ')}.`
  ];
}

/** The components by the module they are imported from, in the order each module first comes. */
function grouped(entries: readonly CatalogEntry[]): Map<string, CatalogEntry[]> {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    const group = groups.get(entry.from) ?? [];
    group.push(entry);
    groups.set(entry.from, group);
  }
  return groups;
}

const NO_COMPONENTS =
  'This project has no components yet: no module exports a function taking Inputs<P>, or a class extending ' +
  'Component. Build the first ones, and they will be listed here.';

/** One line per component, grouped under where each is imported from. */
function formatLines(entries: readonly CatalogEntry[]): string {
  const lines: string[] = [];
  for (const [from, group] of grouped(entries)) {
    lines.push(group[0]!.library === undefined ? from : `${from} (library)`);
    lines.push(...group.map(lineOf));
  }
  return lines.join('\n');
}

/** A component in one line: its name, what it is for, and how many files use it. */
function lineOf(entry: CatalogEntry): string {
  const summary = firstSentence(entry.schema.summary);
  const deprecated = entry.schema.deprecated === undefined ? '' : ' [deprecated]';
  const used = entry.usedIn.length === 0 ? '' : ` (used in ${entry.usedIn.length})`;
  return `  ${entry.name}${deprecated}${summary === '' ? '' : `: ${summary}`}${used}`;
}

interface InputSchema {
  readonly properties?: Record<string, Record<string, unknown>>;
  readonly required?: readonly string[];
}

/**
 * One component as an agent writing TSX wants it: the import, each
 * input as `name type = default` with its meaning under it, the shared
 * inputs folded into a line, and the files to copy its use from. The schema itself
 * goes with it as structured content, for a client that validates.
 */
function formatEntry(entry: CatalogEntry, uses = 1): string {
  const schema = entry.schema;
  const lines = [`${entry.name}, from ${entry.from}${entry.library === undefined ? '' : ' (library)'}`];
  if (schema.deprecated !== undefined) {
    lines.push(`Deprecated${schema.deprecated === true ? '.' : `: ${schema.deprecated}`}`);
  }
  if (schema.summary !== undefined) {
    lines.push(schema.summary);
  }
  const inputs = schema.inputs as InputSchema;
  const required = new Set(inputs.required ?? []);
  const own: string[] = [];
  const shared = new Map<string, string[]>();
  for (const [name, input] of Object.entries(inputs.properties ?? {})) {
    const from = input['x-gesso-from'];
    if (typeof from === 'string') {
      shared.set(from, [...(shared.get(from) ?? []), name]);
      continue;
    }
    own.push(`  ${name}${required.has(name) ? '*' : ''} ${describeInput(input)}`);
  }
  lines.push('', own.length === 0 ? 'Inputs: none of its own.' : 'Inputs (* required):', ...own);
  for (const [from, names] of shared) {
    lines.push(`Also takes the inputs of ${from}: ${names.join(', ')}.`);
  }
  if (entry.usedIn.length > 0) {
    lines.push('', usesLine(entry.usedIn, uses));
  }
  if (schema.examples !== undefined) {
    lines.push('', 'Examples:', ...schema.examples.map(example => indent(example)));
  }
  // The summary is the description's first paragraph with its lines
  // joined, so a one-paragraph description would only say it again.
  if (schema.description !== undefined && schema.description.replace(/\s+/g, ' ').trim() !== schema.summary) {
    lines.push('', 'About it:', indent(schema.description));
  }
  return lines.join('\n');
}

/** How many of the files that use a component library_get lists, and how many when asked to go on. */
const USES_FIRST = 10;
const USES_PAGE = 50;

/** The files that use a component, a few at a time: all 252 that use a project's main button were 14,000 characters. */
export function usesLine(usedIn: readonly string[], from: number): string {
  if (from > usedIn.length) {
    return `Used in ${usedIn.length} files: uses ${from} is past the last.`;
  }
  const last = Math.min(usedIn.length, from - 1 + (from === 1 ? USES_FIRST : USES_PAGE));
  const listed = usedIn.slice(from - 1, last).join(', ');
  return from === 1 && last === usedIn.length
    ? `Used in: ${listed}`
    : `Used in ${usedIn.length} files, ${from} to ${last}: ${listed}` +
        (last < usedIn.length ? `. The next: uses ${last + 1}` : '');
}

function describeInput(input: Record<string, unknown>): string {
  const type =
    Array.isArray(input.enum) && input.enum.length > 0
      ? input.enum.map(value => JSON.stringify(value)).join(' | ')
      : String(input['x-gesso-type'] ?? 'unknown');
  const kind = input['x-gesso-callback'] === true ? ' (callback)' : input['x-gesso-child'] === true ? ' (child)' : '';
  const fallback = input.default === undefined ? '' : ` = ${JSON.stringify(input.default)}`;
  const meaning = firstParagraph(typeof input.description === 'string' ? input.description : undefined);
  return `${type}${kind}${fallback}${meaning === '' ? '' : `\n      ${meaning}`}`;
}

/** How much of a name the words say, and how much its uses count: against 8 for a word that is in the name. */
const NAME_SAID = 8;
const USES = 0.8;
/** Words that say nothing of what a component is. */
const SMALL_WORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'and',
  'for',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with'
]);

/**
 * The components a few words find, best first. A word counts most in the
 * name, then in the summary, then in the description and the input
 * names; a name the words say whole counts more than a longer one that
 * has them too, and of names alike, the one more files use. So
 * "primary button dashboard" is ButtonPrimary, which 250 files use, and
 * not a dashboard dialog whose text has all three words. A component
 * every word misses is left out.
 */
function search(entries: readonly CatalogEntry[], query: string): CatalogEntry[] {
  // Split as names are, so a near miss for a name (`StatusBadge`) still
  // finds the one it was near (`StatusPill`).
  const asked = [...new Set(wordsOf(query))];
  const words = asked.some(word => !SMALL_WORDS.has(word)) ? asked.filter(word => !SMALL_WORDS.has(word)) : asked;
  const scored = entries.map(entry => {
    const name = wordsOf(entry.name);
    const whole = entry.name.toLowerCase();
    const { summary, rest } = saidBy(entry.schema);
    // The part of the app a component is for, when its folder says it too (`dashboard/modals/DashboardModal`), is not
    // what makes it another thing than the words ask for.
    const folders = new Set(entry.from.toLowerCase().split('/').slice(0, -1));
    const telling = name.filter(each => !folders.has(each) || words.some(word => alike(each, word)));
    let score = 0;
    let named = false;
    for (const word of words) {
      const inName = name.includes(word) || whole === word ? 8 : name.some(each => alike(each, word)) ? 7 : 0;
      named ||= inName > 0;
      score +=
        inName > 0
          ? inName
          : summary.some(each => alike(each, word))
            ? 3
            : rest.some(each => alike(each, word))
              ? 1
              : whole.includes(word)
                ? 1
                : 0;
    }
    if (named) {
      const said = telling.filter(each => words.some(word => alike(each, word))).length;
      score += (NAME_SAID * said) / Math.max(1, telling.length) + USES * Math.log2(1 + entry.usedIn.length);
    }
    return { entry, score };
  });
  return scored
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.entry.usedIn.length - a.entry.usedIn.length)
    .map(({ entry }) => entry);
}

/** The words each component's text says, each once: a catalog of hundreds was split again for every search. */
const saidWords = new WeakMap<
  ComponentSchemaOut,
  { readonly summary: readonly string[]; readonly rest: readonly string[] }
>();

function saidBy(schema: ComponentSchemaOut): { readonly summary: readonly string[]; readonly rest: readonly string[] } {
  let said = saidWords.get(schema);
  if (said === undefined) {
    const inputs = Object.keys((schema.inputs as InputSchema).properties ?? {}).join(' ');
    said = {
      summary: [...new Set(wordsOf(schema.summary ?? ''))],
      rest: [...new Set(wordsOf(`${schema.description ?? ''} ${inputs}`))]
    };
    saidWords.set(schema, said);
  }
  return said;
}

/** Whether two words are one, one is the other's plural, or a longer one starts with the other: `confirm`, `confirmation`. */
function alike(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!long.startsWith(short)) {
    return false;
  }
  return long.length === short.length || short.length >= 4 || (long.length === short.length + 1 && long.endsWith('s'));
}

/** Words, split as names are: `DateRangePicker` is `date`, `range` and `picker`. */
function wordsOf(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function firstSentence(text: string | undefined): string {
  if (text === undefined) {
    return '';
  }
  const flat = text.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.!?](\s|$)/);
  const sentence = end === -1 ? flat : flat.slice(0, end + 1);
  return sentence.length > 140 ? `${sentence.slice(0, 139)}…` : sentence;
}

function firstParagraph(text: string | undefined): string {
  if (text === undefined) {
    return '';
  }
  const paragraph = text
    .split(/\n\s*\n/)[0]!
    .replace(/\s+/g, ' ')
    .trim();
  return paragraph.length > 240 ? `${paragraph.slice(0, 239)}…` : paragraph;
}

function indent(text: string): string {
  return text
    .split('\n')
    .map(line => `  ${line}`)
    .join('\n');
}

function success(text: string, structured: Record<string, unknown>): CatalogResult {
  return {
    content: [{ type: 'text', text }],
    structuredContent: structured,
    isError: false
  };
}

function failure(text: string): CatalogResult {
  return { content: [{ type: 'text', text }], isError: true };
}
