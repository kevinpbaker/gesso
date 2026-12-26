/** The element a window is moved by, as each of Electrobun's two ways of finding it sees it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IslandContext, IslandFactory } from 'gesso-framework';

import type { WindowDragEvent } from './windowDrag';
import { windowDragIsland } from './windowDragIsland';

const DRAG = 'electrobun-webkit-app-region-drag';

let changed: () => void = () => {};
const disconnect = vi.fn();
beforeEach(() => {
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(heard: () => void) {
        changed = heard;
      }
      observe(): void {}
      disconnect = disconnect;
    }
  );
});
afterEach(() => vi.unstubAllGlobals());

function make(userAgent: string) {
  const classes = new Set<string>();
  const properties = new Map<string, string>();
  let press: (event: object) => void = () => {};
  const element = {
    style: {
      clipPath: '',
      pointerEvents: 'auto',
      setProperty: (name: string, value: string) => properties.set(name, value)
    },
    classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
    addEventListener: (_name: string, listener: (event: object) => void) => (press = listener)
  };
  const said: WindowDragEvent[] = [];
  const context = {
    document: Object.assign(new EventTarget(), {
      createElement: () => element,
      defaultView: { navigator: { userAgent } }
    }),
    emit: (event: WindowDragEvent) => said.push(event)
  } as unknown as IslandContext<WindowDragEvent>;
  const instance = (windowDragIsland.load as IslandFactory<object, WindowDragEvent>).create({}, context);
  const down = (init: object) => {
    const event = { button: 0, detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...init };
    press(event);
    return event;
  };
  return { element, classes, properties, said, instance, down };
}

describe('windowDragIsland', () => {
  it('is a title bar to Windows only while all of it shows and takes presses', () => {
    const { element, classes, properties, instance } = make('Windows NT 10.0');
    expect(classes.has(DRAG)).toBe(true);
    // A menu over a part of it: WebView2 would go on dragging by the part under the menu.
    element.style.clipPath = 'path("M0 0H10V10H0Z")';
    changed();
    expect(classes.has(DRAG)).toBe(false);
    // The part that shows still moves the window, by Electrobun's own script.
    expect(properties.get('--electrobun-app-region')).toBe('drag');
    element.style.clipPath = '';
    changed();
    expect(classes.has(DRAG)).toBe(true);
    // Under a dialog's backdrop.
    element.style.pointerEvents = 'none';
    changed();
    expect(classes.has(DRAG)).toBe(false);
    instance.dispose?.();
    expect(disconnect).toHaveBeenCalled();
  });

  it('keeps the keyboard where it was, and leaves the press to Electrobun', () => {
    const { down, said } = make('Macintosh');
    for (const detail of [1, 2]) {
      const event = down({ detail });
      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).not.toHaveBeenCalled();
    }
    expect(down({ button: 2 }).preventDefault).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  });

  it('answers a second press on Linux itself', () => {
    const { down, said } = make('X11; Linux x86_64');
    expect(down({ detail: 1 }).stopPropagation).not.toHaveBeenCalled();
    expect(down({ detail: 2 }).stopPropagation).toHaveBeenCalled();
    expect(said).toEqual(['doublePress']);
  });
});
