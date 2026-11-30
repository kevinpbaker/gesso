import { describe, expect, it } from 'vitest';
import { BehaviorSubject, map } from 'rxjs';

import { createComponent, FindService } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import { Column, Text, type UiChild } from 'gesso-core';

import { FindBar } from './FindBar';

/** A page with something to find on it, and whatever bars the spec asks for. */
function mount(...bars: UiChild[]) {
  const ui = renderTest(Column({ width: 480, height: 240 }, Text({ text: 'the cat and the dog' }), ...bars), {
    width: 480,
    height: 240
  });
  return { ...ui, find: ui.runtime.services.get(FindService) };
}

/** What the bar's field draws: the query, or the placeholder over nothing. */
function fieldText(ui: ReturnType<typeof mount>): unknown {
  return ui.getByRole('searchbox').properties.get('value');
}

describe('FindBar', () => {
  it('opens with the caret in its field, and counts what is typed', () => {
    const ui = mount(createComponent(FindBar, {}));
    ui.find.openFind();
    ui.frame();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('searchbox'));

    ui.fireEvent.type('the');
    ui.frame();

    expect(ui.getByText('1 of 2')).toBeTruthy();
  });

  it('reopens with a field that agrees with the counter', () => {
    const ui = mount(createComponent(FindBar, {}));
    ui.find.openFind();
    ui.frame();
    ui.fireEvent.type('the');
    ui.frame();

    ui.fireEvent.press('Escape');
    ui.frame();
    ui.find.openFind();
    ui.frame();

    // Closing drops the query. The field kept its own copy and showed
    // "the" over "No results" until something was typed.
    expect(ui.find.query.value).toBe('');
    expect(fieldText(ui)).toBe('');
    expect(ui.getByText('No results')).toBeTruthy();
  });

  it('does not take the field away from another bar when it unmounts', () => {
    const first = new BehaviorSubject(true);
    const ui = mount(
      first.pipe(map(on => (on ? [createComponent(FindBar, {})] : []))),
      createComponent(FindBar, { placeholder: 'Second' })
    );

    first.next(false);
    ui.frame();
    ui.find.openFind();
    ui.frame();

    // The second bar registered last. The first one's unmount cleared
    // the service's field regardless, so opening put the caret nowhere.
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('searchbox'));
  });

  it('claims Ctrl/Cmd+F from the browser while it is mounted, and gives it back when it goes', () => {
    const shown = new BehaviorSubject(true);
    const ui = mount(shown.pipe(map(on => (on ? [createComponent(FindBar, {})] : []))));
    const said: boolean[] = [];
    ui.runtime.onShellRequest(request => {
      if (request.type === 'findShortcut') {
        said.push(request.on);
      }
    });
    ui.frame();

    shown.next(false);
    ui.frame();

    expect(said).toEqual([true, false]);
  });

  describe('with a source of its own', () => {
    /** Words in rows a lazy list has not built: the source searches them, and replaces in them. */
    function wordSource(words: string[]) {
      const shown: number[] = [];
      let found: number[] = [];
      let query = '';
      let matchCase = false;
      const same = (word: string) => (matchCase ? word === query : word.toLowerCase() === query.toLowerCase());
      return {
        words,
        shown,
        source: {
          search: (q: string, options: { readonly matchCase: boolean }) => {
            query = q;
            matchCase = options.matchCase;
            found = words.flatMap((w, i) => (same(w) ? [i] : []));
            return found.length;
          },
          activate: (index: number) => shown.push(found[index]),
          clear: () => shown.push(-1),
          replace: (index: number, replacement: string) => {
            words[found[index]] = replacement;
            found = words.flatMap((w, i) => (same(w) ? [i] : []));
            return found.length;
          },
          replaceAll: (replacement: string) => {
            const n = found.length;
            for (const i of found) words[i] = replacement;
            return n;
          }
        }
      };
    }

    it('searches the source rather than the page, and steps through what it found', () => {
      const ui = mount(createComponent(FindBar, {}));
      const data = wordSource(['cat', 'dog', 'Cat', 'the']);
      ui.find.setSource(data.source);
      ui.find.openFind();
      ui.frame();
      ui.fireEvent.type('cat');
      ui.frame();
      // Two in the source; "the" on the page is not counted.
      expect(ui.getByText('1 of 2')).toBeTruthy();
      expect(data.shown).toEqual([0]);
      ui.fireEvent.press('Enter');
      ui.frame();
      expect(ui.getByText('2 of 2')).toBeTruthy();
      expect(data.shown).toEqual([0, 2]);

      ui.fireEvent.click(ui.getByRole('button', { name: 'Match case' }));
      ui.frame();
      expect(ui.getByText('1 of 1')).toBeTruthy();
      expect(ui.getByRole('button', { name: 'Match case' }).properties.get('states')).toEqual(['pressed']);

      ui.fireEvent.press('Escape');
      ui.frame();
      expect(data.shown[data.shown.length - 1]).toBe(-1);
      expect(ui.find.query.value).toBe('');
    });

    it('replaces one match and then all, in a row the toggle shows', () => {
      const ui = mount(createComponent(FindBar, {}));
      const data = wordSource(['cat', 'dog', 'cat', 'cat']);
      ui.find.setSource(data.source);
      ui.find.openFind();
      ui.frame();
      // Hidden until asked for.
      expect(ui.queryByRole('textbox', { name: 'Replace with' })).toBeNull();
      ui.fireEvent.click(ui.getByRole('button', { name: 'Replace' }));
      ui.frame();
      ui.fireEvent.type('cat');
      ui.frame();
      // Into the replace field, as a person would: a press on it.
      const box = ui.getVisibleBox(ui.getByRole('textbox', { name: 'Replace with' }))!;
      ui.fireEvent.pointerDown(box.x + 8, box.y + 8);
      ui.fireEvent.pointerUp(box.x + 8, box.y + 8);
      ui.fireEvent.type('fox');
      ui.fireEvent.press('Enter');
      ui.frame();
      expect(data.words).toEqual(['fox', 'dog', 'cat', 'cat']);
      expect(ui.getByText('1 of 2')).toBeTruthy();
      expect(ui.getByText('Replaced one')).toBeTruthy();

      ui.fireEvent.click(ui.getByRole('button', { name: 'Replace all' }));
      ui.frame();
      expect(data.words).toEqual(['fox', 'dog', 'fox', 'fox']);
      expect(ui.getByText('No results')).toBeTruthy();
      expect(ui.getByText('Replaced 2')).toBeTruthy();
    });

    it('opens with the replace row from openReplace, and offers none for a source that cannot replace', () => {
      const ui = mount(createComponent(FindBar, {}));
      const data = wordSource(['cat']);
      const undo = ui.find.setSource(data.source);
      ui.find.openReplace();
      ui.frame();
      expect(ui.getByRole('textbox', { name: 'Replace with' })).toBeTruthy();
      ui.find.close();
      undo();
      ui.find.setSource({ search: () => 0, activate: () => {}, clear: () => {} });
      ui.find.openReplace();
      ui.frame();
      expect(ui.queryByRole('textbox', { name: 'Replace with' })).toBeNull();
      expect(ui.queryByRole('button', { name: 'Replace' })).toBeNull();
    });
  });
});
