import { describe, expect, it } from 'vitest';

import { Button, Column, Text } from 'gesso-core';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * The shell answers the browser's `copy` event in the task that fires
 * it, so it cannot ask the runtime for the selection then. The runtime
 * says what is selected as it changes, once per change, after the
 * frame that drew it.
 */
describe('the selected text the runtime reports', () => {
  const mount = () => {
    const mounted = mountRuntime(
      Column({ width: 300 }, Text({ text: 'Subject line', height: 20 }), Text({ text: 'Body text', height: 20 })),
      { width: 300, height: 300 }
    );
    const heard: string[] = [];
    mounted.runtime.onSelectionText(text => heard.push(text));
    mounted.frame();
    return { ...mounted, heard };
  };

  it('says nothing before anything is selected', () => {
    const { heard } = mount();
    expect(heard).toEqual([]);
  });

  it('reports a drag across nodes, and an empty string once it is cleared', () => {
    const { runtime, frame, heard } = mount();
    const { pointer } = runtime.input;

    pointer.pointerDown(1, 5, 1);
    pointer.pointerMove(290, 35, 1);
    pointer.pointerUp(290, 35, 0);
    frame(16);
    expect(heard.at(-1)).toBe('Subject line\nBody text');

    runtime.input.keyboard.keyDown('Escape');
    frame(32);
    expect(heard.at(-1)).toBe('');
  });

  it('reports a change once, not each frame', () => {
    const { runtime, frame, heard } = mount();
    runtime.input.selection.selectAll();
    frame(16);
    frame(32);
    frame(48);
    expect(heard).toEqual(['Subject line\nBody text']);
  });

  it('leaves out text the selection never takes, a button label', () => {
    const mounted = mountRuntime(
      Column({ width: 300 }, Text({ text: 'Order #4987', height: 20 }), Button({ height: 20 }, Text({ text: 'Copy' }))),
      { width: 300, height: 300 }
    );
    const heard: string[] = [];
    mounted.runtime.onSelectionText(text => heard.push(text));
    mounted.frame();
    mounted.runtime.input.selection.selectAll();
    mounted.frame(16);
    expect(heard).toEqual(['Order #4987']);
  });
});
