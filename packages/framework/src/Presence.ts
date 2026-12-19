import { map, type Observable } from 'rxjs';

import {
  Box,
  motion,
  percent,
  type MotionStateInput,
  type MotionTiming,
  type UiChild,
  type UiLength
} from 'gesso-core';
import type { ComponentContext, Inputs } from './FunctionComponent';
import { keptWhileLeaving, type KeptEntry } from './keptWhileLeaving';

/**
 * Keeps a child on screen while it leaves.
 *
 * Animation closed with one thing deliberately open: *"No exit
 * animation. A dialog still leaves on the frame it closes. An exit
 * needs the tree to keep a node that has logically left, which is a
 * component-lifetime question F4 does not settle."* This settles it,
 * and the answer is that the node is not kept — the **definition** is.
 *
 * **Why not in the reconciler.** The obvious move is to make
 * `UiGraphBuilder.removeSubtree` hold a node that wants to animate
 * out. It does not survive contact. The held node has no definition,
 * so every later reconcile has to be taught to look past it; its id is
 * still in the graph's index, so the same element returning collides
 * with it; and its component host must not be released, which means
 * the resolver has to learn about animation. That is three new
 * problems in the one part of the system whose correctness everything
 * else rests on, bought for one feature.
 *
 * Keeping the definition instead costs nothing anywhere else. This
 * component subscribes to a list of children, notices when one stops
 * appearing in it, and goes on rendering that one — as an ordinary
 * child, with an ordinary host — until its exit animation reports that
 * it is done. Then it stops, and the ordinary removal path runs,
 * unchanged and unaware that anything unusual happened. It is what
 * `AnimatePresence` does and what a Svelte `transition:` does, for
 * this reason.
 *
 * **It is a stack, and that is not incidental.** Each child is laid
 * out absolutely inside a positioned container, so a child on its way
 * out holds no space and the one arriving does not wait for it. That
 * is exactly what a screen transition wants — the two screens overlap
 * for as long as the transition lasts — and it is why this is the
 * right shape for a route outlet, a dialog and a toast, and the wrong
 * shape for a row leaving a list, where the neighbours must close the
 * gap behind it. A list wants `AnimatedList`, which keeps a leaving
 * row in its slot by the same bookkeeping (`keptWhileLeaving`).
 */
export interface PresenceProps {
  /**
   * The children, keyed. A child that stops appearing is animated out
   * rather than removed.
   *
   * Identity is the element's `key`. Without one a child is keyed by
   * its position, which for the single swapping child this is most
   * often used for is the same thing — but a list must key its
   * children, exactly as it must anywhere else in this framework.
   */
  children?: UiChild | readonly UiChild[];
  /** Where a child starts when it appears. Omitted means it just appears. */
  enter?: MotionStateInput;
  /**
   * `false` — the children there when the `Presence` is built are
   * simply there, without their `enter`; only a child that appears
   * later enters. What a screen that opens with its sheet already up
   * wants: the sheet is on show, not arriving. `true` (the default)
   * plays the `enter` for every child, the first ones too.
   *
   * Read once, as the `Presence` is built.
   */
  initial?: boolean;
  /**
   * Where a child goes as it leaves. Omitted means it just goes, on
   * the frame it stops being asked for, exactly as it did before this
   * component existed.
   *
   * An `enter` or `exit` that changes opacity dims everything inside
   * the child, including any `sharedElement` morphing across the
   * change — see `RouteTransition` for why the two do not compose and
   * what it looks like when you try.
   */
  exit?: MotionStateInput;
  /**
   * `together` (the default) — the arriving child enters while the
   * departing one leaves, and for a moment both are on screen. What a
   * shared-element transition needs, since the morph is measured off
   * the element that is still standing there.
   *
   * `wait` — the departing child finishes leaving before the arriving
   * one is built at all. Right when the two would read as clutter on
   * top of each other, and wrong whenever anything is shared.
   */
  mode?: 'together' | 'wait';
  /**
   * `true` — a departing child does not move: it stays as it is until
   * every child that arrived with or after it has finished its `enter`,
   * and then goes, with no `exit` played. A crossfade over a page that
   * stays still: fading both out and in at once lets whatever is behind
   * them show through halfway, and the page brightens or darkens there.
   * With nothing arriving, the departing child goes at once.
   *
   * Read each time the children change, so a player can set it with
   * the move it is about to make.
   */
  holdUntilEntered?: boolean;
  /**
   * Which is painted over the other while both are on screen.
   *
   * `under` (the default): the departing child is under the one
   * arriving, which slides or fades in over it: a screen pushed on, a
   * sheet presented.
   *
   * `over`: the departing child is over the one arriving, so what it
   * covered shows as it goes: a screen popped back off, a sheet
   * dismissed. Read each time the children change, so a player can set
   * it with the direction of the move it is about to make.
   */
  leaving?: 'under' | 'over';
  /** How the enter is timed, and the exit too unless `exitTiming` says otherwise. */
  timing?: MotionTiming;
  /**
   * How the exit is timed, when it is not as the enter is: a page that
   * fades in over 180 ms easing out and fades out over 130 ms easing in,
   * as a CSS transition written per state does.
   */
  exitTiming?: MotionTiming;
  /** The container's size. Both default to filling whatever it is given. */
  width?: UiLength | number;
  height?: UiLength | number;
  /**
   * The container's `zIndex` among its own siblings.
   *
   * A child's `zIndex` orders it only inside the `Presence`, which wraps
   * each child in a layer of its own, so a sheet's or a tray's
   * `zIndex` does nothing against what sits beside the `Presence`.
   * Set it here instead. Read as the `Presence` is built.
   */
  zIndex?: number;
  /**
   * A ceiling on how long a child may take to leave, in milliseconds.
   *
   * Insurance rather than policy. An exit that never settles — a
   * spring given absurd numbers, an element unmounted before it ever
   * had a frame — would otherwise keep a whole screen mounted for
   * good, and a leak that looks like a rendering bug is the worst
   * kind. Two seconds by default, far longer than any exit anyone
   * should be writing.
   */
  exitTimeout?: number;
}

export function Presence(inputs: Inputs<PresenceProps>, ctx: ComponentContext): UiChild {
  const kept = keptWhileLeaving(ctx, {
    children: inputs.children,
    // `getValue`, not `.value`: this is read again on every change of
    // the children, so it is never a snapshot of the first `exit`.
    hasExit: () => inputs.exit.getValue() !== undefined || inputs.holdUntilEntered.getValue() === true,
    mode: () => inputs.mode.getValue(),
    exitTimeout: () => inputs.exitTimeout.getValue(),
    // Departing children first, drawn in that order unless `leaving` is `over`.
    place: 'first'
  });

  // The children on show as the Presence is built, when `initial` is
  // `false`: they skip their enter. A child that leaves and is later
  // asked for again is a new entry, so it enters as any other.
  const skipEnter = inputs.initial.getValue() === false;
  let firstEntries: WeakSet<KeptEntry> | undefined;

  // `holdUntilEntered`: what has not finished entering yet, and what
  // left while the option was on and waits for those. A held child goes
  // once nothing is still entering; it is told so by the last arrival's
  // enter settling, or, with nothing arriving, by its own motion, which
  // has nowhere to go and settles at once.
  const seen = new WeakSet<KeptEntry>();
  const entering = new Set<KeptEntry>();
  const held = new WeakSet<KeptEntry>();
  const heldOn = new Set<KeptEntry>();
  const entered = (entry: KeptEntry): void => {
    if (!entering.delete(entry) || entering.size > 0) {
      return;
    }
    for (const waiting of [...heldOn]) {
      heldOn.delete(waiting);
      kept.settle(waiting);
    }
  };
  const track = (entries: readonly KeptEntry[]): void => {
    for (const entry of entries) {
      if (!seen.has(entry)) {
        seen.add(entry);
        if (!entry.leaving) {
          entering.add(entry);
        }
      }
      if (entry.leaving) {
        entering.delete(entry);
        if (!held.has(entry) && inputs.holdUntilEntered.getValue() === true) {
          held.add(entry);
          heldOn.add(entry);
        }
      } else if (held.has(entry)) {
        // Back before it went: on show again, and at rest, as it never moved.
        held.delete(entry);
        heldOn.delete(entry);
      }
    }
    for (const entry of [...entering]) {
      if (!entries.includes(entry)) {
        entering.delete(entry);
      }
    }
    for (const entry of [...heldOn]) {
      if (!entries.includes(entry)) {
        heldOn.delete(entry);
      }
    }
  };

  const layerFor = (entry: KeptEntry): UiChild =>
    Box(
      {
        key: entry.key,
        // A stack: every child fills the container and none of them
        // holds space from another. See the note on this component.
        position: 'absolute',
        left: 0,
        top: 0,
        width: percent(100),
        height: percent(100),
        // Every layer fills the container, whatever its child covers: a
        // press beside the child is for what is under the Presence.
        hitTestable: false,
        // Each layer is its own top layer. A `lift`ed element inside a
        // child escapes whatever clips it within that child, and stops
        // there: without this it would be painted over every layer,
        // and a screen on its way out would fly its morphing artwork
        // across the screen arriving behind it. See the `liftBoundary`
        // property.
        liftBoundary: true,
        modifiers: [
          motion({
            ...(entry.leaving ? (inputs.exitTiming.getValue() ?? inputs.timing.getValue()) : inputs.timing.getValue()),
            initial: skipEnter && firstEntries?.has(entry) === true ? undefined : inputs.enter.getValue(),
            state: entry.leaving && !held.has(entry) ? (inputs.exit.getValue() ?? null) : null,
            onSettled: !entry.leaving
              ? () => entered(entry)
              : held.has(entry)
                ? () => {
                    if (entering.size === 0) {
                      heldOn.delete(entry);
                      kept.settle(entry);
                    }
                  }
                : () => kept.settle(entry)
          })
        ]
      },
      entry.child
    );

  const layers = kept.entries.pipe(
    map(entries => {
      firstEntries ??= new WeakSet(entries);
      track(entries);
      const ordered =
        inputs.leaving.getValue() === 'over'
          ? [...entries.filter(entry => !entry.leaving), ...entries.filter(entry => entry.leaving)]
          : entries;
      return ordered.map(layerFor);
    })
  );

  return Box(
    {
      // Positioned, because its children are: without this they would
      // resolve against whichever positioned ancestor happened to be
      // above, which is usually the whole screen.
      position: 'relative',
      width: inputs.width.value ?? percent(100),
      height: inputs.height.value ?? percent(100),
      // The children's own zIndex stays inside their layers: the
      // layers' order is how `leaving` puts one child over the other.
      ...(inputs.zIndex.value === undefined ? {} : { zIndex: inputs.zIndex.value }),
      // It fills its parent and draws nothing: over a page, as a sheet's
      // or a toast's host is, it would take every press the page should
      // (and an editor's every pick). What it shows takes them.
      hitTestable: false
    },
    layers as Observable<readonly UiChild[]>
  );
}
