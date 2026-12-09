import { afterEach, describe, expect, it } from 'vitest';

import { bumpFontStack, clearFontStacks, fontStackFor, registerFontStack, tabularFamilyName } from './FontStacks';
import { buildFontString } from './TextRenderer';

describe('font stacks', () => {
  afterEach(() => {
    clearFontStacks();
  });

  it('passes an undeclared family through unchanged', () => {
    expect(fontStackFor('Georgia, serif')).toBe('Georgia, serif');
    expect(buildFontString({ fontWeight: 'normal', fontSize: 14, fontFamily: 'sans-serif' })).toBe(
      'normal 14px sans-serif'
    );
  });

  it('expands a declared family to its stack, quoting names with spaces and leaving generics bare', () => {
    registerFontStack('Inter', ['system-ui', 'Segoe UI', 'sans-serif']);
    expect(fontStackFor('Inter')).toBe('Inter, system-ui, "Segoe UI", sans-serif');
    expect(buildFontString({ fontWeight: 600, fontSize: 16, fontFamily: 'Inter' })).toBe(
      '600 16px Inter, system-ui, "Segoe UI", sans-serif'
    );
  });

  it('quotes the declared family itself when it has a space', () => {
    registerFontStack('Noto Sans', ['sans-serif']);
    expect(fontStackFor('Noto Sans')).toBe('"Noto Sans", sans-serif');
  });

  it('makes the list a new string each time a face arrives', () => {
    registerFontStack('Inter', ['sans-serif']);
    bumpFontStack('Inter');
    expect(fontStackFor('Inter')).toBe('Inter, sans-serif, gesso-reload-1');
    bumpFontStack('Inter');
    expect(fontStackFor('Inter')).toBe('Inter, sans-serif, gesso-reload-2');
    bumpFontStack('Undeclared');
    expect(fontStackFor('Undeclared')).toBe('Undeclared');
  });

  it('is the family alone when nothing falls back', () => {
    registerFontStack('Inter', []);
    expect(fontStackFor('Inter')).toBe('Inter');
  });

  describe('tabular figures', () => {
    it("puts the family's tabular twin in front, and asks for it once", () => {
      let asked = 0;
      registerFontStack('Noto Sans', ['sans-serif'], { requestTabular: () => asked++ });
      expect(asked).toBe(0);
      expect(fontStackFor('Noto Sans', true)).toBe('"Noto Sans gesso-tnum", "Noto Sans", sans-serif');
      expect(fontStackFor('Noto Sans', true)).toBe('"Noto Sans gesso-tnum", "Noto Sans", sans-serif');
      expect(asked).toBe(1);
      // Proportional text still names the family alone, and asks for nothing.
      expect(fontStackFor('Noto Sans')).toBe('"Noto Sans", sans-serif');
      expect(tabularFamilyName('Noto Sans')).toBe('Noto Sans gesso-tnum');
    });

    it('does not ask for the twin until tabular text names the family', () => {
      let asked = 0;
      registerFontStack('Inter', ['sans-serif'], { requestTabular: () => asked++ });
      fontStackFor('Inter');
      buildFontString({ fontWeight: 400, fontSize: 14, fontFamily: 'Inter', fontVariantNumeric: 'normal' });
      expect(asked).toBe(0);
      expect(
        buildFontString({ fontWeight: 400, fontSize: 14, fontFamily: 'Inter', fontVariantNumeric: 'tabular-nums' })
      ).toBe('400 14px "Inter gesso-tnum", Inter, sans-serif');
      expect(asked).toBe(1);
    });

    it('changes the tabular list too when a face arrives', () => {
      registerFontStack('Inter', ['sans-serif'], { requestTabular: () => undefined });
      bumpFontStack('Inter');
      expect(fontStackFor('Inter', true)).toBe('"Inter gesso-tnum", Inter, sans-serif, gesso-reload-1');
      expect(fontStackFor('Inter')).toBe('Inter, sans-serif, gesso-reload-1');
    });

    it('leaves a family that cannot have a twin, or was never declared, as it is', () => {
      registerFontStack('Inter', ['sans-serif']);
      expect(fontStackFor('Inter', true)).toBe('Inter, sans-serif');
      expect(fontStackFor('system-ui, sans-serif', true)).toBe('system-ui, sans-serif');
    });
  });
});
