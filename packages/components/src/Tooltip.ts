import { combineLatest } from 'rxjs';

import { AnimationService, FocusService, input, type ComponentContext, type Inputs } from 'gesso-framework';
import {
  Box,
  Text,
  UiEnvironmentKeys,
  UiEventType,
  UiNodeType,
  defineModifier,
  type UiChild,
  type UiInputEvent,
  type UiKeyboardEvent,
  type UiModifier,
  type UiNode
} from 'gesso-core';
import { useOverlay, type OverlayHandle, type OverlayPlacement } from './overlay';
import { followedChildren } from './internals';

/**
 * The box a tooltip is, wherever it is opened from.
 *
 * The component below and `tooltip()`, the modifier in `tooltip.ts`,
 * both open this. They are one
 * implementation with two surfaces, and this function is the seam that
 * keeps them from drifting into two tooltips that look different.
 */
export function tooltipContent(text: string): UiChild {
  return Box(
    {
      padding: 6,
      backgroundColor: 'tooltipBackground',
      borderRadius: 4,
      maxWidth: 220,
      // A tooltip must never take a hit: the pointer is on its way
      // to the thing underneath.
      pointerEvents: 'none',
      role: 'tooltip',
      label: text
    },
    // An address or a path has no space to break at, and ran out of the box.
    Text({
      text,
      color: 'tooltipForeground',
      textStyle: 'bodySmall',
      textWrap: 'anywhere',
      selectable: false
    })
  );
}

/**
 * A label that appears beside something after a pause.
 *
 * It wraps its trigger rather than taking an anchor, because it has to
 * listen to that element's pointer and focus, and a component cannot
 * add listeners to a node it does not render. `tooltip()`, below,
 * is the modifier that does, and the two share `tooltipContent` rather
 * than growing a second implementation.
 * Prefer the modifier; this remains for a trigger that is a plain
 * child rather than an element the caller controls.
 *
 * It never takes focus: a tooltip that could be tabbed into would be a
 * trap with no way out. It is described, not visited.
 *
 * Escape closes it, wherever focus is, and leaves it closed until the
 * pointer or the focus arrives again: what appears on hover has to be
 * dismissable without moving either (WCAG 1.4.13), or a tooltip over
 * what somebody wanted to read stays there.
 */
export interface TooltipProps {
  text?: string;
  placement?: OverlayPlacement;
  /** Milliseconds the pointer must rest before it opens. */
  delay?: number;
  children?: UiChild;
}

export function Tooltip(inputs: Inputs<TooltipProps>, ctx: ComponentContext): UiChild {
  const text = input(inputs.text, '');
  const placement = input(inputs.placement, 'top');
  const delay = input(inputs.delay, 400);
  const overlay = useOverlay(ctx, 'tooltip');
  const animations = ctx.inject(AnimationService);
  const clock = ctx.environment(UiEnvironmentKeys.clock);
  let anchor: UiNode | null = null;
  let timer: (() => void) | null = null;

  const cancel = (): void => {
    if (timer !== null) {
      timer();
      timer = null;
    }
  };
  ctx.onUnmount(cancel);

  const show = (): void => {
    if (text.value.length === 0 || overlay.isOpen()) {
      return;
    }
    overlay.show(tooltipContent(text.value), { anchor, placement: placement.value, offset: 6 });
  };

  const hide = (): void => {
    cancel();
    overlay.hide();
  };

  // Keyboard users get it too: a tooltip that only answers to a pointer
  // is a tooltip half the people cannot read. The wrapper is not what
  // takes focus — the control inside it is, and a focus event does not
  // bubble — so it follows focus anywhere inside, and only focus the
  // keyboard can see: a press focuses what it lands on as well, and a
  // tooltip there would arrive just after the click it described.
  const focus = ctx.inject(FocusService);
  let focusedInside = false;
  ctx.effect(combineLatest([focus.focused, focus.focusVisible]), ([node, visible]) => {
    const inside = contains(anchor, node);
    if (inside && visible) {
      focusedInside = true;
      show();
    } else if (focusedInside) {
      focusedInside = false;
      hide();
    }
  });

  return Box(
    {
      ref: (node: UiNode | null) => (anchor = node),
      modifiers: [escapeCloses({ isOpen: () => overlay.isOpen(), close: hide })],
      onPointerEnter: () => {
        cancel();
        timer = animations.after(delay.value, show, { clock });
      },
      onPointerLeave: hide,
      onPointerDown: hide
    },
    followedChildren(inputs.children, () => Text({ text: '' }))
  );
}

export interface TooltipModifierOptions {
  /**
   * What it says. A function is asked each time the tooltip opens,
   * for a label that follows the application — "Undo sort" rather
   * than "Undo" — without the element being rebuilt to change it.
   */
  text: string | (() => string);
  placement?: OverlayPlacement;
  /** Milliseconds the pointer must rest before it opens. */
  delay?: number;
  /**
   * Whether the Escape that closes it goes on to the page as well.
   * Default `false`: one Escape closes one thing, the tooltip. `true`
   * for an application where Escape always means something more, such as
   * an editor that puts a tool down, stops a preview or closes a menu
   * with it: there, a tooltip under the resting pointer took the key,
   * and the first press did nothing the person had asked for.
   */
  sharesEscape?: boolean;
}

/**
 * The same tooltip, attached to an element instead of wrapped around
 * one.
 *
 * The modifier form. It exists because the component above has
 * to wrap its trigger in a `Box` to listen to it, and a wrapper is a
 * node: it takes part in layout, it can stretch where the trigger
 * would not, and it is one more box in the tree for every label in the
 * application. A modifier listens to the element itself and adds
 * nothing to the tree.
 *
 * **Why the context is the first argument.** A modifier cannot inject
 * a service: it has no component of its own to inject into, and the
 * overlay service is per runtime. So the component that renders the
 * element hands over its own overlay entry, which is also what makes
 * the tooltip close when that component unmounts.
 *
 * The engine does the following: an anchored overlay tracks its anchor
 * through scrolls and flips at the viewport edge (L2), so nothing here
 * watches layout.
 */
export function tooltip(ctx: ComponentContext, options: TooltipModifierOptions): UiModifier<TooltipArgs> {
  return tooltipKind({ ...options, overlay: useOverlay(ctx, 'tooltip') });
}

/**
 * The same tooltip on an overlay entry the caller already holds: for a
 * component that makes its tooltips as its rows are built, after its body
 * has run and an entry of its own can no longer be registered. One entry
 * serves every tooltip it makes, since one tooltip is up at a time.
 * Internal to the library.
 */
export function tooltipOn(overlay: OverlayHandle, options: TooltipModifierOptions): UiModifier<TooltipArgs> {
  return tooltipKind({ ...options, overlay });
}

/** What `tooltip()` builds: the options, plus the component's overlay entry. */
export interface TooltipArgs extends TooltipModifierOptions {
  readonly overlay: OverlayHandle;
}

/** The keys that close what is open, and give focus back to what opened it. */
const CLOSING_KEYS: ReadonlySet<string> = new Set(['Escape', 'Enter', ' ']);

const tooltipKind = defineModifier<TooltipArgs>({
  name: 'tooltip',
  attach(host, args) {
    let current = args;
    let timer: (() => void) | null = null;
    tooltipArgs.set(host, next => {
      current = next;
      // An open tooltip whose text changed is reopened with the new
      // text rather than left showing the old one; a closed one is
      // left closed, because a re-render is not a hover.
      if (current.overlay.isOpen()) {
        open();
      }
    });

    const cancel = (): void => {
      if (timer !== null) {
        timer();
        timer = null;
      }
    };
    const open = (): void => {
      const text = typeof current.text === 'function' ? current.text() : current.text;
      if (text.length === 0) {
        return;
      }
      current.overlay.show(tooltipContent(text), {
        anchor: host.node,
        placement: current.placement ?? 'top',
        offset: 6
      });
      openedOn.set(current.overlay, host.node);
    };
    const show = (): void => {
      if (current.overlay.isOpen()) {
        return;
      }
      open();
    };
    const hide = (): void => {
      cancel();
      current.overlay.hide();
    };

    host.on(UiEventType.PointerEnter, () => {
      cancel();
      timer = host.after(current.delay ?? 400, show);
    });
    host.on(UiEventType.PointerLeave, hide);
    host.on(UiEventType.PointerDown, hide);
    // Keyboard users get it too: a tooltip that only answers to a
    // pointer is a tooltip half the people cannot read. Only for focus
    // the keyboard can see, though, as a focus ring is: a press focuses
    // a button as well, and a tooltip that opened on every click would
    // say what the button does just after it was done, and stay there
    // over whatever it opened. The host reports a change of visibility
    // as a focus change, so a key pressed on a clicked button opens it.
    //
    // That key is the one being pressed now, and it is not the tooltip's:
    // an Escape that showed the focus of a clicked button and spent itself
    // closing the tooltip it had just opened never reached the page, so
    // leaving a player opened from a toolbar button took two presses.
    let held = false;
    let shownByKey = false;
    // Focus given back is not focus moved here. An Escape or an Enter that
    // closes a menu, a popover or a dialog puts focus on what opened it,
    // as visible as the key was, and the tooltip then stood over the page
    // and took the next Escape for itself. So focus that arrives by one of
    // those keys opens nothing; a Tab, an arrow or code on its own does.
    let closingKey = false;
    host.onRoot(UiEventType.KeyDown, event => {
      closingKey = CLOSING_KEYS.has((event as UiKeyboardEvent).key);
    });
    host.onRoot(UiEventType.PointerDown, () => {
      closingKey = false;
    });
    host.onFocusChange(focused => {
      if (focused && host.isFocusVisible() && (held || !closingKey)) {
        shownByKey = held && !current.overlay.isOpen();
        show();
      } else if (!focused) {
        hide();
      }
      held = focused;
    });
    // Escape closes it, as the component's does: see `escapeCloses`.
    host.onRoot(UiEventType.KeyDown, event => {
      const spend = !shownByKey && current.sharesEscape !== true;
      shownByKey = false;
      closeOnEscape(event, () => current.overlay.isOpen() && openedOn.get(current.overlay) === host.node, hide, spend);
    });
    // The element can go while the component that rendered it stays —
    // a Run button that turns into Cancel — and an open tooltip is
    // then anchored to nothing, with no pointer left to leave and no
    // focus left to blur. It closes with the element, unless the same
    // tooltip has since been opened on another one.
    host.own(() => {
      cancel();
      if (openedOn.get(current.overlay) === host.node) {
        current.overlay.hide();
      }
    });
  },
  update(host, args) {
    tooltipArgs.get(host)?.(args);
  }
});

/**
 * Escape, heard at the root, closes an open tooltip.
 *
 * At the root because a tooltip the pointer opened is over an element
 * that need not have focus, and a key goes to whatever does: a listener
 * on the trigger would hear Escape only for the tooltips focus opened.
 * In the capture phase, so it is the tooltip's before it is anything
 * underneath: an Escape that closed a tooltip inside a dialog closed
 * the dialog with it. Spent only when it closed something, so with no
 * tooltip open the key goes on to the page as before.
 */
const escapeCloses = defineModifier<{ readonly isOpen: () => boolean; readonly close: () => void }>({
  name: 'tooltipEscape',
  attach(host, args) {
    host.onRoot(UiEventType.KeyDown, event => closeOnEscape(event, args.isOpen, args.close));
  }
});

function closeOnEscape(event: UiInputEvent, isOpen: () => boolean, close: () => void, spend = true): void {
  if ((event as UiKeyboardEvent).key !== 'Escape' || event.defaultPrevented || !isOpen()) {
    return;
  }
  close();
  // The key opened it (see the modifier's focus): it goes on to the page.
  if (!spend) {
    return;
  }
  // A field being typed in keeps its Escape: there it already means "put
  // it back", and a tooltip its focus opened took the key for itself, so
  // cancelling a rename took two presses and the first did nothing the
  // person could see. The tooltip still closes.
  if (event.target?.type === UiNodeType.EditableText) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
}

const tooltipArgs = new WeakMap<object, (args: TooltipArgs) => void>();

/** Which element each tooltip was last opened on, so leaving one does not close it on another. */
const openedOn = new WeakMap<OverlayHandle, UiNode>();

function contains(root: UiNode | null, node: UiNode | null): boolean {
  for (let at = node; at !== null && root !== null; at = at.parent) {
    if (at === root) {
      return true;
    }
  }
  return false;
}
