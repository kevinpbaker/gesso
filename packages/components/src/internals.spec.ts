import { describe, expect, it } from 'vitest';

import { createComponent, StartingInputs, type Inputs } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import { Column, type UiNode } from 'gesso-core';

import { layoutOf, type ControlLayoutProps } from './internals';
import { Image } from './Media';

/**
 * `layoutOf` reads the layout props a control is fed, and no others.
 *
 * Reading a name from a component's inputs makes a cell for it and
 * subscribes the cell, so a control that read all seventeen names paid
 * for seventeen cells whether or not its caller passed one. A board of a
 * few hundred live screens spent about a tenth of its heap on them.
 */
describe('layoutOf', () => {
  it('reads only the layout names the inputs say they are fed', () => {
    const read: string[] = [];
    const cell = (value: unknown) => ({ value });
    const fed: Record<string, unknown> = { width: cell(40), src: cell('photo.png') };
    const inputs = new Proxy(fed, {
      get: (target, name) => {
        read.push(String(name));
        return target[name as string] ?? cell(undefined);
      }
    }) as unknown as Inputs<ControlLayoutProps>;

    const passed = layoutOf(inputs);

    expect(Object.keys(passed)).toEqual(['width']);
    expect(read).toEqual(['width']);
  });

  it('still passes a layout prop that only a start supplies', () => {
    let node: UiNode | null = null;
    const mounted = renderTest(
      createComponent(StartingInputs, {
        of: { Image: { width: 64 } },
        children: Column(
          {},
          createComponent(Image, { src: 'photo.png', height: 20, ref: (n: UiNode | null) => (node = n) })
        )
      }),
      { width: 400, height: 300 }
    );
    mounted.frame();

    expect(node!.properties.get('width')).toBe(64);
    expect(node!.properties.get('height')).toBe(20);
  });
});
