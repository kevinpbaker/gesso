/**
 * Writes `packages/core/src/hyphenation/<language>.ts`: the patterns
 * `gesso-core/hyphenation/<language>` breaks words by.
 *
 *   node scripts/gen-hyphenation.ts && pnpm oxfmt packages/core/src/hyphenation
 *
 * They are the TeX community's, from the tex-hyphen repository, each
 * under a licence that lets it be used and passed on. The licence and the
 * names of who wrote them head each file, in a comment a bundler keeps.
 * Only languages whose patterns are under the MIT licence, the BSD one or
 * one as free are here; an application brings others with `hyphenator`.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE =
  'https://raw.githubusercontent.com/hyphenation/tex-hyphen/master/hyph-utf8/tex/generic/hyph-utf8/patterns';

interface Language {
  /** What the module is called. */
  readonly name: string;
  /** What tex-hyphen calls the patterns. */
  readonly source: string;
  readonly title: string;
  readonly left: number;
  readonly right: number;
  readonly skipCapitalized?: true;
}

const LANGUAGES: readonly Language[] = [
  { name: 'de', source: 'de-1996', title: 'German, in the spelling of 1996', left: 2, right: 2 },
  { name: 'en-gb', source: 'en-gb', title: 'British English', left: 2, right: 3, skipCapitalized: true },
  { name: 'en-us', source: 'en-us', title: 'American English', left: 2, right: 3, skipCapitalized: true },
  { name: 'es', source: 'es', title: 'Spanish', left: 2, right: 2 },
  { name: 'fr', source: 'fr', title: 'French', left: 2, right: 2 },
  { name: 'it', source: 'it', title: 'Italian', left: 2, right: 2 },
  { name: 'nl', source: 'nl', title: 'Dutch', left: 2, right: 2 },
  { name: 'pt', source: 'pt', title: 'Portuguese', left: 2, right: 3 }
];

for (const language of LANGUAGES) {
  const tex = (await text(`tex/hyph-${language.source}.tex`))!;
  const patterns = oneLine((await text(`txt/hyph-${language.source}.pat.txt`))!);
  const exceptions = oneLine((await text(`txt/hyph-${language.source}.hyp.txt`)) ?? '');
  const head = tex
    .slice(0, tex.search(/^\\/m))
    .split('\n')
    .map(line => line.replace(/^%+ ?/, '').trimEnd())
    .filter(line => !/^=*$/.test(line) || line === '');
  const notice = head
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\*\//g, '* /')
    .trim()
    .split('\n')
    .map(line => (line === '' ? ' *' : ` * ${line}`))
    .join('\n');
  const options = [
    `  patterns: ${JSON.stringify(patterns)}`,
    ...(exceptions === '' ? [] : [`  exceptions: ${JSON.stringify(exceptions)}`]),
    `  left: ${language.left}`,
    `  right: ${language.right}`,
    ...(language.skipCapitalized === undefined ? [] : ['  skipCapitalized: true'])
  ].join(',\n');
  const file = `/*! Hyphenation patterns, from https://github.com/hyphenation/tex-hyphen
 *
${notice}
 */
// Written by scripts/gen-hyphenation.ts.
import { hyphenator } from './hyphenator';

/** ${language.title}: \`hyphens: 'auto'\` breaks its words by these patterns. */
export default hyphenator({
${options}
});
`;
  const path = join(import.meta.dirname, `../packages/core/src/hyphenation/${language.name}.ts`);
  writeFileSync(path, file);
  console.log(`${language.name.padEnd(6)} ${file.length} bytes`);
}

async function text(path: string): Promise<string | undefined> {
  const response = await fetch(`${SOURCE}/${path}`);
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(`${path}: ${response.status}`);
  }
  return response.text();
}

function oneLine(list: string): string {
  return list.split(/\s+/).filter(Boolean).join(' ');
}
