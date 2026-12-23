import { describe, expect, it } from 'vitest';

import { overviewPage, type CatalogEntry } from './catalog.ts';

/** A component as the catalog lists it, used in `used` files. */
const entry = (from: string, name: string, used = 0, library?: string): CatalogEntry => ({
  name,
  from,
  ...(library === undefined ? {} : { library }),
  schema: { inputs: { type: 'object', properties: {} }, summary: `The ${name}, as a person sees it.` },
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
    expect(result.structuredContent).toMatchObject({ total: 4, from: 1, next: null });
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
