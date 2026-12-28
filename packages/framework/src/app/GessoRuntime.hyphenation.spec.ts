import { describe, expect, it } from 'vitest';
import {
  CharacterCountTextMeasurer,
  Column,
  registerHyphenation,
  Text,
  UiManualFrameClock,
  type Hyphenator
} from 'gesso-core';

import { GessoRuntime } from './GessoRuntime';
import { mockCanvas } from './RuntimeTestUtils';

describe('GessoRuntime and hyphenation', () => {
  it('lays text out again when its language arrives, and asks for it once', async () => {
    let asked = 0;
    let arrive!: (hyphenate: Hyphenator) => void;
    registerHyphenation('sv', () => {
      asked++;
      return new Promise(resolve => (arrive = resolve));
    });
    let clock!: UiManualFrameClock;
    const measurer = new CharacterCountTextMeasurer();
    const runtime = new GessoRuntime({
      // Ten characters to a line, of the measurer's 0.6 of the font size each.
      root: Column(
        {},
        Text({ text: 'stengodsskal', fontSize: 10, lineHeight: 10, width: 60, hyphens: 'auto', lang: 'sv' })
      ),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      textMeasurer: measurer,
      clock: callback => (clock = new UiManualFrameClock(callback))
    });
    const height = () => runtime.debugLayoutBox(runtime.layoutRoot().firstChild!.firstChild!).height;
    runtime.start();
    if (clock.isPending) clock.tick(0);
    // On one line, wider than the box.
    expect(height()).toBe(10);
    expect(asked).toBe(1);
    expect(clock.isPending).toBe(false);

    arrive(word => (word === 'stengodsskal' ? [4, 8] : []));
    await Promise.resolve();
    await Promise.resolve();
    expect(clock.isPending).toBe(true);
    clock.tick(16);
    // stengods-, skal
    expect(height()).toBe(20);
    expect(asked).toBe(1);
    runtime.dispose();
  });
});
