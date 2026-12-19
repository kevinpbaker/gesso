import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { formatTime, formatWeekday } from './sample';
import { CLASSES, ClassKeys } from './ClassKeysExample';

function timetable(): Rendered {
  const ui = renderTest(createComponent(ClassKeys, {}), { width: 380, height: 360 });
  ui.frame();
  return ui;
}

/** Which class the list has chosen, read from the row that is drawn as selected. */
function chosen(ui: Rendered): string {
  const lesson = CLASSES.slice(0, 4).find(candidate => {
    const when = ui.getByText(`${formatWeekday(candidate.startsAt)} ${formatTime(candidate.startsAt)}`);
    return when.parent?.getProperty('backgroundColor') === 'selectionBackground';
  });
  return lesson?.id ?? '';
}

function focusList(ui: Rendered): void {
  ui.fireEvent.tab();
  ui.fireEvent.tab();
  ui.frame();
}

/**
 * The page claims a scoped shortcut works only while focus is inside
 * its element, a bare key is never a shortcut while a field has the
 * caret, chords work, and `active` lists exactly what would run.
 */
describe('the docs class timetable keys', () => {
  it('moves through the list with j and k while the list has focus', () => {
    const ui = timetable();
    focusList(ui);

    ui.fireEvent.press('j');
    ui.fireEvent.press('j');
    ui.fireEvent.press('k');
    ui.frame();

    expect(chosen(ui)).toBe(CLASSES[1].id);
  });

  it('lists the keys that work at the focused node', () => {
    const ui = timetable();
    expect(ui.queryByText('First class')).not.toBeNull();
    expect(ui.queryByText('Next class')).toBeNull();

    focusList(ui);
    expect(ui.queryByText('Next class')).not.toBeNull();
    expect(ui.queryByText('Search classes')).not.toBeNull();

    // In the field: the list's keys are out of scope, and a bare key types.
    ui.fireEvent.shiftTab();
    ui.frame();
    expect(ui.queryByText('Next class')).toBeNull();
    expect(ui.queryByText('First class')).toBeNull();
  });

  it('types a bare letter into the field instead of running it', () => {
    const ui = timetable();
    ui.fireEvent.tab();
    ui.fireEvent.type('j');
    ui.frame();

    expect(ui.getByRole('textbox', { name: 'Search' })).toHaveText('j');
    expect(chosen(ui)).toBe(CLASSES[0].id);
  });

  it('runs a chord and an application-wide key from the list', () => {
    const ui = timetable();
    focusList(ui);
    ui.fireEvent.press('j');
    ui.fireEvent.press('j');
    ui.fireEvent.press('g');
    ui.fireEvent.press('g');
    ui.frame();
    expect(chosen(ui)).toBe(CLASSES[0].id);

    ui.fireEvent.press('/');
    ui.frame();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('textbox', { name: 'Search' }));
  });
});
