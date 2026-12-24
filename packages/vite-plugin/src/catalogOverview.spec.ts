import { describe, expect, it } from 'vitest';

import { overviewPage, searchPage, usesLine, type CatalogEntry } from './catalog.ts';

/** A component as the catalog lists it, used in `used` files. */
const entry = (from: string, name: string, used = 0, library?: string): CatalogEntry => ({
  name,
  from,
  ...(library === undefined ? {} : { library }),
  schema: {
    inputs: { type: 'object', properties: {} },
    summary: `The ${name}, as a person sees it.`
  },
  usedIn: Array.from({ length: used }, (_, at) => `mocks/Screen${at}.tsx`)
});

const small = [
  entry('src/ui/forms/TextField', 'TextField', 3),
  entry('src/ui/forms/TextField', 'PasswordField'),
  entry('src/ui/Button', 'Button', 12),
  entry('gesso-components', 'DatePicker', 0, 'gesso-components')
];

const textOf = (result: ReturnType<typeof overviewPage>) => result.content[0]!.text;

describe('library_overview', () => {
  it('lists every component on one page when they fit, as before', () => {
    const result = overviewPage(small);
    expect(textOf(result)).toBe(
      [
        '3 components in this project, and 1 from gesso-components. library_get gives one in full.',
        '',
        'src/ui/forms/TextField',
        '  TextField: The TextField, as a person sees it. (used in 3)',
        '  PasswordField: The PasswordField, as a person sees it.',
        'src/ui/Button',
        '  Button: The Button, as a person sees it. (used in 12)',
        'gesso-components (library)',
        '  DatePicker: The DatePicker, as a person sees it.'
      ].join('\n')
    );
    expect(result.structuredContent).toMatchObject({
      total: 4,
      from: 1,
      next: null
    });
    expect((result.structuredContent!.components as unknown[]).length).toBe(4);
  });

  it('lists one folder, or one library, alone', () => {
    expect(textOf(overviewPage(small, { folder: 'src/ui/forms/' }))).toBe(
      [
        '2 components under src/ui/forms. library_get gives one in full.',
        '',
        'src/ui/forms/TextField',
        '  TextField: The TextField, as a person sees it. (used in 3)',
        '  PasswordField: The PasswordField, as a person sees it.'
      ].join('\n')
    );
    expect(textOf(overviewPage(small, { folder: 'gesso-components' }))).toContain(
      '0 components under gesso-components, and 1 from gesso-components.'
    );
  });

  it('takes a folder by its whole name, and says the folders when it names none', () => {
    const result = overviewPage(small, { folder: 'src/u' });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'No component is under src/u. The folders, for folder: src/ui (3), gesso-components (1).'
    );
  });

  it('pages a big catalog, with the folders on its first page and the from of the next', () => {
    const big = Array.from({ length: 400 }, (_, at) =>
      entry(`components/${['admin', 'base', 'dashboard'][at % 3]}/kind${at % 7}/Part${at}`, `Part${at}`, at % 5)
    );
    const first = overviewPage(big, {}, 8000);
    const text = textOf(first);
    const head = text.split('\n')[0]!;
    expect(head).toMatch(
      /^400 components in this project\. Components 1 to (\d+) of 400; the next page: from (\d+)\. library_get gives one in full\.$/
    );
    expect(text.split('\n')[1]).toBe(
      'The folders, for folder: components/admin (134), components/base (133), components/dashboard (133).'
    );
    const { next } = first.structuredContent as { next: number };
    expect(text.length + JSON.stringify(first.structuredContent).length).toBeLessThan(8000 + 400);
    const second = overviewPage(big, { from: next }, 8000);
    expect(textOf(second).split('\n')[0]).toContain(`Components ${next} to`);
    expect(textOf(second)).not.toContain('The folders');
    // Every component once across the pages, none twice.
    const seen: string[] = [];
    for (let at: number | null = 1; at !== null;) {
      const page = overviewPage(big, { from: at }, 8000).structuredContent as {
        components: { name: string }[];
        next: number | null;
      };
      seen.push(...page.components.map(each => each.name));
      at = page.next;
    }
    expect(seen.length).toBe(400);
    expect(new Set(seen).size).toBe(400);
  });

  it('says the folders a level down when narrowed to a folder too big for one page', () => {
    const big = Array.from({ length: 200 }, (_, at) => entry(`components/base/kind${at % 4}/Part${at}`, `Part${at}`));
    expect(textOf(overviewPage(big, { folder: 'components/base' }, 4000)).split('\n')[1]).toBe(
      'The folders under components/base, for folder: components/base/kind0 (50), components/base/kind1 (50), components/base/kind2 (50), components/base/kind3 (50).'
    );
  });

  it('refuses a from past the last component', () => {
    expect(textOf(overviewPage(small, { from: 9 }))).toBe('from 9 is past the last component: there are 4.');
  });
});

describe('library_search', () => {
  const buttons = [
    entry('components/print/PrintCard', 'PrintCard', 40),
    entry('components/base/ButtonNeutral', 'ButtonNeutral', 90),
    entry('components/base/ButtonPrimary', 'ButtonPrimary', 2),
    ...Array.from({ length: 30 }, (_, at) => entry(`components/x/IconButton${at}`, `IconButton${at}`, at))
  ];

  it('gives the best matches and how many there are, the one every word finds first', () => {
    const result = searchPage(buttons, 'primary button');
    const lines = textOf(result).split('\n');
    expect(lines[0]).toBe(
      'Matches 1 to 15 of 32, best first. library_get gives one in full. The next: from 16; more words find fewer.'
    );
    expect(lines[2]).toBe('  ButtonPrimary: The ButtonPrimary, as a person sees it. (used in 2)');
    expect(lines[3]).toBe('    components/base/ButtonPrimary');
    expect(textOf(result)).not.toContain('PrintCard');
    expect(result.structuredContent).toMatchObject({
      total: 32,
      from: 1,
      next: 16
    });
  });

  it('puts the more used of two alike first', () => {
    const names = textOf(searchPage(buttons, 'icon button', { most: 2 })).match(/IconButton\d+(?=:)/g);
    expect(names).toEqual(['IconButton29', 'IconButton28']);
  });

  it('puts what the name says, and what is used, before a text that has every word', () => {
    const about = (from: string, name: string, used: number, summary: string): CatalogEntry => {
      const made = entry(from, name, used);
      return { ...made, schema: { ...made.schema, summary } };
    };
    const app = [
      about(
        'components/dashboard/shell/SideNav',
        'DashboardSideNav',
        1,
        'The nav: primary blue, a button at its foot.'
      ),
      about(
        'components/dashboard/modals/ConfirmationModal',
        'DashboardConfirmationModal',
        4,
        'A dialog with a primary button.'
      ),
      about('components/admin/products/DeleteBrandModal', 'DeleteBrandModal', 1, 'Delete Brand, from Edit Brand.'),
      about('components/base/buttons/ButtonPrimary', 'ButtonPrimary', 252, 'The one main action of a form.'),
      about(
        'components/admin/modals/UserEmailsQueryModal',
        'UserEmailsQueryModal',
        2,
        'A query with a date and a range.'
      ),
      about('components/account/UpdatePinModal', 'UpdatePinModal', 6, 'Create PIN or Reset PIN, in range.'),
      entry('gesso-components', 'DatePicker', 0, 'gesso-components')
    ];
    const first = (query: string) => /^ {2}(\w+)/m.exec(textOf(searchPage(app, query)))?.[1];
    expect(first('primary button dashboard')).toBe('ButtonPrimary');
    expect(first('modal confirm delete')).toBe('DashboardConfirmationModal');
    expect(first('date range')).toBe('DatePicker');
    expect(first('a dialog for the buttons')).toBe('ButtonPrimary');
  });

  it('goes on from a match, and refuses one past the last', () => {
    const last = searchPage(buttons, 'button', { from: 31 });
    expect(textOf(last).split('\n')[0]).toBe('Matches 31 to 32 of 32, best first. library_get gives one in full.');
    expect(last.structuredContent).toMatchObject({ next: null });
    expect(searchPage(buttons, 'button', { from: 33 })).toMatchObject({
      isError: true
    });
    expect(textOf(searchPage(buttons, 'zebra'))).toBe(
      'Nothing matches "zebra". library_overview lists every component.'
    );
  });
});

describe('the files that use a component', () => {
  const files = Array.from({ length: 62 }, (_, at) => `mocks/Screen${at + 1}.tsx`);

  it('are listed whole when few, else ten and how many, with where to go on', () => {
    expect(usesLine(files.slice(0, 2), 1)).toBe('Used in: mocks/Screen1.tsx, mocks/Screen2.tsx');
    expect(usesLine(files, 1)).toMatch(
      /^Used in 62 files, 1 to 10: mocks\/Screen1\.tsx, .*Screen10\.tsx\. The next: uses 11$/
    );
    expect(usesLine(files, 11)).toMatch(/^Used in 62 files, 11 to 60: .*Screen60\.tsx\. The next: uses 61$/);
    expect(usesLine(files, 61)).toBe('Used in 62 files, 61 to 62: mocks/Screen61.tsx, mocks/Screen62.tsx');
    expect(usesLine(files, 63)).toBe('Used in 62 files: uses 63 is past the last.');
  });
});
