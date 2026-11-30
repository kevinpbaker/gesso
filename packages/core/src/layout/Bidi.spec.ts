import { describe, expect, it } from 'vitest';

import {
  AL,
  AN,
  B,
  BN,
  CS,
  EN,
  ES,
  ET,
  L,
  NSM,
  ON,
  R,
  S,
  WS,
  bidiClassOf,
  bidiClasses,
  lineLevels,
  reorderRuns,
  resolveLevels
} from './Bidi';

/** The levels of `text` as one line, one digit per UTF-16 code unit. */
function levels(text: string, rtl: boolean): string {
  const classes = bidiClasses(text);
  return [...lineLevels(resolveLevels(text, rtl, classes), classes, 0, text.length, rtl)].join('');
}

/** The code units of `text` in the order they are drawn, left to right (no mirroring). */
function visual(text: string, rtl: boolean): string {
  const classes = bidiClasses(text);
  const line = lineLevels(resolveLevels(text, rtl, classes), classes, 0, text.length, rtl);
  return reorderRuns([...line])
    .map(index => text[index])
    .join('');
}

describe('Bidi classes', () => {
  it('classifies the characters the rules turn on', () => {
    expect(bidiClassOf('a'.codePointAt(0)!)).toBe(L);
    expect(bidiClassOf('א'.codePointAt(0)!)).toBe(R);
    expect(bidiClassOf('ب'.codePointAt(0)!)).toBe(AL);
    expect(bidiClassOf('7'.codePointAt(0)!)).toBe(EN);
    expect(bidiClassOf('٧'.codePointAt(0)!)).toBe(AN);
    expect(bidiClassOf('۷'.codePointAt(0)!)).toBe(EN);
    expect(bidiClassOf('+'.codePointAt(0)!)).toBe(ES);
    expect(bidiClassOf('$'.codePointAt(0)!)).toBe(ET);
    expect(bidiClassOf('€'.codePointAt(0)!)).toBe(ET);
    expect(bidiClassOf(','.codePointAt(0)!)).toBe(CS);
    expect(bidiClassOf(0xa0)).toBe(CS);
    expect(bidiClassOf(0x064e)).toBe(NSM);
    expect(bidiClassOf(0x0301)).toBe(NSM);
    expect(bidiClassOf(0x200b)).toBe(BN);
    expect(bidiClassOf(0x0a)).toBe(B);
    expect(bidiClassOf(0x09)).toBe(S);
    expect(bidiClassOf(0x20)).toBe(WS);
    expect(bidiClassOf('!'.codePointAt(0)!)).toBe(ON);
    expect(bidiClassOf('中'.codePointAt(0)!)).toBe(L);
    expect(bidiClassOf('१'.codePointAt(0)!)).toBe(L);
  });

  it('puts a surrogate pair’s class on its first unit', () => {
    const classes = bidiClasses('a😀');
    expect([...classes]).toEqual([L, ON, BN]);
  });
});

describe('resolveLevels', () => {
  it('raises right-to-left text inside a left-to-right paragraph', () => {
    expect(levels('abc אבג def', false)).toBe('00001110000');
    expect(visual('abc אבג def', false)).toBe('abc גבא def');
  });

  it('keeps a Latin phrase left to right inside a Hebrew sentence', () => {
    const text = 'התקינו את האפליקציה Glosswright Pro ב-macOS 15 ומעלה.';
    expect(visual(text, true)).toBe('.הלעמו macOS 15-ב Glosswright Pro היצקילפאה תא וניקתה');
  });

  it('keeps a product code and a number in their own order inside Hebrew and Arabic', () => {
    expect(visual('דגם Model X572 חדש', true)).toBe('שדח Model X572 םגד');
    expect(visual('קוד ABC-123 שלי', true)).toBe('ילש ABC-123 דוק');
    expect(visual('الطلب رقم 1024 وصل', true)).toBe('لصو 1024 مقر بلطلا');
    expect(levels('الطلب رقم 1024 وصل', true)).toBe('111111111122221111');
  });

  it('joins a number across its separators and terminators (W4, W5)', () => {
    expect(levels('$12.50 ש', true)).toBe('22222211');
    expect(levels('1+2=3 אב', true)).toBe('22212111');
  });

  it('makes a European number after an Arabic letter an Arabic number (W2)', () => {
    // Both are raised to 2 in a right-to-left paragraph; what W2 changes
    // is the neutral between: an Arabic number does not carry a
    // left-to-right context into it the way W7 makes a European one do.
    expect(levels('a 1', true)).toBe('222');
    expect(levels('ب 1', true)).toBe('112');
  });

  it('gives a bracket pair the direction of what it encloses (N0)', () => {
    // The example in UAX #9: without N0 the opening bracket would be
    // left to right, between two Latin words.
    expect(levels('smith (fabrikam אבג) דהו', true)).toBe('222221122222222111111111');
    expect(levels('אב (12) גד', true)).toBe('1111221111');
    expect(levels('ab (אב) cd', false)).toBe('0000110000');
  });

  it('resolves an isolate apart from the text around it', () => {
    // RLI ... PDI: the Hebrew inside is at 1, the controls and the text
    // outside at the paragraph's level.
    expect(levels('a⁧אב⁩c', false)).toBe('001100');
    // FSI takes its direction from its first strong character.
    expect(levels('a⁨אב⁩c', false)).toBe('001100');
    expect(levels('א⁨ab⁩ב', true)).toBe('112211');
    // An isolate's content does not reach the neutral outside it: the
    // space before the isolate sits between 'a' and the isolate, which
    // counts as a neutral, so it takes the paragraph's direction.
    expect(levels('א ⁦abc⁩', true)).toBe('1112221');
  });

  it('applies explicit embeddings and overrides', () => {
    // RLO draws Latin right to left; PDF closes it.
    expect(levels('a‮bc‬d', false)).toBe('001110');
    // LRE raises Hebrew to 3: odd, still right to left, inside 2.
    expect(levels('‪אב‬', false)).toBe('0330');
  });

  it('treats each line of a text as its own paragraph', () => {
    expect(levels('אב\ncd', false)).toBe('11000');
  });

  it('leaves ignored characters out of the resolution', () => {
    const text = 'א[x]ב';
    const classes = bidiClasses(text);
    // Hidden, the Latin 'x' no longer splits the Hebrew.
    const hidden = resolveLevels(text, false, classes, offset => offset >= 1 && offset < 4);
    expect([...hidden].join('')).toBe('11111');
    expect(levels(text, false)).toBe('10001');
  });
});

describe('lineLevels (L1)', () => {
  it('puts blanks at the end of a line, and around a tab, at the paragraph level', () => {
    const text = 'אב  ';
    const classes = bidiClasses(text);
    expect([...lineLevels(resolveLevels(text, false, classes), classes, 0, 4, false)].join('')).toBe('1100');
    const tabbed = 'אב \tגד';
    const tabClasses = bidiClasses(tabbed);
    expect([...lineLevels(resolveLevels(tabbed, false, tabClasses), tabClasses, 0, 6, false)].join('')).toBe('110011');
  });
});

describe('reorderRuns (L2)', () => {
  it('reverses from the highest level down to the lowest odd one', () => {
    expect(reorderRuns([0, 1, 0])).toEqual([0, 1, 2]);
    expect(reorderRuns([1, 2, 1])).toEqual([2, 1, 0]);
    expect(reorderRuns([1, 1, 2, 2, 1])).toEqual([4, 2, 3, 1, 0]);
    expect(reorderRuns([0, 2, 0])).toEqual([0, 1, 2]);
  });
});
