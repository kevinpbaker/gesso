import { percent } from 'gesso-core';
import { CodeEditor, jsonLanguage, typescriptLanguage } from 'gesso-components';
import type { WorkbenchFixture } from '../fixture';

const SOURCE = `import { readFile } from 'node:fs/promises';

/* A comment that runs
   over two lines. */
export async function load(path: string): Promise<Config> {
  const text = await readFile(path, 'utf8');
  const config = JSON.parse(text) as Config;
  if (config.port < 0x400 || !/^[a-z]+$/.test(config.name)) {
    throw new Error(\`\${path}: \${config.name ?? 'no name'}\`);
  }
  return config;
}
`;

const MIXED = [
  "\tconst 名前 = '日本語 🙂 e\u0301';",
  '\t\treturn 名前; // コメント',
  "const greeting = 'שלום';",
  "const family = '👨‍👩‍👧';",
  '\ta\tb\tcc\tddd'
].join('\n');

/** A hundred thousand lines, numbered so that a gap or a repeat is plain to see. */
const long = (): string =>
  Array.from({ length: 100_000 }, (_, i) =>
    i % 8 === 0 ? `// ${i + 1}` : `const line${i + 1} = compute(${i + 1}, 'text');`
  ).join('\n');

const FILL = { width: percent(100), height: percent(100) } as const;

export const codeEditorFixture: WorkbenchFixture = {
  id: 'code-editor',
  name: 'CodeEditor',
  source: 'packages/components/src/code/CodeEditor.ts',
  states: [
    {
      name: 'TypeScript',
      try: 'Type anywhere: the caret stands exactly after the letter. Click just after a {: it and its } get a box. Alt+click a second place and type: both change. Escape goes back to one caret. Undo takes a run of typing back at once.',
      width: 560,
      height: 320,
      stretch: true,
      render: () => <CodeEditor {...FILL} label="load.ts" defaultValue={SOURCE} language={typescriptLanguage} />
    },
    {
      name: '100,000 lines',
      try: 'Fling the wheel and drag the scrollbar end to end: every row carries its own number, with none blank. Type in the middle and press Enter a few times: it keeps up as the short file does.',
      width: 560,
      height: 320,
      stretch: true,
      render: () => <CodeEditor {...FILL} label="long.ts" defaultValue={long()} language={typescriptLanguage} />
    },
    {
      name: 'Wrapped',
      try: 'Down and Up go by the rows you see, and End by the row. A line keeps one number however many rows it takes. Nothing scrolls sideways.',
      width: 280,
      height: 320,
      stretch: true,
      render: () => <CodeEditor {...FILL} label="load.ts" defaultValue={SOURCE} language={typescriptLanguage} wrap />
    },
    {
      name: 'Other scripts',
      try: 'Click between any two characters: the caret goes between them, and never inside an emoji or between a letter and its accent. Compose Japanese: it is underlined until it is committed, and the suggestions open beside it.',
      width: 420,
      height: 180,
      stretch: true,
      render: () => (
        <CodeEditor {...FILL} label="mixed.ts" defaultValue={MIXED} language={typescriptLanguage} tabSize={4} />
      )
    },
    {
      name: 'Read only, no border',
      try: 'The caret moves and Ctrl/Cmd+C copies, and no key changes the text. It has the ground of the page.',
      width: 420,
      height: 180,
      stretch: true,
      render: () => (
        <CodeEditor
          {...FILL}
          label="package.json"
          defaultValue={'{\n  "name": "shop",\n  "private": true,\n  "port": 5173\n}'}
          language={jsonLanguage}
          readOnly
          flush
          lineNumbers={false}
        />
      )
    },
    {
      name: 'Empty',
      try: 'One line, numbered 1. Click anywhere in it: the caret is on that line.',
      width: 420,
      height: 120,
      stretch: true,
      render: () => <CodeEditor {...FILL} />
    }
  ]
};
