import { describe, expect, it } from 'vitest';

import { OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SupportInbox } from './DrawerExample';
import { juniper } from './sample';

const SIZE = { width: 640, height: 360 };

const mount = () => renderTest(createComponent(SupportInbox, {}), SIZE);

let clock = 0;
/** Past any slide, so a drawer is at rest or gone. */
const rest = (ui: Rendered): void => {
  ui.frame();
  clock += 5000;
  ui.frame(clock);
};

const entries = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value;
const focusedLabel = (ui: Rendered) => ui.runtime.input.focus.focusedNode?.properties.get('label');

/** Opens a drawer the way a reader does: focus the button, then click it. */
function openWith(ui: Rendered, name: string) {
  const opener = ui.getByRole('button', { name });
  ui.fireEvent.focus(opener);
  ui.fireEvent.click(opener);
  rest(ui);
  return opener;
}

const INBOX = juniper.conversations;

/**
 * The Drawer page claims Filters comes in from the start edge, keeps the
 * keyboard and gives it back, and closes on Escape and on a press on the
 * dimmed page; and that Details comes in from the end edge and leaves
 * the inbox usable. Each is a test.
 */
describe('the docs drawer example', () => {
  it('draws the whole inbox and no drawer until one is opened', () => {
    const ui = mount();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByText(`${INBOX.length} conversations`)).toBeDefined();
  });

  it('opens Filters on the start edge as a named, modal dialog', () => {
    const ui = mount();
    openWith(ui, 'Filters');
    const drawer = ui.getByRole('dialog', { name: 'Filters' });
    expect(ui.getSemantics(drawer).states).toContain('modal');
    expect(ui.getLayout(drawer)).toMatchObject({ x: 0, y: 0, width: 280, height: SIZE.height });
  });

  it('keeps Tab inside Filters, and gives the keyboard back on Escape', () => {
    const ui = mount();
    const opener = openWith(ui, 'Filters');
    expect(ui.runtime.input.focus.trapped).toBe(true);
    const visited = [focusedLabel(ui)];
    for (let i = 0; i < 4; i++) {
      ui.fireEvent.keyDown('Tab');
      visited.push(focusedLabel(ui));
    }
    expect(visited).toEqual(['Close', 'Open only', 'Orders only', 'Apply', 'Close']);
    ui.fireEvent.keyDown('Escape');
    rest(ui);
    expect(entries(ui)).toHaveLength(0);
    expect(ui.runtime.input.focus.focusedNode).toBe(opener);
  });

  it('closes Filters on a press on the dimmed page', () => {
    const ui = mount();
    openWith(ui, 'Filters');
    ui.fireEvent.pointerDown(600, 300);
    ui.fireEvent.pointerUp(600, 300);
    rest(ui);
    expect(entries(ui)).toHaveLength(0);
  });

  it('filters the inbox when Apply is pressed', () => {
    const ui = mount();
    openWith(ui, 'Filters');
    ui.fireEvent.click(ui.getByRole('checkbox', { name: 'Open only' }));
    ui.fireEvent.click(ui.getByRole('button', { name: 'Apply' }));
    rest(ui);
    expect(entries(ui)).toHaveLength(0);
    const open = INBOX.filter(conversation => conversation.status === 'Open');
    expect(open.length).toBeLessThan(INBOX.length);
    expect(ui.getByText(`${open.length} conversations`)).toBeDefined();
  });

  it('opens Details on the end edge, not modal, and follows the next press in the inbox', () => {
    const ui = mount();
    openWith(ui, INBOX[1].subject);
    const drawer = ui.getByRole('dialog', { name: INBOX[1].subject });
    expect(ui.getSemantics(drawer).states ?? []).not.toContain('modal');
    expect(ui.getLayout(drawer)).toMatchObject({ x: SIZE.width - 260, width: 260 });
    expect(ui.runtime.input.focus.trapped).toBe(false);

    // The inbox beside it still takes presses.
    ui.fireEvent.click(ui.getAllByRole('button', { name: INBOX[0].subject })[0]);
    rest(ui);
    expect(ui.getByRole('dialog', { name: INBOX[0].subject })).toBeDefined();
  });
});
