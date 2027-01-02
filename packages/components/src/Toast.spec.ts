import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { AnimationService, createComponent, OverlayService } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import {
  Box,
  Column,
  darkTheme,
  percent,
  provided,
  UiClock,
  UiEnvironmentKeys,
  UiEventType,
  UiGestureEvent,
  UiPointerEvent,
  type UiChild
} from 'gesso-core';
import { Toast, type ToastPlacement, type ToastProps } from './Toast';

/**
 * The parts of a toast the docs example doesn't cover: an action, and
 * where on the bottom edge it's pinned. The example's spec covers the
 * roles, the timer and the dismiss button.
 */
function mount(props: ToastProps) {
  const open = new BehaviorSubject(true);
  const closed = vi.fn(() => open.next(false));
  const ui = renderTest(createComponent(Toast, { ...props, open, onClose: closed }), { width: 600, height: 400 });
  // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
  ui.runtime.services.get(AnimationService).applyReducedMotion(true);
  ui.frame();
  return { ...ui, closed, entries: () => ui.runtime.services.get(OverlayService).entries.value };
}

describe('a toast with an action', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws a button named by the action, which runs it and closes the toast', () => {
    const acted = vi.fn();
    const ui = mount({ message: 'Moved 3 issues to Done', action: 'Undo', onAction: acted });

    ui.fireEvent.click(ui.getByRole('button', { name: 'Undo' }))!;
    ui.frame();

    expect(acted).toHaveBeenCalledTimes(1);
    expect(ui.closed).toHaveBeenCalledTimes(1);
    expect(ui.entries()).toHaveLength(0);
  });

  it('is no wider than its most, a long message on more lines with the buttons still beside it', () => {
    const message = 'Kept Digital Menus Riff over Digital Menus. It is in the next version, with its two states.';
    const wide = (props: ToastProps) => {
      const ui = mount({ message, action: 'Undo', ...props });
      return {
        toast: ui.getLayout(ui.getByRole('status'))!,
        undo: ui.getLayout(ui.getByRole('button', { name: 'Undo' }))!
      };
    };
    const free = wide({});
    const capped = wide({ maxWidth: 320 });
    expect(free.toast.width).toBeGreaterThan(320);
    expect(capped.toast.width).toBe(320);
    expect(capped.toast.height).toBeGreaterThan(free.toast.height);
    expect(capped.undo.width).toBe(free.undo.width);
    expect(capped.undo.x + capped.undo.width).toBeLessThan(capped.toast.x + capped.toast.width);
  });

  it('breaks a long address in its message, which ends before the action', () => {
    const message = `Orders is at http://localhost:4200/orders?token=${'0123456789'.repeat(9)}`;
    const ui = mount({ message, action: 'Undo', maxWidth: 420 });
    const words = ui.getLayout(ui.getByText(message))!;
    const undo = ui.getLayout(ui.getByRole('button', { name: 'Undo' }))!;
    expect(words.x + words.width).toBeLessThanOrEqual(undo.x);
    // On as many lines as words of its length: on fewer, its letters ran on past that width.
    const spaced = message.replace(/\d{5}/g, '1234 ').trim();
    const other = mount({ message: spaced, action: 'Undo', maxWidth: 420 });
    expect(words.height).toBe(other.getLayout(other.getByText(spaced))!.height);
  });

  it('keeps the action on one line beside a long message', () => {
    const height = (message: string) => {
      const ui = mount({ message, action: 'Make a copy', maxWidth: 420 });
      return ui.getLayout(ui.getByRole('button', { name: 'Make a copy' }))!.height;
    };
    expect(
      height(
        'GitHub answers only 60 requests an hour from one network without a sign-in, and yours has used them for now.'
      )
    ).toBe(height('Saved'));
  });

  it('has a second action after the first, each running its own', () => {
    const [undone, went] = [vi.fn(), vi.fn()];
    const ui = mount({
      message: 'Moved 3 issues to Done',
      action: 'Undo',
      onAction: undone,
      secondAction: 'Show',
      onSecondAction: went
    });
    expect(ui.getAllByRole('button')).toHaveLength(3);
    ui.fireEvent.click(ui.getByRole('button', { name: 'Show' }))!;
    expect(went).toHaveBeenCalledTimes(1);
    expect(undone).not.toHaveBeenCalled();
  });

  it('has no action button without an action', () => {
    const ui = mount({ message: 'Saved' });
    expect(ui.getAllByRole('button').map(button => ui.getSemantics(button).label)).toEqual(['Dismiss']);
  });

  it('still dismisses itself on its timer, without running the action', () => {
    const acted = vi.fn();
    const ui = mount({ message: 'Saved', action: 'Undo', onAction: acted, duration: 1000 });

    vi.advanceTimersByTime(1000);
    ui.frame();

    expect(ui.entries()).toHaveLength(0);
    expect(acted).not.toHaveBeenCalled();
  });
});

describe('the motion report of a toast', () => {
  it('says where it goes and how long it waits before it leaves by itself', () => {
    const ui = mount({ message: 'Saved', duration: 3000 });
    const [report] = ui.runtime.inspectNode(ui.getByRole('status')).motion ?? [];
    expect(report).toMatchObject({ kind: 'motion', exit: { opacity: 0.001 }, leavesAfter: 3000, duration: 'normal' });
  });

  it('has no wait when it stays until it is dismissed', () => {
    const ui = mount({ message: 'Saved', duration: 0 });
    const [report] = ui.runtime.inspectNode(ui.getByRole('status')).motion ?? [];
    expect(report.exit).toBeDefined();
    expect(report.leavesAfter).toBeUndefined();
  });
});

describe('a toast played on a clock of its own', () => {
  // A design tool plays a screen slowed or paused. The toast left after
  // its real duration whatever the clock said: at a quarter of the speed
  // it was gone before its entrance finished, and paused it left anyway.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function mountOn(clock: UiClock) {
    const open = new BehaviorSubject(true);
    const closed = vi.fn(() => open.next(false));
    const ui = renderTest(
      Box(
        { width: 600, height: 400, provide: [provided(UiEnvironmentKeys.clock, clock)] },
        createComponent(Toast, { message: 'Saved', duration: 1000, open, onClose: closed })
      ),
      { width: 600, height: 400 }
    );
    let now = 0;
    ui.frame(now);
    /** Real time passing: the runtime's timers, and the frames they ask for. */
    const wait = (ms: number): void => {
      for (let step = 0; step < ms; step += 16) {
        now += 16;
        vi.advanceTimersByTime(16);
        ui.frame(now);
      }
    };
    return { ui, closed, wait };
  }

  it("leaves after its duration in the clock's time, not in real time", () => {
    const { closed, wait } = mountOn(new UiClock({ speed: 0.25 }));
    wait(1500);
    expect(closed).not.toHaveBeenCalled();
    wait(3000);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('stays while the clock is paused, and on a settled clock', () => {
    const paused = mountOn(new UiClock({ speed: 0 }));
    paused.wait(5000);
    expect(paused.closed).not.toHaveBeenCalled();
    const settled = mountOn(new UiClock({ settled: true }));
    settled.wait(5000);
    expect(settled.closed).not.toHaveBeenCalled();
  });
});

describe('where a toast is pinned', () => {
  it('is 24 pixels off the bottom start corner by default', () => {
    const entry = mount({ message: 'Saved' }).entries()[0]!;
    expect([entry.bottom, entry.start, entry.end, entry.center]).toEqual([24, 24, undefined, undefined]);
  });

  it('can sit in the middle of the bottom edge, or at its end, at any distance', () => {
    const middle = mount({ message: 'Saved', placement: 'bottom', offset: 72 }).entries()[0]!;
    expect([middle.bottom, middle.start, middle.end, middle.center]).toEqual([72, undefined, undefined, 'x']);
    const end = mount({ message: 'Saved', placement: 'bottom-end', offset: 16 }).entries()[0]!;
    expect([end.bottom, end.start, end.end, end.center]).toEqual([16, undefined, 16, undefined]);
  });
});

describe('a toast declared open', () => {
  // Found in the issue tracker, which mounts a fresh toast, already
  // open, for each change: it opened before its placeholder was in the
  // tree, with nothing to take a theme from, and drew light on a dark app.
  const themeOf = (ui: ReturnType<typeof renderTest>) =>
    ui.getByRole('status').environment?.get(UiEnvironmentKeys.theme);

  it('takes the theme of the tree it is declared in', () => {
    const ui = renderTest(
      Column({ theme: darkTheme }, createComponent(Toast, { open: true, message: 'Moved 3 issues to Done' })),
      { width: 600, height: 400 }
    );
    ui.frame();
    expect(themeOf(ui)).toBe(darkTheme);
  });

  it('takes it when mounted into a tree that is already there', () => {
    const shown = new BehaviorSubject<UiChild[]>([]);
    const ui = renderTest(Column({ theme: darkTheme }, Column({}, shown)), { width: 600, height: 400 });
    ui.frame();
    shown.next([createComponent(Toast, { open: true, message: 'Moved 3 issues to Done' })]);
    ui.frame();
    expect(themeOf(ui)).toBe(darkTheme);
  });
});

describe('a toast that is being read', () => {
  // Its timer ran whatever the person was doing with it. Tabbing to Undo
  // and reaching it as the four seconds ran out closed the toast under
  // the focus, which went with it, and the pointer resting on it to
  // read a long message saw it leave from under the pointer.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays up while focus is in it, and starts its time again when focus leaves', () => {
    const ui = mount({ message: 'Message deleted', action: 'Undo', duration: 1000 });
    const undo = ui.getByRole('button', { name: 'Undo' });
    ui.fireEvent.focus(undo);
    vi.advanceTimersByTime(5000);
    ui.frame();
    expect(ui.entries()).toHaveLength(1);
    expect(ui.runtime.input.focus.focusedNode).toBe(undo);

    ui.fireEvent.blur();
    ui.frame();
    vi.advanceTimersByTime(999);
    expect(ui.entries()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    ui.frame();
    expect(ui.entries()).toHaveLength(0);
    expect(ui.closed).toHaveBeenCalledTimes(1);
  });

  it('stays up while the pointer is on it, and starts its time again when the pointer leaves', () => {
    const ui = mount({ message: 'Note saved', duration: 1000 });
    const box = ui.getLayout(ui.getByRole('status'));
    ui.fireEvent.pointerMove(box.x + 4, box.y + box.height / 2);
    vi.advanceTimersByTime(5000);
    ui.frame();
    expect(ui.entries()).toHaveLength(1);

    ui.fireEvent.pointerMove(599, 0);
    vi.advanceTimersByTime(999);
    expect(ui.entries()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    ui.frame();
    expect(ui.entries()).toHaveLength(0);
  });
});

describe('a toast in right-to-left text', () => {
  // `start` and `end` are the reading edges. The start corner was the
  // left one whatever the direction, so a toast in an Arabic interface
  // came up in the corner a reader of it looks at last.
  const pinned = (direction: 'ltr' | 'rtl', placement?: ToastPlacement) => {
    const ui = renderTest(
      Column(
        { textDirection: direction, width: percent(100), height: percent(100) },
        createComponent(Toast, { open: true, message: 'Saved', placement })
      ),
      { width: 600, height: 400 }
    );
    // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);
    ui.frame();
    return ui.getLayout(ui.getByRole('status'));
  };

  it('pins the start corner to the right', () => {
    const box = pinned('rtl');
    expect(box.x + box.width).toBe(600 - 24);
    expect(pinned('ltr').x).toBe(24);
  });

  it('pins the end corner to the left', () => {
    expect(pinned('rtl', 'bottom-end').x).toBe(24);
    const box = pinned('ltr', 'bottom-end');
    expect(box.x + box.width).toBe(600 - 24);
  });
});

describe('a toast kept up for a second notice', () => {
  // Found in Gesso Cut, whose one toast gets a second notice before the
  // first has gone: it showed the new words with the first notice's
  // button, tone and label, and closed on the first notice's timer.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function kept(first: ToastProps) {
    const message = new BehaviorSubject(first.message);
    const action = new BehaviorSubject(first.action);
    const tone = new BehaviorSubject(first.tone);
    const onAction = new BehaviorSubject<(() => void) | undefined>(first.onAction);
    const ui = mount({ ...first, message, action, tone, onAction } as unknown as ToastProps);
    const next = (props: Pick<ToastProps, 'message' | 'action' | 'tone' | 'onAction'>) => {
      message.next(props.message);
      action.next(props.action);
      tone.next(props.tone);
      onAction.next(props.onAction);
      ui.frame();
    };
    return { ...ui, next };
  }

  it('shows the new notice’s button, tone and label', () => {
    const undone = vi.fn();
    const retried = vi.fn();
    const ui = kept({ message: 'Moved 3 parts', action: 'Undo', onAction: undone });
    expect(ui.getSemantics(ui.getByRole('status')).label).toBe('Moved 3 parts');

    ui.next({ message: 'Could not save', action: 'Retry', tone: 'error', onAction: retried });

    expect(ui.queryByRole('status')).toBeNull();
    expect(ui.getSemantics(ui.getByRole('alert')).label).toBe('Could not save');
    expect(ui.queryByRole('button', { name: 'Undo' }))!.toBeNull();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Retry' }));
    ui.frame();
    expect(retried).toHaveBeenCalledTimes(1);
    expect(undone).not.toHaveBeenCalled();
  });

  it('drops the button when the new notice has no action, and shows one when it has', () => {
    const ui = kept({ message: 'Moved 3 parts', action: 'Undo' });
    ui.next({ message: 'Saved' });
    expect(ui.getAllByRole('button').map(button => ui.getSemantics(button).label)).toEqual(['Dismiss']);
    ui.next({ message: 'Moved 1 part', action: 'Undo' });
    expect(ui.getAllByRole('button').map(button => ui.getSemantics(button).label)).toEqual(['Undo', 'Dismiss']);
  });

  it('gives the new notice the whole duration', () => {
    const ui = kept({ message: 'Moved 3 parts', action: 'Undo', duration: 1000 } as ToastProps);
    vi.advanceTimersByTime(800);
    ui.next({ message: 'Moved 1 part', action: 'Undo' });

    vi.advanceTimersByTime(999);
    ui.frame();
    expect(ui.entries()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    ui.frame();
    expect(ui.entries()).toHaveLength(0);
    expect(ui.closed).toHaveBeenCalledTimes(1);
  });
});

describe('a toast swiped away', () => {
  function mountSwipeable(props: ToastProps) {
    const open = new BehaviorSubject(true);
    const closed = vi.fn(() => open.next(false));
    const ui = renderTest(createComponent(Toast, { duration: 0, ...props, open, onClose: closed }), {
      width: 600,
      height: 400
    });
    let now = 0;
    const run = (frames: number): void => {
      for (let i = 0; i < frames; i++) ui.frame((now += 16));
    };
    run(40);
    const toast = ui.getByRole('status');
    const swipe = (by: number, velocity = 0): void => {
      const send = (event: UiPointerEvent): void => {
        ui.runtime.input.dispatcher.dispatch(event, toast);
      };
      send(new UiPointerEvent(UiEventType.PanStart, 0, 0));
      send(new UiPointerEvent(UiEventType.PanMove, by, 0));
      send(new UiGestureEvent(UiEventType.PanEnd, by, 0, 0, undefined, undefined, velocity, 0));
    };
    return { ui, toast, swipe, run, closed, entries: () => ui.runtime.services.get(OverlayService).entries.value };
  }

  it('is flicked away towards the side it is pinned to, fading as it goes', () => {
    const { toast, swipe, run, closed, entries } = mountSwipeable({ message: 'Saved', swipeToDismiss: true });
    swipe(-30, -1200);
    run(2);
    expect(toast.properties.get('opacity') as number).toBeLessThan(1);
    run(60);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(entries()).toHaveLength(0);
  });

  it('springs back from a swipe that is short and slow, and from one the wrong way', () => {
    const { toast, swipe, run, closed } = mountSwipeable({
      message: 'Saved',
      swipeToDismiss: true,
      placement: 'bottom-end'
    });
    swipe(30);
    run(120);
    swipe(-200);
    run(120);
    expect(closed).not.toHaveBeenCalled();
    expect(toast.properties.get('transform')).toBeUndefined();
  });

  it('takes no swipe unless asked to', () => {
    const { swipe, run, closed } = mountSwipeable({ message: 'Saved' });
    swipe(-400, -3000);
    run(60);
    expect(closed).not.toHaveBeenCalled();
  });
});
