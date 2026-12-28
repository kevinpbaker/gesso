/** The press after a window was moved, said the way WebKit says it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { hearLostPresses } from './lostPress';

class Said extends Event {
  constructor(type: string, { bubbles, cancelable, composed, ...rest }: EventInit = {}) {
    super(type, { bubbles, cancelable, composed });
    Object.assign(this, rest);
  }
}

let target: EventTarget;
let presses: Said[];
let stop: () => void;

beforeEach(() => {
  vi.stubGlobal('PointerEvent', Said);
  target = new EventTarget();
  presses = [];
  stop = hearLostPresses(target as Document);
  target.addEventListener('pointerdown', event => presses.push(event as Said));
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

const say = (type: string, init: object) => target.dispatchEvent(new Said(type, init));
const press = { button: 0, buttons: 1, clientX: 12, clientY: 8 };

it('gives the press the pointerdown it came without', () => {
  say('pointermove', { pointerType: 'mouse', pointerId: 7 });
  say('mousedown', press);
  expect(presses).toMatchObject([{ ...press, pointerId: 7, pointerType: 'mouse', bubbles: true }]);
});

it('says nothing of a press that had one, nor of a second button under a first', () => {
  say('pointerdown', { pointerType: 'mouse', pointerId: 1 });
  say('mousedown', press);
  say('mousedown', { button: 2, buttons: 3 });
  expect(presses).toHaveLength(1);
  // The next is judged by itself.
  say('mousedown', press);
  expect(presses).toHaveLength(2);
});

it('says it once, for a page with two parts that move the window', () => {
  const stopSecond = hearLostPresses(target as Document);
  say('mousedown', press);
  expect(presses).toHaveLength(1);
  stopSecond();
});
