import { afterEach, describe, expect, it } from 'vitest';

import {
  bumpFontStack,
  clearFontStacks,
  declaredFontMetrics,
  fontStackFor,
  registerFontStack,
  tabularFamilyName
} from './FontStacks';
import { buildFontString } from './TextRenderer';

describe('font stacks', () => {
  afterEach(() => {
    clearFontStacks();
  });

  it('draws a family nobody declared in sans-serif where it is not installed, never in the canvas’s own serif', () => {
    expect(fontStackFor('p22-mackinac-pro')).toBe('p22-mackinac-pro, sans-serif');
    expect(fontStackFor('p22-mackinac-pro', true)).toBe('p22-mackinac-pro, sans-serif');
    // Declared later, it is its own stack, a string not used before.
    registerFontStack('p22-mackinac-pro', ['sans-serif'], { faceFamily: 'p22-mackinac-pro kit' });
    expect(fontStackFor('p22-mackinac-pro')).toBe('"p22-mackinac-pro kit", sans-serif');
  });

  it('passes a list and a generic family through unchanged', () => {
    expect(fontStackFor('ui-monospace')).toBe('ui-monospace');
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
    expect(fontStackFor('Undeclared')).toBe('Undeclared, sans-serif');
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

  describe('declared line metrics', () => {
    // An Adobe Fonts kit's Montserrat, as Chrome measures it: each weight reaches a little further than the last.
    const montserrat = [
      { weight: [400, 400] as const, style: 'normal' as const, ascent: 1.042, descent: 0.262 },
      { weight: [700, 700] as const, style: 'normal' as const, ascent: 1.076, descent: 0.266 },
      { weight: [400, 400] as const, style: 'italic' as const, ascent: 1.042 },
      { weight: [100, 100] as const, style: 'normal' as const }
    ];

    it('gives the face CSS picks for the weight and style, in px rounded as Chrome rounds them', () => {
      registerFontStack('montserrat', ['sans-serif'], { faces: montserrat });
      expect(declaredFontMetrics('montserrat', 400, 'normal', 40)).toEqual({ ascent: 42, descent: 10 });
      expect(declaredFontMetrics('montserrat', 'bold', undefined, 40)).toEqual({ ascent: 43, descent: 11 });
      // 500 takes the nearest heavier face up to 500, else the nearest lighter: 400. 600 takes the nearest heavier.
      expect(declaredFontMetrics('montserrat', 500, 'normal', 40)).toEqual({ ascent: 42, descent: 10 });
      expect(declaredFontMetrics('montserrat', '600', 'normal', 40)).toEqual({ ascent: 43, descent: 11 });
      // An italic that declares only its ascent: the descent is the font's own.
      expect(declaredFontMetrics('montserrat', 400, 'italic', 40)).toEqual({ ascent: 42 });
      // 700 italic: no italic covers it or is heavier, so the 400 italic.
      expect(declaredFontMetrics('montserrat', 700, 'italic', 40)).toEqual({ ascent: 42 });
    });

    it('gives none for a face that declares none, a family without faces, or one never declared', () => {
      registerFontStack('montserrat', ['sans-serif'], { faces: montserrat });
      registerFontStack('Inter', ['sans-serif']);
      expect(declaredFontMetrics('montserrat', 100, 'normal', 40)).toBeUndefined();
      expect(declaredFontMetrics('Inter', 400, 'normal', 40)).toBeUndefined();
      expect(declaredFontMetrics('Georgia, serif', 400, 'normal', 40)).toBeUndefined();
      expect(declaredFontMetrics(undefined, 400, 'normal', 40)).toBeUndefined();
    });

    it("picks within a variable face's range", () => {
      registerFontStack('Flex', [], { faces: [{ weight: [100, 900], style: 'normal', ascent: 1, descent: 0.25 }] });
      expect(declaredFontMetrics('Flex', 350, 'normal', 20)).toEqual({ ascent: 20, descent: 5 });
    });
  });

  it("lists a family's faces under their own name, in place of the family, and names its twin from it", () => {
    let asked = 0;
    registerFontStack('poppins', ['Poppins', 'sans-serif'], {
      faceFamily: 'poppins kit',
      requestTabular: () => asked++
    });
    // CSS would match `poppins` to Poppins's faces too: the list names the kit's faces, then the stand-in.
    expect(fontStackFor('poppins')).toBe('"poppins kit", Poppins, sans-serif');
    expect(fontStackFor('poppins', true)).toBe('"poppins kit gesso-tnum", "poppins kit", Poppins, sans-serif');
    bumpFontStack('poppins');
    expect(fontStackFor('poppins', true)).toBe(
      '"poppins kit gesso-tnum", "poppins kit", Poppins, sans-serif, gesso-reload-1'
    );
    expect(asked).toBe(1);
  });
});
