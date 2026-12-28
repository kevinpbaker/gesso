import { describe, expect, it } from 'vitest';

import { matchRangesOf, selectionRangeOf } from 'gesso-core/internal';
import { createComponent, FindService, FocusService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { CARE, CareGuide } from './FindExample';

const WORD = 'glaze';

/** How many times a word is in a string, ignoring case, without overlaps. */
function count(text: string, word: string): number {
  return text.toLowerCase().split(word.toLowerCase()).length - 1;
}

/** Every match the page's selectable text holds: the heading and the three paragraphs. */
const EXPECTED = [CARE.heading, ...CARE.paragraphs].reduce((sum, text) => sum + count(text, WORD), 0);
const FIRST = CARE.paragraphs[0];
const SECOND = CARE.paragraphs[1];

const SIZE = { width: 520, height: 360 };

const mount = () => renderTest(createComponent(CareGuide, {}), SIZE);

/** The reactive face of the session, which is what the bar binds to. */
const service = (ui: Rendered) => ui.runtime.services.get(FindService);

/** Opens a session the way the button does, then types into the bar's field. */
function search(ui: Rendered, query: string): void {
  ui.fireEvent.click(ui.getByRole('button', { name: 'Find on this page' }));
  ui.frame();
  ui.fireEvent.type(query);
  ui.frame();
}

/**
 * The page claims the bar finds every match in the app's own text,
 * counts them, steps through them with the active one selected, and
 * leaves opted-out text out of the search. Each is a test.
 */
describe('the docs find example', () => {
  it('opens a session and puts the caret in the bar', () => {
    const ui = mount();
    expect(service(ui).open.value).toBe(false);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Find on this page' }));
    ui.frame();

    expect(service(ui).open.value).toBe(true);
    // The bar registers its field with the service, so the session it
    // opens has somewhere to put the caret.
    expect(ui.runtime.services.get(FocusService).focused.value).toBe(ui.getByRole('searchbox'));
  });

  it('finds every match in the page text and none in the opted-out line', () => {
    const ui = mount();
    search(ui, WORD);

    // "Glazes" in the section line would be a match, but the line sets
    // `selectable={false}`, which takes it out of the corpus.
    expect(count(CARE.section, WORD)).toBe(1);
    expect(service(ui).matchCount.value).toBe(EXPECTED);
    expect(matchRangesOf(ui.getByText(FIRST))).toHaveLength(count(FIRST, WORD));
    expect(matchRangesOf(ui.getByText(CARE.section))).toBeUndefined();
  });

  it('makes the active match a real selection, and moves it with Enter', () => {
    const ui = mount();
    search(ui, WORD);

    const first = ui.getByText(FIRST);
    const second = ui.getByText(SECOND);
    const at = FIRST.indexOf(WORD);
    expect(service(ui).activeMatch.value).toBe(1);
    expect(selectionRangeOf(first)).toEqual({ start: at, end: at + WORD.length });
    expect(ui.getByText(`1 of ${EXPECTED}`)).toBeDefined();

    // Enter is the app's in a single-line field, so the bar takes it.
    // Step past the first paragraph's matches into the second.
    for (let step = 0; step < count(FIRST, WORD); step++) {
      ui.fireEvent.keyDown('Enter');
      ui.frame();
    }

    expect(selectionRangeOf(first)).toBeUndefined();
    expect(selectionRangeOf(second)).toEqual({ start: SECOND.indexOf(WORD), end: SECOND.indexOf(WORD) + WORD.length });

    // Back to the first match, then one more step back wraps to the last.
    for (let step = 0; step < count(FIRST, WORD); step++) {
      ui.fireEvent.click(ui.getByLabel('Previous match'));
    }
    ui.frame();
    expect(service(ui).activeMatch.value).toBe(1);
    ui.fireEvent.click(ui.getByLabel('Previous match'));
    ui.frame();
    expect(service(ui).activeMatch.value).toBe(EXPECTED);
  });

  it('ignores case unless it is asked not to', () => {
    const ui = mount();
    search(ui, WORD.toUpperCase());
    expect(service(ui).matchCount.value).toBe(EXPECTED);

    // The bar's Aa toggle sets `matchCase`, and the search runs again.
    ui.fireEvent.click(ui.getByLabel('Match case'));
    ui.frame();
    expect(service(ui).matchCount.value).toBe(0);
  });

  it('says so when a query matches nothing', () => {
    const ui = mount();
    search(ui, 'zebra');

    expect(service(ui).matchCount.value).toBe(0);
    expect(service(ui).activeMatch.value).toBe(0);
    expect(ui.getByText('No results')).toBeDefined();
  });

  it('closes on Escape and leaves the last match selected', () => {
    const ui = mount();
    search(ui, WORD);
    const first = ui.getByText(FIRST);

    ui.fireEvent.keyDown('Escape');
    ui.frame();

    expect(service(ui).open.value).toBe(false);
    // The highlights go with the session; the selection stays, as it
    // does when a browser's find bar closes.
    expect(matchRangesOf(first)).toBeUndefined();
    expect(selectionRangeOf(first)).toEqual({ start: FIRST.indexOf(WORD), end: FIRST.indexOf(WORD) + WORD.length });
  });
});
