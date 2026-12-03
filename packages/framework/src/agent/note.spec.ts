import { describe, expect, it } from 'vitest';

import { errorNote, notedSurface, type NotedError } from './app';
import type { AgentSurfaceLike } from './AgentSurface';

describe('an agent note', () => {
  it('says the errors since the session’s last call, once, with where the app’s code was', () => {
    const errors: NotedError[] = [{ index: 1, message: 'old' }];
    const note = errorNote(() => errors);
    const call = { name: 'ui_press', context: { session: 'a' } };
    // The first call of all hears what broke before it.
    expect(note(call)).toBe('(1 new error in the app since your last call: old.)');
    errors.push({
      index: 2,
      message: `Event prop 'onClick' on node 'root:0:${'0:'.repeat(30)}' must be a function, got object.\nmore`,
      stack:
        'assertKnownProp@http://x/@fs/u/gesso/packages/core/src/a.ts:1:2\nchip@http://x/src/editor/FrameSizes.tsx?t=1:57:3'
    });
    expect(note(call)).toBe(
      "(1 new error in the app since your last call: Event prop 'onClick' must be a function, got object (at /src/editor/FrameSizes.tsx:57:3).)"
    );
    expect(note(call)).toBeUndefined();
    // A new session starts from the last call of any session: a script that opens one per call misses nothing.
    expect(note({ name: 'board_view', context: { session: 'b' } })).toBeUndefined();
    errors.push({ index: 3, message: 'later' });
    expect(note({ name: 'board_view', context: { session: 'c' } })).toBe(
      '(1 new error in the app since your last call: later.)'
    );
  });

  it('names the newest few and counts the rest', () => {
    const errors: NotedError[] = [];
    const note = errorNote(() => errors);
    note({ name: 'x' });
    for (let index = 1; index <= 5; index++) errors.push({ index, message: `e${index}` });
    expect(note({ name: 'x' })).toBe(
      '(5 new errors in the app since your last call, the newest 3 kinds: e3; e4; e5 and 2 more.)'
    );
  });

  it('counts the same error once, and leaves out what the answer already says', () => {
    const errors: NotedError[] = [];
    const note = errorNote(() => errors);
    note({ name: 'x' });
    for (let index = 1; index <= 3; index++) errors.push({ index, message: 'Same.' });
    errors.push({ index: 4, message: 'Said already.' });
    expect(note({ name: 'x', answer: 'The app threw: Said already.' })).toBe(
      '(3 new errors in the app since your last call: Same (×3).)'
    );
  });

  it('is added to the end of every answer that has one', async () => {
    const surface: AgentSurfaceLike = {
      tools: () => [],
      resources: () => [],
      read: () => undefined,
      call: async () => ({ content: [{ type: 'text' as const, text: 'done' }], isError: false })
    };
    let said: string | undefined = 'note';
    const noted = notedSurface(surface, () => () => said);
    expect((await noted.call('t', {})).content).toEqual([
      { type: 'text', text: 'done' },
      { type: 'text', text: 'note' }
    ]);
    said = undefined;
    expect((await noted.call('t', {})).content).toEqual([{ type: 'text', text: 'done' }]);
  });
});
