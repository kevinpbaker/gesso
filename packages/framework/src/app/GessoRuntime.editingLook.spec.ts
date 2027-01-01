import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Box,
  CharacterCountTextMeasurer,
  Column,
  EditableText,
  ScrollView,
  UiManualFrameClock,
  type EditingState,
  type UiElement
} from 'gesso-core';

import { ServiceRegistry } from '../service/ServiceRegistry';
import { FontService } from './FontService';
import { GessoRuntime } from './GessoRuntime';
import { mockCanvas } from './RuntimeTestUtils';

/** Every glyph is 0.6 of the font size wide: 6px at 10. */
function mount(root: UiElement, services = new ServiceRegistry()) {
  let clock!: UiManualFrameClock;
  let now = 0;
  const states: (EditingState | null)[] = [];
  const runtime = new GessoRuntime({
    root,
    canvas: mockCanvas(800, 600),
    width: 800,
    height: 600,
    textMeasurer: new CharacterCountTextMeasurer(),
    services,
    clock: callback => (clock = new UiManualFrameClock(callback))
  });
  runtime.onEditingState(state => states.push(state));
  runtime.start();
  const frame = () => {
    while (clock.isPending) {
      clock.tick((now += 16));
    }
  };
  frame();
  const click = (x: number, y: number) => {
    runtime.input.pointer.pointerDown(x, y);
    runtime.input.pointer.pointerUp(x, y);
    frame();
  };
  return { runtime, frame, click, states, last: () => states.at(-1) ?? null };
}

const FONT = { fontSize: 10, lineHeight: 12, fontFamily: 'sans' } as const;

describe('EditingState.look', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says where a spellchecked field has its lines, and how they are set', () => {
    const app = mount(
      Column(
        { padding: 10 },
        EditableText({
          ...FONT,
          value: 'helo wrold agian',
          multiline: true,
          spellCheck: true,
          width: 80,
          padding: 5,
          letterSpacing: 0
        })
      )
    );
    app.click(20, 20);
    const { look } = app.last()!;
    // "helo wrold" is 60px of the 70, then "agian".
    expect(look).toMatchObject({
      x: 15,
      y: 15,
      scale: 1,
      width: 70,
      height: 24,
      lineHeight: 12,
      font: 'normal 10px sans, sans-serif',
      textWrap: 'word',
      tabSize: 8,
      clip: { x: 10, y: 10, width: 80, height: 34 },
      cuts: [],
      opacity: 1
    });
    expect(look!.faces).toBeUndefined();
  });

  it('is left out where it could not lie over the text, or was not asked for', () => {
    const value = 'helo wrold';
    const look = (props: Parameters<typeof EditableText>[0], around: object = {}) => {
      const app = mount(Column(around, EditableText({ ...FONT, value, spellCheck: true, width: 200, ...props })));
      app.click(20, 6);
      expect(app.last()).not.toBeNull();
      return app.last()!.look;
    };
    expect(look({})).toBeDefined();
    expect(look({ spellCheck: false })).toBeUndefined();
    expect(look({ secret: true })).toBeUndefined();
    expect(look({ spans: [{ text: 'helo ' }, { text: 'wrold', fontWeight: 700 }] })).toBeUndefined();
    expect(look({ spans: [{ text: 'helo ' }, { text: 'wrold', color: '#ff0000' }] })).toBeDefined();
    expect(look({ value: 'helo '.repeat(5000), multiline: true })).toBeUndefined();
    expect(look({}, { transform: { rotation: 0.1 } })).toBeUndefined();
  });

  it('takes in the whole of a line that scrolls sideways', () => {
    const app = mount(
      Column({}, EditableText({ ...FONT, value: 'helo wrold agian and agian', spellCheck: true, width: 60 }))
    );
    app.click(50, 6);
    expect(app.last()!.look).toMatchObject({ width: 26 * 6 + 4, textWrap: 'none', clip: { x: 0, width: 60 } });
    const before = app.last()!.look!.x;
    app.runtime.input.keyboard.keyDown('End');
    app.frame();
    expect(app.last()!.look!.x).toBeLessThan(before);
  });

  it('is sent again when the field moves, and says what a zoom draws it at', () => {
    const app = mount(
      ScrollView(
        { width: 300, height: 100 },
        Box({ height: 40 }),
        EditableText({ ...FONT, value: 'helo', spellCheck: true, width: 200 }),
        Box({ height: 400 })
      )
    );
    app.click(20, 45);
    expect(app.last()!.look).toMatchObject({ y: 40, clip: { y: 40, height: 12 } });
    app.runtime.wheel(20, 45, 0, 46);
    app.frame();
    expect(app.last()!.look).toMatchObject({ y: -6, clip: { y: 0, height: 6 } });

    const zoomed = mount(
      Column(
        { transform: { scaleX: 2, scaleY: 2 }, width: 200 },
        EditableText({ ...FONT, value: 'helo', spellCheck: true, width: 100, padding: 3 })
      )
    );
    zoomed.click(20, 10);
    expect(zoomed.last()!.look).toMatchObject({ x: 6, y: 6, scale: 2, width: 94, clip: { width: 200 } });
  });

  it('gives the page a worker’s own faces once, under names the page’s fonts do not have', () => {
    vi.stubGlobal('location', { href: 'https://app.test/assets/worker.js' });
    const services = new ServiceRegistry();
    services.register(FontService);
    services.get(FontService).declare([{ family: 'Inter', faces: [{ source: 'inter.woff2', weight: '100 900' }] }], {
      fonts: { add: () => undefined },
      createFace: family => ({ family, load: async () => undefined })
    });
    const app = mount(
      Column({}, EditableText({ ...FONT, fontFamily: 'Inter', value: 'helo', spellCheck: true, width: 200 })),
      services
    );
    app.click(20, 6);
    const [first] = app.states.filter(state => state !== null);
    expect(first!.look!.font).toMatch(/^normal 10px "gesso Inter", Inter, sans-serif/);
    expect(first!.look!.faces).toEqual([
      { family: 'gesso Inter', source: 'https://app.test/assets/inter.woff2', descriptors: { weight: '100 900' } }
    ]);
    app.runtime.input.keyboard.keyDown('Home');
    app.frame();
    app.runtime.input.keyboard.keyDown('End');
    app.frame();
    expect(app.states.length).toBeGreaterThan(1);
    expect(app.last()!.look!.faces).toBeUndefined();
  });
});
