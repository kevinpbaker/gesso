/**
 * The tutorial page, read as the steps a reader follows.
 *
 * `apps/docs/guide/tutorial.md` is the only place its app is written
 * down step by step, so whatever checks the tutorial has to do what the
 * page says and nothing else. This reads the page's code blocks, in
 * order, as three things:
 *
 *   - `ts` and `tsx` open with `// src/name.ts` and are the whole file.
 *   - `diff` opens with the same line and changes a file already there.
 *     A line `// …` skips to the next place in the file, and the lines
 *     between two of them have to be found together, exactly once.
 *   - `bash` is what the reader runs.
 *
 * A block it cannot read, or a change with no place to go, throws with
 * the page's line, because a reader would be stuck there too.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = join(import.meta.dirname, '../../apps/docs/guide/tutorial.md');

/** One code block of the page. */
export type TutorialBlock =
  | { readonly kind: 'write'; readonly line: number; readonly file: string; readonly code: string }
  | { readonly kind: 'change'; readonly line: number; readonly file: string; readonly hunks: readonly string[][] }
  | { readonly kind: 'run'; readonly line: number; readonly commands: readonly string[] };

/** One numbered heading, and what the reader does under it. */
export interface TutorialStep {
  readonly title: string;
  readonly blocks: readonly TutorialBlock[];
}

const NAMED = /^ ?\/\/ (src\/[\w.-]+\.tsx?)$/;
const SKIP = ' // …';

function readBlock(language: string, body: string, line: number): TutorialBlock {
  if (language === 'bash') {
    return { kind: 'run', line, commands: body.trim().split('\n') };
  }
  const [first, ...rest] = body.split('\n');
  const file = NAMED.exec(first!)?.[1];
  if (file === undefined) {
    throw new Error(`tutorial.md:${line}: a ${language} block has to open with the file it is, as // src/name.ts.`);
  }
  if (language !== 'diff') {
    return { kind: 'write', line, file, code: body };
  }
  const hunks: string[][] = [[]];
  for (const text of rest) {
    if (text === SKIP) {
      hunks.push([]);
    } else {
      hunks.at(-1)!.push(text);
    }
  }
  // A blank context line loses its leading space in an editor, and the block's own last line is one.
  if (hunks.at(-1)!.at(-1) === '') {
    hunks.at(-1)!.pop();
  }
  return { kind: 'change', line, file, hunks: hunks.filter(hunk => hunk.length > 0) };
}

/** The page's numbered steps, in order. */
export function tutorialSteps(source = readFileSync(PAGE, 'utf8')): TutorialStep[] {
  const steps: { title: string; blocks: TutorialBlock[] }[] = [];
  const parts = /^## (.+)$|^```(\w+)\n([\s\S]*?)^```$/gm;
  for (const match of source.matchAll(parts)) {
    const [, heading, language, body] = match;
    if (heading !== undefined) {
      steps.push({ title: heading, blocks: [] });
      continue;
    }
    const line = source.slice(0, match.index).split('\n').length;
    const step = steps.at(-1);
    if (step === undefined) {
      throw new Error(`tutorial.md:${line}: a code block before the first step.`);
    }
    step.blocks.push(readBlock(language!, body!, line));
  }
  return steps.filter(step => /^\d+\. /.test(step.title));
}

/** A file after a change, or an error naming the lines that are not in it. */
export function applyChange(source: string, block: Extract<TutorialBlock, { kind: 'change' }>): string {
  const lines = source.split('\n');
  let from = 0;
  for (const hunk of block.hunks) {
    const before = hunk.filter(line => !line.startsWith('+')).map(line => line.slice(1));
    const after = hunk.filter(line => !line.startsWith('-')).map(line => line.slice(1));
    const places = lines.flatMap((_, at) =>
      at >= from && before.every((line, offset) => lines[at + offset] === line) ? [at] : []
    );
    if (places.length !== 1) {
      throw new Error(
        `tutorial.md:${block.line}: ${block.file} has ${places.length} places for this change, and it needs one:\n${before.join('\n')}`
      );
    }
    lines.splice(places[0]!, before.length, ...after);
    from = places[0]! + after.length;
  }
  return lines.join('\n');
}

/** Every file the page has the reader write, as it stands after the last step. */
export function finishedFiles(steps = tutorialSteps()): Map<string, string> {
  const files = new Map<string, string>();
  for (const block of steps.flatMap(step => step.blocks)) {
    if (block.kind === 'write') {
      files.set(block.file, block.code);
    } else if (block.kind === 'change') {
      const source = files.get(block.file);
      if (source === undefined) {
        throw new Error(`tutorial.md:${block.line}: ${block.file} is changed before it is written.`);
      }
      files.set(block.file, applyChange(source, block));
    }
  }
  return files;
}
