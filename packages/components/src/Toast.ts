import { distinctUntilChanged, map, skip, type Observable } from 'rxjs';

import { AnimationService, FocusService, input, show, type ComponentContext, type Inputs } from 'gesso-framework';
import {
  Button,
  Row,
  Text,
  UiEnvironmentKeys,
  resolveString,
  slideUp,
  swipeToDismiss,
  type SwipeDirection,
  type MotionStateInput,
  type UiChild,
  type UiNode
} from 'gesso-core';
import { useOverlay } from './overlay';
import { overlayMotion, panelFade } from './overlayMotion';
import { wordsFor } from './messages';

/**
 * A message that announces itself and goes away.
 *
 * It takes no focus — a notification that stole the keyboard from what
 * the user was doing would be a bug, not a feature — so it is read
 * through its role rather than visited: `alert` interrupts, `status`
 * waits its turn. That distinction is the only reason `tone` exists.
 *
 * Auto-dismiss is a plain timer. It is cleared when the toast closes
 * or its component unmounts, so a toast cannot outlive the screen that
 * raised it. It waits while the pointer is on the toast or focus is in
 * it, and starts again, from the whole duration, when they leave: a
 * toast must not close under somebody reading it or about to press its
 * action.
 *
 * A toast kept up while its `message` changes is showing a new notice,
 * so the new one has the whole duration from then. Its action, tone and
 * label follow their inputs as they change, whenever they change.
 *
 * Writing `open` true again while it is up is not a change, so it does
 * not restart the timer: an input cell passes on a value that differs
 * from the last, and there is nothing here to hear. The same message a
 * second time is not heard either. To raise that notice anew, close it
 * first or mount a fresh toast keyed by the notice.
 */
export interface ToastProps {
  open?: boolean;
  onClose?: () => void;
  message?: string;
  /** `info` waits its turn; `error` interrupts. */
  tone?: 'info' | 'error';
  /** Milliseconds before it dismisses itself. 0 keeps it up. */
  duration?: number;
  /** Shows a button that closes it. */
  dismissible?: boolean;
  /**
   * The text of a button that does something about the notice: "Undo",
   * "Retry", "View". Pressing it calls `onAction` and closes the toast.
   */
  action?: string;
  onAction?: () => void;
  /**
   * A second button, after `action`: "Show", for where the thing the
   * notice is about has gone. Pressing it calls `onSecondAction` and
   * closes the toast.
   */
  secondAction?: string;
  onSecondAction?: () => void;
  /**
   * Which part of the bottom edge it's pinned to. `bottom-start` is the
   * corner a line of text starts from, and `bottom-end` the one it ends
   * at: the left and the right in left-to-right text, the other way
   * round in right-to-left text, read where the toast is declared.
   */
  placement?: ToastPlacement;
  /** Pixels between the toast and the viewport's edges. */
  offset?: number;
  /**
   * The most pixels it is wide: a longer message goes on over more
   * lines, its buttons beside it. Default: none, one line as wide as
   * the message. Follows its input as it changes.
   */
  maxWidth?: number;
  /**
   * Where it comes from as it appears, on the clock where it is drawn.
   * Default: it fades in rising 8 pixels. `null` shows it at once. Read
   * when it opens.
   */
  enter?: MotionStateInput | null;
  /** Where it goes as it leaves. Default: the way it came. `null` takes it away at once. Read when it closes. */
  exit?: MotionStateInput | null;
  /**
   * A swipe flicks it away, fading as it goes: towards the side of the
   * screen it is pinned to, or down from `bottom`. Past half its width,
   * or flicked; short of that it springs back. Default false. Only while
   * `dismissible`. Read when it opens.
   */
  swipeToDismiss?: boolean;
}

/** A toast's way in and out by default: up a little from the edge it is pinned to. */
const TOAST_MOTION: MotionStateInput = [panelFade, slideUp(8)];

export type ToastPlacement = 'bottom-start' | 'bottom' | 'bottom-end';

export function Toast(inputs: Inputs<ToastProps>, ctx: ComponentContext): UiChild {
  const say = wordsFor(ctx);
  const message = input(inputs.message, '');
  const tone = input(inputs.tone, 'info');
  const duration = input(inputs.duration, 4000);
  const dismissible = input(inputs.dismissible, true);
  const action = input(inputs.action, '');
  const secondAction = input(inputs.secondAction, '');
  const placement = input(inputs.placement, 'bottom-start');
  const offset = input(inputs.offset, 24);
  const swipeable = input(inputs.swipeToDismiss, false);
  const overlay = useOverlay(ctx, 'toast');
  const moves = overlayMotion(ctx, {
    enter: () => (inputs.enter.value === undefined ? TOAST_MOTION : inputs.enter.value),
    exit: () => (inputs.exit.value === undefined ? TOAST_MOTION : inputs.exit.value),
    timing: { duration: 'normal', easing: 'decelerate' },
    leavesAfter: () => (duration.value > 0 ? duration.value : null)
  });
  const focus = ctx.inject(FocusService);
  const animations = ctx.inject(AnimationService);
  // Its time is the clock's where it is drawn, so a toast played slowed
  // or paused in a design tool leaves when its motion says it would.
  const clock = ctx.environment(UiEnvironmentKeys.clock);
  let timer: (() => void) | null = null;
  let placeholder: UiNode | null = null;
  /** The toast's node while it is up. */
  let shown: UiNode | null = null;
  /** Whether the pointer is on it, and whether focus is in it: either holds the timer. */
  let pointed = false;
  let focused = false;

  const cancel = (): void => {
    if (timer !== null) {
      timer();
      timer = null;
    }
  };
  ctx.onUnmount(cancel);

  /** The whole duration from now, unless it is being read. */
  const start = (): void => {
    cancel();
    if (overlay.isOpen() && duration.value > 0 && !pointed && !focused) {
      timer = animations.after(duration.value, close, { clock });
    }
  };

  // Focus in it is followed through the service and not the toast's own
  // events: the buttons take it, and a focus event does not bubble.
  ctx.effect(focus.focused, node => {
    const inside = shown !== null && contains(shown, node);
    if (inside !== focused) {
      focused = inside;
      if (inside) cancel();
      else start();
    }
  });

  /** Leaves, and says so at once: the exit is only its way out. */
  const close = (): void => {
    cancel();
    if (moves.leaving) {
      return;
    }
    moves.leave(() => overlay.hide());
    inputs.onClose.value?.();
  };

  const act = (): void => {
    inputs.onAction.value?.();
    close();
  };

  const actSecond = (): void => {
    inputs.onSecondAction.value?.();
    close();
  };

  // A new notice in a toast that is up: its own whole duration.
  ctx.effect(message.pipe(distinctUntilChanged(), skip(1)), () => {
    if (overlay.isOpen()) start();
  });

  const isError = tone.pipe(map(t => t === 'error'));

  /** Towards the side it is pinned to, in the direction it was declared in; down from the middle. */
  const swipeDirection = (): SwipeDirection => {
    if (placement.value === 'bottom') {
      return 'down';
    }
    const rtl = placeholder !== null && resolveString(placeholder, 'textDirection') === 'rtl';
    return (placement.value === 'bottom-start') !== rtl ? 'left' : 'right';
  };

  /** One of the notice's buttons, there while it has words. */
  const actionButton = (words: Observable<string>, press: () => void): UiChild =>
    show(
      words.pipe(map(text => text !== '')),
      () =>
        Button({
          text: words,
          paddingLeft: 8,
          paddingRight: 8,
          paddingTop: 4,
          paddingBottom: 4,
          borderRadius: 4,
          textStyle: 'body',
          fontWeight: 600,
          color: 'primary',
          role: 'button',
          label: words,
          // Its words stay on one line: beside a long message it gave up its own width, and "Sign in" stood on two.
          flexShrink: 0,
          onClick: press
        }),
      () => Row({ width: 0 })
    );

  const body = (): UiChild =>
    Row(
      {
        y: 'center',
        gap: 12,
        padding: 12,
        minWidth: 240,
        maxWidth: inputs.maxWidth,
        backgroundColor: 'surface',
        borderWidth: 1,
        borderColor: isError.pipe(map(error => (error ? 'danger' : 'border'))),
        borderRadius: 8,
        role: isError.pipe(map(error => (error ? 'alert' : 'status'))),
        label: message,
        ref: (node: UiNode | null) => (shown = node),
        modifiers:
          swipeable.value && dismissible.value
            ? [
                ...moves.modifiers(),
                // Its own layer, so it adds to the entrance and the exit
                // rather than fighting them for the transform.
                swipeToDismiss({ direction: swipeDirection(), fade: true, onDismiss: close })
              ]
            : moves.modifiers(),
        onPointerEnter: () => {
          pointed = true;
          cancel();
        },
        onPointerLeave: () => {
          pointed = false;
          start();
        }
      },
      Text({
        text: message,
        color: isError.pipe(map(error => (error ? 'danger' : 'text'))),
        textStyle: 'body',
        // An address or a path has no space to break at, and ran under the action.
        textWrap: 'anywhere',
        flexGrow: 1,
        flexShrink: 1,
        minWidth: 0,
        selectable: false
      }),
      // An ordinary button, so it's a tab stop after the screen's own
      // controls, like the ✕ beside it.
      actionButton(action, act),
      actionButton(secondAction, actSecond),
      show(
        dismissible,
        () =>
          Button({
            text: '✕',
            padding: 4,
            borderRadius: 4,
            color: 'textMuted',
            role: 'button',
            label: say('gesso.dismiss'),
            onClick: close
          }),
        () => Row({ width: 0 })
      )
    );

  let wanted = false;
  const sync = (): void => {
    if (wanted && overlay.isOpen() && moves.leaving) {
      // Up again while it was leaving: it comes back, for its whole duration.
      moves.turnBack();
      start();
    } else if (wanted && !overlay.isOpen()) {
      // A toast declared open runs this before its placeholder exists,
      // and opened then it would take no theme: it waits for it.
      if (placeholder === null) {
        return;
      }
      // Neither is on a toast that has only now appeared; a pointer
      // that left one as it closed was not heard leaving.
      pointed = false;
      focused = false;
      overlay.show(body(), {
        ...pin(placement.value, offset.value),
        environment: placeholder,
        onClose: () => {
          cancel();
          moves.reset();
        }
      });
      start();
    } else if (!wanted && overlay.isOpen()) {
      close();
    }
  };
  inputs.open.subscribe(isOpen => {
    wanted = isOpen === true;
    sync();
  });

  // The placeholder stays where the component was declared, which
  // is how the overlay's content inherits this tree's theme.
  return Row({
    ref: (node: UiNode | null) => {
      placeholder = node;
      sync();
    },
    visible: false,
    width: 0,
    height: 0
  });
}

/** Where on the bottom edge the overlay layer puts a toast. */
function pin(placement: ToastPlacement, offset: number) {
  switch (placement) {
    case 'bottom':
      return { bottom: offset, center: 'x' as const };
    case 'bottom-end':
      return { bottom: offset, end: offset };
    default:
      return { bottom: offset, start: offset };
  }
}

function contains(root: UiNode, node: UiNode | null): boolean {
  for (let at = node; at !== null; at = at.parent) {
    if (at === root) {
      return true;
    }
  }
  return false;
}
