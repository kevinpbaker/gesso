import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { AnimationService, OverlayService, createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import { Box, Button, Column, Text, UiClock, UiEnvironmentKeys, provided, type UiChild, type UiNode } from 'gesso-core';

import { Dialog } from './Dialog';
import { Menu } from './Menu';
import { Popover } from './Popover';
import { Toast } from './Toast';

/**
 * Popover, Menu and Toast had no motion of their own, and Dialog none
 * on the way out: a panel popped in, and closed on the frame it was
 * asked to. Each now enters from where it comes from and leaves the way
 * it came, kept in the overlay layer until its exit has played, on the
 * clock where it is drawn.
 */
function mount(content: (open: BehaviorSubject<boolean>) => UiChild, clock?: UiClock) {
  const open = new BehaviorSubject(false);
  const ui = renderTest(
    Box(
      {
        width: 400,
        height: 400,
        provide: clock === undefined ? undefined : [provided(UiEnvironmentKeys.clock, clock)]
      },
      content(open)
    ),
    { width: 400, height: 400 }
  );
  ui.frame();
  let now = 16;
  return {
    ui,
    open,
    entries: () => ui.runtime.services.get(OverlayService).entries.value,
    /** Frames for `ms`, 16 ms apart. */
    run: (ms: number): void => {
      for (let at = 0; at < ms; at += 16) {
        now += 16;
        ui.frame(now);
      }
    }
  };
}

const opacityOf = (node: UiNode): number => (node.properties.get('opacity') as number | undefined) ?? 1;

const popover =
  (props: Record<string, unknown> = {}) =>
  (open: BehaviorSubject<boolean>) =>
    Column(
      Button({ text: 'Filters', label: 'Filters' }),
      createComponent(Popover, {
        open,
        onOpenChange: (next: boolean) => open.next(next),
        label: 'Filters',
        content: Text({ text: 'Only in stock' }),
        ...props
      })
    );

describe('a popover', () => {
  it('fades in, nearly from nothing, and comes to rest', () => {
    const { ui, open, run } = mount(popover());
    open.next(true);
    ui.frame();
    const panel = ui.getByRole('dialog', { name: 'Filters' });
    expect(opacityOf(panel)).toBeLessThan(0.5);
    run(400);
    expect(opacityOf(panel)).toBe(1);
  });

  it('stays in the layer while it fades out, then goes; focus goes back at once', () => {
    const { ui, open, entries, run } = mount(popover());
    open.next(true);
    run(400);
    const panel = ui.getByRole('dialog', { name: 'Filters' });
    open.next(false);
    run(48);
    expect(entries()).toHaveLength(1);
    expect(opacityOf(panel)).toBeLessThan(1);
    run(400);
    expect(entries()).toHaveLength(0);
  });

  it('turns round when it is opened again on its way out', () => {
    const { ui, open, entries, run } = mount(popover());
    open.next(true);
    run(400);
    open.next(false);
    run(48);
    open.next(true);
    run(600);
    expect(entries()).toHaveLength(1);
    expect(opacityOf(ui.getByRole('dialog', { name: 'Filters' }))).toBe(1);
  });

  it('comes back when it is opened again before its exit has moved at all', () => {
    // Closed and opened in one turn: the exit had started on no frame
    // yet, so the panel stood at rest and the way back moved nothing,
    // while the exit's animations went on and left it faded out.
    const { ui, open, entries, run } = mount(popover());
    open.next(true);
    run(400);
    open.next(false);
    open.next(true);
    run(600);
    expect(entries()).toHaveLength(1);
    expect(opacityOf(ui.getByRole('dialog', { name: 'Filters' }))).toBe(1);
  });

  it('closes at once with no exit, and opens at rest with no entrance', () => {
    const { ui, open, entries } = mount(popover({ enter: null, exit: null }));
    open.next(true);
    ui.frame();
    expect(opacityOf(ui.getByRole('dialog', { name: 'Filters' }))).toBe(1);
    open.next(false);
    ui.frame();
    expect(entries()).toHaveLength(0);
  });

  it('is open at rest on a settled clock, and goes at once when closed there', () => {
    const { ui, open, entries } = mount(popover(), new UiClock({ settled: true }));
    open.next(true);
    ui.frame();
    expect(opacityOf(ui.getByRole('dialog', { name: 'Filters' }))).toBe(1);
    open.next(false);
    ui.frame();
    expect(entries()).toHaveLength(0);
  });

  it('leaves at the speed of its clock', () => {
    const { ui, open, entries, run } = mount(popover(), new UiClock({ speed: 0.25 }));
    open.next(true);
    run(1600);
    open.next(false);
    ui.frame();
    run(300);
    expect(entries()).toHaveLength(1);
    run(1000);
    expect(entries()).toHaveLength(0);
  });

  it('goes at once under reduced motion', () => {
    const { ui, open, entries } = mount(popover());
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);
    open.next(true);
    ui.frame();
    open.next(false);
    ui.frame();
    expect(entries()).toHaveLength(0);
  });
});

describe('a menu', () => {
  it('lets the focus go as it starts to leave, and holds it again when it turns round', () => {
    const { ui, open, run } = mount(o =>
      Column(
        Button({ text: 'Behind', label: 'Behind' }),
        createComponent(Menu, { open: o, items: [{ value: 'a', label: 'First' }] })
      )
    );
    const { focus } = ui.runtime.input;
    const behind = ui.getByRole('button', { name: 'Behind' });
    open.next(true);
    run(400);
    focus.focus(behind);
    expect(focus.focusedNode).not.toBe(behind);

    open.next(false);
    run(48);
    focus.focus(behind);
    expect(focus.focusedNode).toBe(behind);

    open.next(true);
    run(400);
    focus.focus(behind);
    expect(focus.focusedNode).not.toBe(behind);
  });

  it('fades out after Escape before it goes, and says it closed when it has', () => {
    const changes: boolean[] = [];
    const { ui, open, entries, run } = mount(o =>
      createComponent(Menu, {
        open: o,
        items: [
          { value: 'a', label: 'First' },
          { value: 'b', label: 'Second' }
        ],
        onOpenChange: (next: boolean) => {
          changes.push(next);
          o.next(next);
        }
      })
    );
    open.next(true);
    run(400);
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(entries()).toHaveLength(1);
    run(400);
    expect(entries()).toHaveLength(0);
    expect(changes).toEqual([false]);
  });
});

describe('a toast', () => {
  it('rises in, and on its timer fades out before it goes', () => {
    vi.useFakeTimers();
    const { ui, open, entries, run } = mount(o =>
      createComponent(Toast, { open: o, message: 'Saved', duration: 1000, onClose: () => o.next(false) })
    );
    open.next(true);
    ui.frame();
    expect(opacityOf(ui.getByRole('status'))).toBeLessThan(0.5);
    run(400);
    vi.advanceTimersByTime(1000);
    expect(open.value).toBe(false);
    run(48);
    expect(entries()).toHaveLength(1);
    run(600);
    expect(entries()).toHaveLength(0);
    vi.useRealTimers();
  });
});

describe('a dialog', () => {
  it('fades out after Escape before it goes, and reports the close when it has gone', () => {
    let closed = 0;
    const { ui, open, entries, run } = mount(o =>
      createComponent(Dialog, {
        open: o,
        title: 'Rename',
        content: Button({ text: 'OK', label: 'OK' }),
        onClose: () => {
          closed++;
          o.next(false);
        }
      })
    );
    open.next(true);
    run(800);
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(entries()).toHaveLength(1);
    expect(closed).toBe(0);
    run(400);
    expect(entries()).toHaveLength(0);
    expect(closed).toBe(1);
  });
});
