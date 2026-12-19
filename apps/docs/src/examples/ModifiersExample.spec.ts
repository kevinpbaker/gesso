import { describe, expect, it } from 'vitest';
import { map } from 'rxjs/operators';

import {
  Box,
  Column,
  defineModifier,
  UiVisualState,
  type LayoutBox,
  type UiNode,
  type UiVisualStateSet
} from 'gesso-core';
import { createComponent, internalState } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { AssignTeam, TEAM } from './ModifiersExample';

const SIZE = { width: 460, height: 480 };

function mount(): Rendered {
  return renderTest(createComponent(AssignTeam, {}), SIZE);
}

/** The middle of a node's box, in the coordinates a pointer arrives in. */
function centreOf(ui: Rendered, node: UiNode): { x: number; y: number } {
  const box: LayoutBox = ui.getLayout(node);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** The visual states published on the node, as plain strings. */
function states(node: UiNode): string[] {
  return [...((node.getProperty('visualState') as UiVisualStateSet | undefined) ?? [])];
}

function click(ui: Rendered, point: { x: number; y: number }): void {
  ui.fireEvent.pointerDown(point.x, point.y);
  ui.fireEvent.pointerUp(point.x, point.y);
  ui.frame();
}

/**
 * The page's claims, measured: the cascade writes over the declared
 * value and hands it back, a binding that emits meanwhile updates what
 * is handed back, the ring is a decoration only while focused, a press
 * outside lets the choice go, and arguments are compared by value.
 */
describe('the docs modifiers example', () => {
  it('writes over the declared background while hovered, and hands it back on leave', () => {
    const ui = mount();
    const row = ui.getByRole('button', { name: TEAM[1].name });
    expect(row.getProperty('backgroundColor')).toBe('surface');

    const point = centreOf(ui, row);
    ui.fireEvent.pointerMove(point.x, point.y);
    ui.frame();
    expect(row.getProperty('backgroundColor')).toBe('controlBackgroundHovered');
    expect(states(row)).toEqual([UiVisualState.Hovered]);

    // `pressed` is applied over `hovered`, not instead of it.
    ui.fireEvent.pointerDown(point.x, point.y);
    ui.frame();
    expect(row.getProperty('backgroundColor')).toBe('controlBackgroundPressed');
    expect(states(row)).toEqual([UiVisualState.Hovered, UiVisualState.Pressed]);

    // The release is a click, so the declared binding now says
    // selectionBackground while the override still wins.
    ui.fireEvent.pointerUp(point.x, point.y);
    ui.frame();
    expect(row.getProperty('backgroundColor')).toBe('controlBackgroundHovered');

    // Off the row, into the page's padding: the declared value comes
    // back, and it is the one the binding emitted during the override.
    ui.fireEvent.pointerMove(2, SIZE.height - 2);
    ui.frame();
    expect(row.getProperty('backgroundColor')).toBe('selectionBackground');
    expect(states(row)).toEqual([UiVisualState.Normal]);
    expect(ui.getByText(`Assigned to ${TEAM[1].name}, ${TEAM[1].role}`)).toBeDefined();
  });

  it('adds the ring to the row only while it holds focus', () => {
    const ui = mount();
    const row = ui.getByRole('button', { name: TEAM[0].name });
    // The bottom border is a decoration too, so count shapes.
    const resting = row.decorations?.length ?? 0;
    expect(resting).toBeGreaterThan(0);

    ui.fireEvent.tab();
    ui.frame();
    expect(row).toHaveFocus();
    expect(row.decorations!.length).toBeGreaterThan(resting);

    ui.fireEvent.blur();
    ui.frame();
    expect(row.decorations!.length).toBe(resting);
  });

  it('lets the choice go when a press lands outside the list', () => {
    const ui = mount();
    click(ui, centreOf(ui, ui.getByRole('button', { name: TEAM[3].name })));
    expect(ui.getByText(`Assigned to ${TEAM[3].name}, ${TEAM[3].role}`)).toBeDefined();

    click(ui, centreOf(ui, ui.getByText('Assign this conversation')));
    expect(ui.getByText('Nobody assigned')).toBeDefined();
  });

  it('re-attaches a modifier whose callback is written in the render, and not one with equal arguments', () => {
    const counted = defineModifier<{ readonly seen: () => void }>({
      name: 'counted',
      attach(_host, args) {
        args.seen();
      }
    });
    const counts = { shared: 0, equal: 0, fresh: 0 };
    const shared = { seen: () => counts.shared++ };
    const countEqual = (): void => {
      counts.equal++;
    };
    const renders = internalState(0);
    function Rows() {
      return Column(
        renders.pipe(
          map(() =>
            Column(
              Box({ modifiers: [counted(shared)] }),
              Box({ modifiers: [counted({ seen: countEqual })] }),
              Box({ modifiers: [counted({ seen: () => counts.fresh++ })] })
            )
          )
        )
      );
    }
    const ui = renderTest(createComponent(Rows, {}), SIZE);
    for (let render = 0; render < 4; render++) {
      renders.value++;
      ui.frame();
    }

    // A shared value matches on identity and an equal object on its
    // contents; a new function is a new argument, and a kind with no
    // `update` answers that by detaching and attaching again.
    expect(counts).toEqual({ shared: 1, equal: 1, fresh: 5 });
  });
});
