import { describe, expect, it } from 'vitest';

import { Box, type UiSemanticsPatch } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderPanel } from './SemanticsExample';

/** The name each patch leaves behind; a removal has none. */
function names(patches: readonly UiSemanticsPatch[]): (string | undefined)[] {
  return patches.map(patch => (patch.op === 'remove' ? undefined : patch.node.label));
}

/**
 * Mounts the panel with a listener on the seam a mirror attaches to,
 * so the spec sees what each frame emitted rather than only what the
 * tree holds afterwards.
 */
function mount() {
  const updates: UiSemanticsPatch[][] = [];
  const ui = renderTest(createComponent(OrderPanel, {}), {
    width: 420,
    height: 260,
    onCreate: runtime => runtime.onSemantics(update => updates.push([...update.patches]))
  });
  return { ui, updates };
}

describe('the docs semantics example', () => {
  // #region records
  it('emits one record for each thing that means something, and none for the rest', () => {
    const { updates } = mount();

    expect(updates).toHaveLength(1);
    const added = updates[0].map(patch => (patch.op === 'add' ? patch.node : null));
    expect(added.map(record => record?.role)).toEqual(['region', 'heading', undefined, 'progressbar', 'button']);
    expect(names(updates[0])).toEqual([
      'Order #4995',
      'Order #4995 for Joseph Begay',
      '1 Planter with saucer, 1 Moss mug, 1 Serving bowl. $132.00',
      'Delivery',
      'Mark as shipped'
    ]);
    // Every record hangs off the region. The rows that only lay out,
    // the tracker's four steps and the hidden status are not there.
    expect(added.slice(1).every(record => record?.parent === added[0]?.id)).toBe(true);
  });
  // #endregion records

  it('carries the tracker value and the button description', () => {
    const { ui } = mount();

    expect(ui.getSemantics(ui.getByRole('progressbar'))).toMatchObject({
      label: 'Delivery',
      valueNow: 2,
      valueMin: 1,
      valueMax: 4,
      valueText: 'Packed, step 2 of 4'
    });
    expect(ui.getSemantics(ui.getByRole('button')).description).toBe('Emails the customer when the order moves on');
    // A progress bar's steps are drawn, not read.
    expect(ui.querySemantics(ui.getByText('Shipped'))).toBeNull();
  });

  it('renames the button and moves the tracker on the frame that changes them', () => {
    const { ui, updates } = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Mark as shipped' }));
    ui.frame();

    expect(names(updates[1])).toContain('Mark as delivered');
    expect(ui.getSemantics(ui.getByRole('progressbar')).valueText).toBe('Shipped, step 3 of 4');
  });

  it('adds the status record only when it becomes visible', () => {
    const { ui, updates } = mount();
    expect(ui.queryByRole('status')).toBeNull();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Mark as shipped' }));
    ui.frame();

    expect(names(updates.at(-1)!)).toContain('Emailed Joseph Begay');
    expect(ui.getByRole('status')).toHaveSemantics({ role: 'status', name: 'Emailed Joseph Begay' });
  });

  it('says the last step leaves the button disabled', () => {
    const { ui } = mount();
    ui.fireEvent.click(ui.getByRole('button'));
    ui.frame();
    ui.fireEvent.click(ui.getByRole('button'));
    ui.frame();

    expect(ui.getSemantics(ui.getByRole('button'))).toMatchObject({ label: 'Delivered', disabled: true });
  });

  it('says nothing to a listener on a frame that only repainted', () => {
    const { ui, updates } = mount();
    const box = ui.getLayout(ui.getByRole('button'));
    const emitted = updates.length;
    const framesSoFar = ui.frames.length;

    // Hovering the button tints it. Pixels change; nothing means
    // anything new, so there is no update to send.
    ui.fireEvent.pointerMove(box.x + box.width / 2, box.y + box.height / 2);
    ui.frame();

    expect(ui.frames.length).toBe(framesSoFar + 1);
    expect(updates).toHaveLength(emitted);
  });

  it('costs nothing while nothing is reading the tree', () => {
    const ui = renderTest(createComponent(OrderPanel, {}), { width: 420, height: 260 });
    const box = ui.getLayout(ui.getByRole('button'));
    const framesSoFar = ui.frames.length;

    ui.fireEvent.pointerMove(box.x + box.width / 2, box.y + box.height / 2);
    ui.frame();

    expect(ui.frames.length).toBe(framesSoFar + 1);
    expect(ui.frames.at(-1)?.phases.semantics).toBe(0);
  });

  // #region typo
  it('rejects an unknown role when the tree is built, naming the nearest one', () => {
    expect(() => renderTest(Box({ role: 'buton' as 'button' }))).toThrow(/Did you mean 'button'/);
    expect(() => renderTest(Box({ role: 'checkbox', states: ['checkd' as 'checked'] }))).toThrow(
      /Did you mean 'checked'/
    );
  });
  // #endregion typo
});
