import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { autoFocus, Box, Button, Column, EditableText, type UiChild, type UiNode } from 'gesso-core';
import { OverlayScope, createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';

import { Popover } from './Popover';

/** A tool with a field or a button focused, and a frame whose content is drawn later. */
function drawn(first: 'field' | 'button', content: () => UiChild, scoped = true) {
  const shown = new BehaviorSubject(false);
  const inside = shown.pipe(map(on => (on ? [content()] : [])));
  let held: UiNode | null = null;
  let blurs = 0;
  const own = { ref: (node: UiNode | null) => (held = node), onBlur: () => void blurs++, modifiers: [autoFocus()] };
  const ui = renderTest(
    Column(
      first === 'field' ? EditableText({ value: 'words', label: 'Words', ...own }) : Button({ text: 'Tool', ...own }),
      Box({ height: 200 }, scoped ? createComponent(OverlayScope, { children: inside }) : Column({}, inside))
    ),
    { width: 400, height: 400 }
  );
  ui.frame();
  expect(ui.runtime.focusedNodeId()).toBe(held!.id);
  shown.next(true);
  ui.frame();
  ui.frame();
  return { kept: ui.runtime.focusedNodeId() === held!.id, blurs };
}

/** A menu that the frame's screen draws open. */
function openMenu(): UiChild {
  const anchor = new BehaviorSubject<UiNode | null>(null);
  return Column(
    Button({ text: 'Profile', ref: (node: UiNode | null) => anchor.next(node) }),
    createComponent(Popover, { anchor, open: true, label: 'Profile menu', content: Button({ text: 'Sign out' }) })
  );
}

describe('focus taken by what an OverlayScope draws', () => {
  const both = [
    ['a popover drawn open', openMenu],
    ['autoFocus', () => Button({ text: 'Auto', modifiers: [autoFocus()] })]
  ] as const;

  it.each(both)('leaves a field outside it that is being typed in alone: %s', (_name, content) => {
    expect(drawn('field', content)).toEqual({ kept: true, blurs: 0 });
  });

  it.each(both)('is taken from anything else, and from a field with no scope between: %s', (_name, content) => {
    expect(drawn('button', content).kept).toBe(false);
    expect(drawn('field', content, false).kept).toBe(false);
  });
});
