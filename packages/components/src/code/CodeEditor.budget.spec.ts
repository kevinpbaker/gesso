import { afterEach, describe, expect, it } from 'vitest';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { CodeEditor, type CodeEditorHandle } from './CodeEditor';
import { typescriptLanguage } from './language';

/**
 * Budgets for a file of a hundred thousand lines.
 *
 * The claim is that the length of the file does not matter, so each is a
 * ratio of the same thing in a file of a hundred lines, which no machine's
 * speed or load changes: both are timed here, turn about. When this was
 * written a key and its frame took 3 ms in either, with nothing drawn.
 * The budget is five times, where an editor that copied or searched its
 * text at each key would be hundreds.
 */
const LONG = 100_000;
const SHORT = 100;

const text = (lines: number): string =>
  Array.from({ length: lines }, (_, i) =>
    i % 7 === 0 ? `/* ${i} */ function step${i}(a: number): string {` : `  const value${i} = compute(${i}, 'text') + a;`
  ).join('\n');

const mounted: Rendered[] = [];
afterEach(() => mounted.splice(0).forEach(ui => ui.unmount()));

function open(lines: number): { ui: Rendered; editor: CodeEditorHandle } {
  let editor!: CodeEditorHandle;
  const ui = renderTest(
    createComponent(CodeEditor, {
      width: 800,
      height: 600,
      language: typescriptLanguage,
      defaultValue: text(lines),
      editorRef: at => {
        editor = at ?? editor;
      }
    })
  );
  mounted.push(ui);
  editor.focus();
  editor.select({ anchor: editor.text.length >> 1, head: editor.text.length >> 1 });
  ui.frame();
  ui.frame();
  return { ui, editor };
}

const median = (all: number[]): number => all.sort((a, b) => a - b)[all.length >> 1];

/** The middle time each act takes in a long file and in a short one, done turn about. */
function compare(what: string, act: (at: ReturnType<typeof open>, turn: number) => void): number {
  const files = [open(LONG), open(SHORT)];
  const times: number[][] = [[], []];
  for (let turn = 0; turn < 60; turn++) {
    files.forEach((file, i) => {
      const start = performance.now();
      act(file, turn);
      file.ui.frame();
      times[i].push(performance.now() - start);
    });
  }
  const [long, short] = times.map(median);
  // eslint-disable-next-line no-console
  console.info(
    `[code editor budget] ${what}: ${long.toFixed(2)} ms in ${LONG} lines, ${short.toFixed(2)} ms in ${SHORT}`
  );
  return long / short;
}

describe('CodeEditor in a long file', () => {
  it('takes a key as it does in a short one', () => {
    expect(compare('a key', ({ ui }) => ui.fireEvent.type('a'))).toBeLessThan(5);
  });

  it('takes a new line as it does in a short one', () => {
    expect(compare('a new line', ({ ui }) => ui.fireEvent.press('Enter'))).toBeLessThan(5);
  });

  it('scrolls as it does in a short one', () => {
    expect(
      compare('a scroll', ({ ui }, turn) => ui.fireEvent.wheel({ x: 400, y: 300, deltaY: turn % 2 === 0 ? 400 : -400 }))
    ).toBeLessThan(5);
  });

  it('takes a key and a scroll with everything folded as with nothing folded', () => {
    const files = [open(LONG), open(LONG)];
    files[0].editor.run('foldAll');
    const times: number[][] = [[], []];
    for (let turn = 0; turn < 60; turn++) {
      files.forEach(({ ui }, i) => {
        const start = performance.now();
        ui.fireEvent.type('a');
        ui.fireEvent.wheel({ x: 400, y: 300, deltaY: turn % 2 === 0 ? 400 : -400 });
        ui.frame();
        times[i].push(performance.now() - start);
      });
    }
    const [folded, plain] = times.map(median);
    // eslint-disable-next-line no-console
    console.info(`[code editor budget] folded: ${folded.toFixed(2)} ms, ${plain.toFixed(2)} ms with nothing folded`);
    expect(folded / plain).toBeLessThan(5);
  });

  it('is as many nodes', () => {
    const size = ({ ui }: { ui: Rendered }): number => ui.debug().split('\n').length;
    // To a strip's four, which is where in one the view starts.
    expect(Math.abs(size(open(LONG)) - size(open(SHORT)))).toBeLessThanOrEqual(4);
  });
});
