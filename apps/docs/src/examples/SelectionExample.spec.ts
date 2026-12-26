import { describe, expect, it } from 'vitest';

import { Button, Column, Text, type UiNode } from 'gesso-core';
import { selectableTextNodes, selectionRangeOf } from 'gesso-core/internal';
import { createComponent, type ShellRequest } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { authorOf, MESSAGES, SupportThread, THREAD } from './SelectionExample';

/** The selectable text, top to bottom. */
const HEADING = THREAD.subject;
const AUTHOR = authorOf(MESSAGES[0].authorId);
const FIRST = MESSAGES[0].body;
const SECOND = MESSAGES[1].body;
const CHROME = [THREAD.status, ...THREAD.tags].join(' · ');
const BUTTON = `Copy ${THREAD.orderId}`;
const SECOND_AUTHOR = authorOf(MESSAGES[1].authorId);
/** What a selection over the whole thread copies: one newline between nodes, the status line left out. */
const EVERYTHING = [HEADING, AUTHOR, FIRST, SECOND_AUTHOR, SECOND].join('\n');

const SIZE = { width: 520, height: 420 };

const mount = () => renderTest(createComponent(SupportThread, {}), SIZE);

/** The first character of a node's first line, where a drag starts. */
function startOf(ui: Rendered, node: UiNode): { x: number; y: number } {
  const box = ui.getLayout(node);
  return { x: box.x, y: box.y + 1 };
}

/**
 * Past the right end of a node's last line, where a drag that means
 * "all of this" ends. The point is outside the node, so it takes the
 * controller's nearest-selectable-node path, which is what a real drag
 * into the margin does.
 */
function endOf(ui: Rendered, node: UiNode): { x: number; y: number } {
  const box = ui.getLayout(node);
  return { x: box.x + box.width + 8, y: box.y + box.height - 1 };
}

function dragBetween(ui: Rendered, from: UiNode, to: UiNode): void {
  const start = startOf(ui, from);
  const stop = endOf(ui, to);
  ui.fireEvent.pointerDown(start.x, start.y);
  ui.fireEvent.pointerMove(stop.x, stop.y, { buttons: 1 });
  ui.fireEvent.pointerUp(stop.x, stop.y);
  ui.frame();
}

/**
 * The page claims a drag crosses node boundaries, that copy sends the
 * selected text to the shell with a newline between nodes, that
 * `selectable={false}` and a button's label stay out of it, and that
 * Escape drops the selection. Each is a test.
 */
describe('the docs selection example', () => {
  it('carries one selection across three text nodes', () => {
    const ui = mount();
    const heading = ui.getByText(HEADING);
    const first = ui.getByText(FIRST);
    const second = ui.getByText(SECOND);

    dragBetween(ui, heading, second);

    // The first node from the press, every node between it and the
    // last one whole, and the last one up to where the pointer stopped.
    expect(selectionRangeOf(heading)).toEqual({ start: 0, end: HEADING.length });
    expect(selectionRangeOf(first)).toEqual({ start: 0, end: FIRST.length });
    expect(selectionRangeOf(second)).toEqual({ start: 0, end: SECOND.length });

    // One newline joins one node's text to the next, which is the
    // paragraph break a reader expects when they paste it.
    expect(ui.runtime.input.selection.selectedText()).toBe(EVERYTHING);
  });

  it('sends the selected text to the shell on the copy shortcut', () => {
    const ui = mount();
    const requests: ShellRequest[] = [];
    ui.runtime.onShellRequest(request => requests.push(request));

    dragBetween(ui, ui.getByText(HEADING), ui.getByText(SECOND));
    ui.fireEvent.keyDown('c', { ctrl: true });

    // A component's `copyText` and the copy shortcut make the same
    // request; the shell is the only thread that can answer it.
    expect(requests).toEqual([{ type: 'clipboard', id: 1, text: EVERYTHING }]);
  });

  it('sends the order number when the button asks the shell for it', () => {
    const ui = mount();
    const requests: ShellRequest[] = [];
    ui.runtime.onShellRequest(request => requests.push(request));

    ui.fireEvent.click(ui.getByRole('button', { name: BUTTON }));
    ui.frame();

    expect(requests).toEqual([{ type: 'clipboard', id: 1, text: THREAD.orderId }]);
    expect(ui.getByText('Copied')).toBeDefined();
  });

  it('leaves the opted-out status line and the button label out of select all', () => {
    const ui = mount();
    const caption = ui.getByText(CHROME);
    const buttonLabel = ui.getByText(BUTTON);

    ui.fireEvent.keyDown('a', { ctrl: true });
    ui.frame();

    expect(selectionRangeOf(ui.getByText(HEADING))).toEqual({ start: 0, end: HEADING.length });
    expect(selectionRangeOf(ui.getByText(SECOND))).toEqual({ start: 0, end: SECOND.length });
    // `selectable={false}`, and a `<button>` opting its own label out,
    // keep both of these out of the corpus entirely.
    expect(selectionRangeOf(caption)).toBeUndefined();
    expect(selectionRangeOf(buttonLabel)).toBeUndefined();
    expect(ui.runtime.input.selection.selectedText()).toBe(EVERYTHING);
  });

  it('takes a word on the second press and drops everything on Escape', () => {
    const ui = mount();
    const heading = ui.getByText(HEADING);
    const at = startOf(ui, heading);

    ui.fireEvent.pointerDown(at.x, at.y);
    ui.fireEvent.pointerUp(at.x, at.y);
    ui.fireEvent.pointerDown(at.x, at.y);
    ui.fireEvent.pointerUp(at.x, at.y);
    ui.frame();

    // The word under the press, not the line.
    expect(selectionRangeOf(heading)).toEqual({ start: 0, end: HEADING.split(' ')[0].length });

    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(selectionRangeOf(heading)).toBeUndefined();
    expect(ui.runtime.input.selection.hasSelection).toBe(false);
  });

  it('lets a label inside a button opt back in', () => {
    // `selectable` is read up the ancestor chain, and the nearest
    // answer wins, so the node's own `true` beats the button's default.
    const ui = renderTest(
      Column(
        {},
        Button({ label: 'Save' }, Text({ text: 'Save' })),
        Button({ label: 'Quote' }, Text({ text: 'Quote', selectable: true }))
      ),
      SIZE
    );

    const selectable = selectableTextNodes(ui.runtime.layoutRoot()).map(node => node.properties.get('text'));
    expect(selectable).toEqual(['Quote']);
  });
});
