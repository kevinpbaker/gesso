import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Button, EditableText, type UiChild, type UiNode } from 'gesso-core';

import { FocusService } from '../app/FocusService';
import { InspectionService } from '../app/InspectionService';
import { mountRuntime } from '../app/RuntimeTestUtils';
import type { ComponentContext } from '../FunctionComponent';
import { OverlayScope } from './OverlayScope';

/**
 * A design tool's board: a frame drawing a screen with its dialog open,
 * beside the tool's own field. The dialog's trap is the frame's, not
 * the tool's.
 */
describe('OverlayScope', () => {
  it("keeps a dialog's trap inside it: the tool around it keeps the keyboard", () => {
    let inspection!: InspectionService;
    let focus!: FocusService;
    const typed: string[] = [];
    let dialogButton!: UiNode;
    function Board(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      focus = ctx.inject(FocusService);
      return (
        <column>
          {EditableText({ value: '', label: 'Search', onInput: event => typed.push(event.value) })}
          <box width={300} height={200}>
            <OverlayScope>
              <column
                ref={(node: UiNode | null) => {
                  if (node !== null) {
                    focus.trap(node);
                  }
                }}>
                {Button({
                  label: 'Resolve',
                  ref: (node: UiNode | null) => void (node !== null && (dialogButton = node))
                })}
              </column>
            </OverlayScope>
          </box>
        </column>
      );
    }
    const mounted = mountRuntime(<Board />);
    mounted.frame();
    mounted.frame();

    const field = inspection.nodesAt(10, 10).find(node => node.type === 'editable-text')!;
    expect(inspection.act(field, 'setValue', 'maya')).toBe(true);
    expect(typed.at(-1)).toBe('maya');
    expect(focus.focused.value).toBe(field);
    expect(focus.trapped.value).toBe(false);
    // Inside the frame, the dialog still holds it.
    expect(inspection.act(dialogButton, 'click')).toBe(true);
    expect(focus.trapped.value).toBe(true);
  });

  // A trap is taken from a `ref`, before its node is in the tree: which scope it is in cannot be told yet.
  it.each([
    ['', false],
    [', in a picture that is inert', true]
  ])('leaves the focus outside where it is when a dialog opens in it later%s', (_said, inert) => {
    const open = new BehaviorSubject(false);
    const heard: string[] = [];
    let focus!: FocusService;
    let field!: UiNode;
    let dialogButton!: UiNode;
    function Dialog(_inputs: unknown, ctx: ComponentContext): UiChild {
      const held = ctx.inject(FocusService);
      return (
        <column focusable tabStop={false} ref={(node: UiNode | null) => void (node !== null && held.trap(node))}>
          {Button({ label: 'Resolve', ref: (node: UiNode | null) => void (node !== null && (dialogButton = node)) })}
        </column>
      );
    }
    function Board(_inputs: unknown, ctx: ComponentContext): UiChild {
      focus = ctx.inject(FocusService);
      return (
        <column>
          {EditableText({
            value: '',
            label: 'Search',
            ref: (node: UiNode | null) => void (node !== null && (field = node)),
            onFocus: () => heard.push('focus'),
            onBlur: () => heard.push('blur')
          })}
          <box width={300} height={200} inert={inert}>
            <OverlayScope>{open.pipe(map(is => (is ? [<Dialog key="dialog" />] : [])))}</OverlayScope>
          </box>
        </column>
      );
    }
    const mounted = mountRuntime(<Board />);
    mounted.frame();
    focus.focus(field);
    open.next(true);
    mounted.frame();
    mounted.frame();
    expect(focus.focused.value).toBe(field);
    expect(focus.trapped.value).toBe(false);
    // Never taken, not taken and given back: a blur closes a menu, or sends a form.
    expect(heard).toEqual(['focus']);

    // It holds the keyboard inside the scope all the same.
    focus.focus(dialogButton);
    expect(focus.focused.value).toBe(inert ? field : dialogButton);
    expect(focus.trapped.value).toBe(!inert);

    focus.focus(field);
    open.next(false);
    mounted.frame();
    expect(focus.focused.value).toBe(field);
    expect(focus.trapped.value).toBe(false);
  });

  it('a dialog outside any scope still takes the focus, once, as it opens', () => {
    const open = new BehaviorSubject(false);
    const took: (string | undefined)[] = [];
    let focus!: FocusService;
    let field!: UiNode;
    function Dialog(_inputs: unknown, ctx: ComponentContext): UiChild {
      const held = ctx.inject(FocusService);
      return (
        <column
          focusable
          tabStop={false}
          onFocus={() => took.push('body')}
          ref={(node: UiNode | null) => void (node !== null && held.trap(node))}>
          {Button({ label: 'Resolve', onFocus: () => took.push('button') })}
        </column>
      );
    }
    function Page(_inputs: unknown, ctx: ComponentContext): UiChild {
      focus = ctx.inject(FocusService);
      return (
        <column>
          {EditableText({
            value: '',
            label: 'Search',
            ref: (node: UiNode | null) => void (node !== null && (field = node))
          })}
          <column>{open.pipe(map(is => (is ? [<Dialog key="dialog" />] : [])))}</column>
        </column>
      );
    }
    const mounted = mountRuntime(<Page />);
    mounted.frame();
    focus.focus(field);
    open.next(true);
    mounted.frame();
    expect(took.at(-1)).toBe('button');
    expect(focus.trapped.value).toBe(true);
    open.next(false);
    mounted.frame();
    expect(focus.focused.value).toBe(field);
    expect(focus.trapped.value).toBe(false);
  });

  it('a trap with nothing to focus is said to be one, though no focus moved', () => {
    const open = new BehaviorSubject(false);
    let focus!: FocusService;
    function Note(_inputs: unknown, ctx: ComponentContext): UiChild {
      const held = ctx.inject(FocusService);
      return <column ref={(node: UiNode | null) => void (node !== null && held.trap(node))} />;
    }
    function Page(_inputs: unknown, ctx: ComponentContext): UiChild {
      focus = ctx.inject(FocusService);
      return <column>{open.pipe(map(is => (is ? [<Note key="note" />] : [])))}</column>;
    }
    const mounted = mountRuntime(<Page />);
    mounted.frame();
    open.next(true);
    mounted.frame();
    expect(focus.focused.value).toBe(null);
    expect(focus.trapped.value).toBe(true);
    open.next(false);
    mounted.frame();
    expect(focus.trapped.value).toBe(false);
  });
});
