import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  Box,
  Column,
  createElement,
  DefaultImageResolver,
  DefaultSvgResolver,
  imageSource,
  registerHyphenation,
  Text,
  UiNodeType
} from 'gesso-core';
import type { VectorScene, VectorTextItem } from 'gesso-core/export';
import { coversAny, fontsFor } from './exportFonts';
import { exportSvg } from './exportSvg';

/**
 * The export from a component to its file, without a canvas: sizes, what
 * is in it, and which fonts it carries. How it looks is compared with the
 * screen in Chrome, by `pnpm check:export`.
 */
describe('exportSvg', () => {
  it('lays a component out off screen and writes its words and shapes, as tall as they are', async () => {
    const drawn = await exportSvg(
      Column(
        { padding: 10 },
        Text({ text: 'Invoice 12' }),
        Box({ height: 5000, backgroundColor: '#00ff00' }),
        Text({ text: 'The end' })
      ),
      { width: 300, title: 'Invoice' }
    );
    expect(drawn.width).toBe(300);
    expect(drawn.height).toBeGreaterThan(5000);
    expect(drawn.clipped).toBe(false);
    expect(drawn.errors).toEqual([]);
    expect(drawn.svg).toContain('>Invoice 12</text>');
    // Taller than any screen, and all of it there.
    expect(drawn.svg).toContain('>The end</text>');
    expect(drawn.svg).toContain('<title>Invoice</title>');
  });

  it('cuts to the height asked for', async () => {
    const drawn = await exportSvg(Column(Box({ height: 400, backgroundColor: '#ff0000' })), {
      width: 100,
      maxHeight: 50
    });
    expect(drawn.height).toBe(50);
    expect(drawn.clipped).toBe(true);
  });

  it('waits for the hyphenation of the language its text is in', async () => {
    registerHyphenation('nb', async () => {
      await new Promise(resolve => setTimeout(resolve, 60));
      return word => (word === 'steintøyskål' ? [5, 8] : []);
    });
    const drawn = await exportSvg(Text({ text: 'en steintøyskål', width: 80, hyphens: 'auto', lang: 'nb' }), {
      width: 200
    });
    expect(drawn.svg).toContain('>en stein-</text>');
  });

  it('waits for an SVG picture, and draws its shapes as shapes', async () => {
    const leaf =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 10Q0 0 10 0Z" fill="#2a7a3a"/></svg>';
    const source = `data:image/svg+xml,${encodeURIComponent(leaf)}`;
    const drawn = await exportSvg(
      createElement(UiNodeType.Paint, {
        width: 40,
        height: 40,
        modifiers: [imageSource({ resolver: new DefaultImageResolver(), vectors: new DefaultSvgResolver(), source })]
      }),
      { width: 40 }
    );
    expect([...drawn.failed, ...drawn.unloaded]).toEqual([]);
    expect(drawn.svg).toMatch(/<path d="M0 40C[^"]*" fill="#2a7a3a"/);
    expect(drawn.svg).not.toContain('<image');
  });
});

describe('fontsFor', () => {
  afterEach(() => vi.unstubAllGlobals());

  const text = (words: string, weight = '400', slant = 'normal'): VectorTextItem =>
    ({ kind: 'text', text: words, style: { family: '"Brand", sans-serif', weight, slant } }) as VectorTextItem;
  const scene = (...items: VectorTextItem[]): VectorScene => ({ width: 1, height: 1, items });
  const bytes = (tag: string): ArrayBuffer => new TextEncoder().encode(tag).buffer as ArrayBuffer;
  const family = {
    family: 'Brand',
    faces: [
      { source: bytes('wOF2-regular'), weight: 400 },
      { source: bytes('wOF2-bold'), weight: 700 },
      { source: bytes('wOF2-italic'), weight: 400, style: 'italic' as const },
      { source: bytes('wOF2-cyrillic'), weight: 400, unicodeRange: 'U+0400-04FF' }
    ]
  };
  const carried = async (from: VectorScene): Promise<string[]> =>
    (await fontsFor(from, [family])).map(face => atob(face.src.split(',')[1]!));

  it('carries the faces the words are set in, and no others', async () => {
    expect(await carried(scene(text('hello')))).toEqual(['wOF2-regular']);
    expect(await carried(scene(text('hello'), text('loud', '700')))).toEqual(['wOF2-regular', 'wOF2-bold']);
    expect(await carried(scene(text('hello', '400', 'italic')))).toEqual(['wOF2-italic']);
    expect(await carried(scene(text('привет')))).toEqual(['wOF2-regular', 'wOF2-cyrillic']);
  });

  it('carries the nearest weight there is, as CSS would set it', async () => {
    expect(await carried(scene(text('hello', '800')))).toEqual(['wOF2-bold']);
  });

  it('goes on without a font whose file cannot be read', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const faces = [{ source: 'https://fonts.example/brand.woff2' }];
    expect(await fontsFor(scene(text('hello')), [{ family: 'Brand', faces }])).toEqual([]);
  });

  it('reads a unicode-range as CSS writes one', () => {
    expect(coversAny('U+26, U+4??', new Set([0x4ab]))).toBe(true);
    expect(coversAny('U+0-FF', new Set([0x4ab]))).toBe(false);
    expect(coversAny(undefined, new Set([1]))).toBe(true);
  });
});
