import {
  combineLatest,
  distinctUntilChanged,
  filter,
  first,
  map,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
  type Observable,
  type Subscription
} from 'rxjs';

import {
  autoFocus,
  Box,
  Column,
  defineModifier,
  durationIn,
  easingIn,
  fade,
  motion,
  type MotionState,
  type MotionTiming,
  percent,
  Row,
  Text,
  UiEnvironmentKeys,
  UiEventType,
  type UiChild,
  type UiColorValue,
  type UiInputEvent,
  type UiNode,
  type Reactive,
  type UiNodeRef
} from 'gesso-core';
import {
  AnimationService,
  createComponent,
  FocusService,
  InspectionService,
  input,
  internalState,
  ScrollService,
  themeTokenCell,
  type ComponentContext,
  type InternalState,
  type Inputs,
  type OverlayPlacement,
  type OverlayRect
} from 'gesso-framework';
import { Button } from './Button';
import { controlled } from './controlled';
import { keymap } from './internals';
import { useOverlay } from './overlay';
import { controlTokens } from './tokens';
import { orWord, wordsFor } from './messages';

/**
 * An element a tour can point at: give it `ref={target.ref}`, and name
 * the target in a step. A cell rather than a node, because a component
 * runs before the refs of what it draws are called.
 */
export interface TourTarget {
  readonly ref: UiNodeRef;
  /** The element, once it is drawn; null before and after. */
  readonly node: InternalState<UiNode | null>;
}

/** A target to point a tour's step at. */
export function tourTarget(): TourTarget {
  const node = internalState<UiNode | null>(null);
  return { node, ref: drawn => (node.value = drawn) };
}

/** The elements that answer to each anchor name, in the order they took it. */
const anchors = new Map<string, Set<UiNode>>();
/** The names whose elements changed: one taken, given up, or laid out for the first time. */
const anchorsMoved = new Subject<string>();

/**
 * Names an element for a tour to point at, from anywhere: a step whose
 * `target` is the name shows it, with no ref passed down from the
 * screen to the component that draws it.
 *
 * ```tsx
 * <row modifiers={[tourAnchor('quality-filters')]}>…</row>
 * <Tour steps={[{ target: 'quality-filters', title: 'Quality filters' }]} />
 * ```
 *
 * A name names a thing, as an app's walkthrough anchors do, and
 * several elements may hold it: a screen drawn twice, as a design
 * tool's board draws one screen at several steps, holds each name once
 * per copy. A tour takes the holder nearest to it in the tree, the one
 * in its own copy of the screen; between two holders as near, the one
 * that took the name first.
 */
export const tourAnchor = defineModifier<string>({
  name: 'tourAnchor',
  attach(host, name) {
    const node = host.node;
    let holders = anchors.get(name);
    if (holders === undefined) {
      holders = new Set();
      anchors.set(name, holders);
    }
    holders.add(node);
    anchorsMoved.next(name);
    // Said again once it is laid out: an element takes its modifiers before it is placed in its parent, when no tour
    // can tell whether it is the nearest holder. Then the listener goes: kept, every frame that laid anything out
    // worked out where each anchor was drawn, through all its ancestors, to tell nobody. A design tool's board of
    // mounted screens held about 900 of them, 3 ms of every frame of a toast fading in over it.
    let placed = false;
    const stop = host.onLayout(() => {
      if (placed) return;
      placed = true;
      stop();
      anchorsMoved.next(name);
    });
    host.own(() => {
      stop();
      const all = anchors.get(name);
      all?.delete(node);
      if (all?.size === 0) anchors.delete(name);
      anchorsMoved.next(name);
    });
  }
});

/** The element holding an anchor name nearest to `from` in the tree; null when none holds it beside `from`. */
function nearestAnchor(name: string, from: UiNode): UiNode | null {
  const holders = anchors.get(name);
  if (holders === undefined) return null;
  const depth = new Map<UiNode, number>();
  let up = 0;
  for (let at: UiNode | null = from; at !== null; at = at.parent) depth.set(at, up++);
  let best: UiNode | null = null;
  let bestDepth = Infinity;
  for (const node of holders) {
    for (let at: UiNode | null = node; at !== null; at = at.parent) {
      const shared = depth.get(at);
      if (shared === undefined) continue;
      if (shared < bestDepth) {
        best = node;
        bestDepth = shared;
      }
      break;
    }
  }
  return best;
}

/**
 * How the tour moves, as named in the motion vocabulary: the hole and
 * card glide to the next step, the dim fades in when it opens, and the
 * card fades in at each step.
 */
const TOUR_MOTION = {
  glide: { duration: 'normal', easing: 'standard' },
  dim: { duration: 'slow', easing: 'decelerate' },
  card: { duration: 'fast', easing: 'decelerate' }
} as const satisfies TourMotionReport;

/** How a tour moves, from `TourReport.motion`: what a design tool hands off with its steps. */
export interface TourMotionReport {
  /** The hole, and the card with it, moving from one step's target to the next's; the hole's corners too. */
  readonly glide: MotionTiming;
  /** The dim fading in as the tour opens. */
  readonly dim: MotionTiming;
  /** The card fading in at each step. */
  readonly card: MotionTiming;
}

/** How a tour moves, for `TourProps.motion`: each part left out is Gesso's own. */
export interface TourMotion {
  readonly glide?: MotionTiming;
  readonly dim?: MotionTiming;
  readonly card?: MotionTiming;
  /** Where the card comes in from at each step. Default a fade. */
  readonly cardFrom?: MotionState;
}

/** A tour as a design tool reads it, from `toursUnder`: its steps as plain data, and the step shown. */
export interface TourReport {
  /** The step shown, from 0; null while the tour is closed. */
  readonly step: number | null;
  readonly steps: readonly TourStepReport[];
  /** The element step `at` points at now, as the tour finds it; null for none drawn, or a step with no target. */
  target(at: number): UiNode | null;
  /** Where the `Tour` is drawn in its screen: what a design tool reads the line that wrote it from. */
  readonly node: UiNode;
  /** The card as it is shown now, in the overlay layer; null while no step shows. */
  card(): UiNode | null;
  /** How it moves between steps, and in as it opens. */
  readonly motion: TourMotionReport;
}

/** A side of its target a tour's card opens on; `start` and `end` follow the reading direction. */
export type TourSide = 'bottom' | 'top' | 'start' | 'end';

/** The sides a step's card is tried on, in order: its `side`, or the list it gives. */
function sidesOf(step: TourStep): readonly TourSide[] {
  const given = step.side ?? 'bottom';
  return typeof given === 'string' ? [given] : given.length === 0 ? ['bottom'] : given;
}

/** One step of a `TourReport`. */
export interface TourStepReport {
  readonly title: string;
  readonly body?: string;
  /** The anchor name it points at; null for a `tourTarget()`, and absent for a step with no target. */
  readonly anchor?: string | null;
  /** The first side its card is tried on (see `TourStep.side`). */
  readonly side: TourSide;
  /** The room around its target, its own or the tour's. */
  readonly padding: number;
  readonly blocks: TourBlocks;
  readonly advance: TourAdvance;
  /** The hole's corner radius, its own or the tour's; absent for the theme's. */
  readonly radius?: number;
  /**
   * True when the step has an `onEnter`: what it points at may be drawn
   * only once that has run (a sheet it opens, a pill it selects), so
   * its target is read at the step, not before it.
   */
  readonly enters?: true;
}

/** Every tour mounted, by its placeholder, with how to read it. */
const tours = new Map<UiNode, () => TourReport>();
const toursMoved = new Subject<void>();

/** Says when a tour is mounted or unmounted, for a design tool that reads them with `toursUnder`. */
export const toursChanged: Observable<void> = toursMoved;

/**
 * The tours drawn under `root`, in no set order: for a design tool that
 * draws each step of a screen's walkthrough, lists the steps, or hands
 * them off to code. Plain data but for `target`.
 */
export function toursUnder(root: UiNode): readonly TourReport[] {
  const found: TourReport[] = [];
  for (const [node, read] of tours) {
    if (within(node, root)) found.push(read());
  }
  return found;
}

/** One stop on a tour: what it points at, and what it says there. */
export interface TourStep {
  /**
   * The element it shows: a `tourTarget()`, or the name a `tourAnchor`
   * gave it. Without one, the card sits in the middle of the screen,
   * over a plain dim. A named element not drawn yet is waited for, as a
   * target is.
   */
  readonly target?: TourTarget | string;
  /**
   * How long to wait for a target that is not drawn yet, in ms, in place of the tour's `anchorTimeout`: the card
   * waits in the middle of the screen, saying so (`TourCard.waiting`), and the step is skipped if the target is not
   * drawn by then, on in the way the tour was going.
   */
  readonly anchorTimeout?: number;
  readonly title: string;
  readonly body?: string;
  /**
   * The side of the target the card opens on. Default `bottom`; `start` and `end` follow the reading direction.
   * A list is tried in order, and the card opens on the first side it fits on whole: `['bottom', 'top', 'end',
   * 'start']` is below, then above, then after, then before, as a walkthrough library places its card. On none,
   * the first, flipped to the opposite side when that has more room, as a single side is.
   */
  readonly side?: TourSide | readonly TourSide[];
  /** Room around this step's target, in place of the tour's `padding`: 0 for a bar at a window's edge, whose room would light what is beside it. */
  readonly padding?: number;
  /** The corner radius of this step's hole, in place of the tour's `radius`: 999 for a round chip. */
  readonly radius?: number;
  /** What this step's dim takes presses from, in place of the tour's `blocks`. */
  readonly blocks?: TourBlocks;
  /**
   * How the person moves on from this step. `next`, the default: the
   * card's Next. `action`: doing what the step asks, a press on its
   * target, with no Next on the card; on the last step it ends the tour.
   * `both`: either.
   */
  readonly advance?: TourAdvance;
  /**
   * Called as the step opens, before its target is looked for: open the
   * sheet, the menu or the tray the target is in. The target is waited
   * for, so it may appear a frame or two later.
   */
  readonly onEnter?: (step: TourStepControls) => void;
  /** Called as the step closes, for another step or because the tour ended: close what `onEnter` opened. */
  readonly onLeave?: (step: TourStepControls) => void;
}

/** What a tour's `card` draws from: the step's words, where the tour is, and the ways on. */
export interface TourCard {
  readonly title: string;
  readonly body?: string;
  /** Whether the step's target is still being waited for (`anchorTimeout`): a card of the design's own shows its loader. */
  readonly waiting: boolean;
  /** The step, from 0, and the number of steps. */
  readonly at: number;
  readonly count: number;
  /** The count as the tour words it: its `counter`, else "2 of 6". */
  readonly counter: Reactive<string>;
  readonly first: boolean;
  readonly last: boolean;
  /** Whether the card offers Next (Done on the last step): false on a step done by doing it. */
  readonly canNext: boolean;
  /** Next, or the tour's `doneLabel` on the last step. */
  readonly nextLabel: Reactive<string>;
  next(): void;
  back(): void;
  end(): void;
}

/** How a person moves on from a step; see `TourStep.advance`. */
export type TourAdvance = 'next' | 'action' | 'both';

/** What a step's hooks are given: where the tour is, and how to move it, for a step that completes itself. */
export interface TourStepControls {
  /** The step, from 0. */
  readonly at: number;
  readonly count: number;
  /** Moves on, as Next does; ends the tour on the last step. */
  next(): void;
  back(): void;
  end(): void;
}

/**
 * What the dim takes presses from. `outside`, the default: everything
 * but the target, which can still be pressed in the hole. `all`: the
 * target too, for a step that only explains it. `none`: nothing, the
 * dim is only a picture and the whole page can be used.
 */
export type TourBlocks = 'outside' | 'all' | 'none';

export interface TourProps {
  readonly steps?: readonly TourStep[];
  /**
   * The step shown, from 0, for an application that owns it; `null`
   * when the tour is not shown.
   */
  step?: number | null;
  /** The step it starts at, for a tour that owns its own. Default 0: shown from the start. */
  defaultStep?: number | null;
  /** Called with the step it asks to move to, and `null` when it is finished or closed. */
  onStepChange?: (step: number | null) => void;
  /** Room between the target and the edge of the lit hole around it, in pixels. Default 8. */
  padding?: number;
  /**
   * How long a step waits for a target that is not drawn yet, in ms, before it is skipped; see
   * `TourStep.anchorTimeout`. Default: it waits as long as it takes, with nothing shown until the target is drawn.
   */
  anchorTimeout?: number;
  /**
   * Holds the tour where it is, drawn nothing, while true: for an app's own modal or sheet that opens over the
   * screen mid-tour, which a walkthrough library lets draw above it and waits for. The step stays, its hooks do not
   * run again, and a wait for its target (`anchorTimeout`) starts over once it shows again. Default false.
   */
  paused?: boolean;
  /** The corner radius of the hole. Default the theme's sheet radius. */
  radius?: number;
  /** What the dim takes presses from; see `TourBlocks`. Default `outside`. */
  blocks?: TourBlocks;
  /** The colour of the dim. Default the theme's `scrim`. */
  dim?: UiColorValue;
  /** How a person moves on from each step; see `TourStep.advance`. Default `next`. */
  advance?: TourAdvance;
  /**
   * A small arrow on the card's edge that faces the target, at the
   * target's middle: `true` in the card's own colours, or the colour of a
   * card drawn by `card`. Default none.
   */
  arrow?: boolean | UiColorValue;
  /**
   * The card's width. Default 280; it never grows past what the tour is
   * drawn in. Or `{ min, max }`: as wide as its words need between the
   * two, as a design's walkthrough card is (`min-width` and
   * `max-width`), and still never wider than the screen.
   */
  cardWidth?: TourCardWidth;
  /**
   * Room kept between the card and the screen's edges, in pixels: the
   * card is never wider than the screen less this on both sides, and is
   * moved in that far from an edge it would touch. Default 0.
   */
  cardInset?: number;
  /**
   * How the tour moves, as a design's walkthrough does: the glide from
   * step to step, the dim fading in, the card coming in, and where the
   * card comes in from (`cardFrom`, a fade by default;
   * `{ opacity: 0, y: 4 }` rises 4 as it
   * fades). Each part left out is Gesso's: glide `normal`/`standard`,
   * dim `slow`/`decelerate`, card `fast`/`decelerate`. Read when the
   * tour mounts; `toursUnder` reports what it moves by.
   */
  motion?: TourMotion;
  /**
   * The count on the card, from the step (from 1) and the number of
   * steps. Default the words for "2 of 6"; `(step, count) => `${step} / ${count}``
   * for "2 / 6".
   */
  counter?: (step: number, count: number) => string;
  /**
   * Draws the inside of the card, for a design whose card is not
   * Gesso's: its own type, buttons and colours. Given the step's words
   * and the ways to move on; the tour keeps the card's place, its glide,
   * its arrow, its keyboard and its name for a screen reader.
   */
  card?: (card: TourCard) => UiChild;
  /** The last step's button. Default "Done". */
  doneLabel?: string;
  /**
   * Whether the card keeps the keyboard. Default true: a walk through a
   * screen, read a step at a time, where the target can be pressed but
   * focus stays in the card.
   *
   * False is for a tutorial that has the person do each step: the card
   * takes the keyboard as a step opens, but the target can take it from
   * there, so a field in the hole can be typed in and a control that
   * opens something by taking focus opens it. Presses outside the hole
   * are still taken by the dim. Escape and the arrow keys work while the
   * card has the keyboard.
   *
   * A step whose target holds the place the person last worked in, the
   * field they typed in on the step before, gives the keyboard back to
   * that place instead of the card, so they carry on typing after Next
   * without a click.
   */
  modal?: boolean;
}

/** Far enough past any screen that the dim and the blockers reach every edge of it. */
const BEYOND = 10000;
/** The side of the square turned on its corner that makes the card's arrow: 12 across, 8.5 of it showing. */
const ARROW = 12;

type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/** The edge of the card the arrow is on, and how far along that edge its middle is. */
interface ArrowPlace {
  readonly edge: 'top' | 'bottom' | 'left' | 'right';
  readonly along: number;
}

/**
 * Where the arrow goes: on the edge of the card that faces the hole,
 * wherever the card was placed (an overlay that would run off the
 * screen flips to the other side), at the hole's middle, kept clear of
 * the card's corners. Null for a card over the hole.
 */
function arrowPlace(card: Rect, hole: Rect): ArrowPlace | null {
  const inset = 12 + ARROW / 2;
  const clamp = (value: number, size: number) => Math.min(Math.max(value, inset), Math.max(inset, size - inset));
  const middleX = clamp(hole.x + hole.width / 2 - card.x, card.width);
  const middleY = clamp(hole.y + hole.height / 2 - card.y, card.height);
  if (card.y >= hole.y + hole.height - 0.5) return { edge: 'top', along: middleX };
  if (card.y + card.height <= hole.y + 0.5) return { edge: 'bottom', along: middleX };
  if (card.x >= hole.x + hole.width - 0.5) return { edge: 'left', along: middleY };
  if (card.x + card.width <= hole.x + 0.5) return { edge: 'right', along: middleY };
  return null;
}

/**
 * Tells the tour each time its card or its hole is laid out, so its arrow
 * follows both: a hole moves under a card held in place at the screen's edge.
 */
const laidOut = defineModifier<() => void>({
  name: 'tourLaidOut',
  attach(host, placed) {
    host.onLayout(() => placed());
  }
});

/**
 * A guided walk through a screen, one element at a time: everything
 * but the element dims, and a card beside it says what it is, with
 * Back, Next and a count. Escape closes it, as do its ✕ (End tour) and
 * Done on the last step; the arrow keys step through it.
 *
 * The dim is a hole cut around the target, its corners rounded, that
 * follows the target through scrolling and layout as any anchored
 * overlay does. Presses on the dim are taken and do nothing, so the
 * page under it stays as the tour left it; the target itself, in the
 * hole, can still be pressed. A step with no target dims everything
 * and centres its card.
 *
 * Drawn inside an `OverlayScope`, as a design tool's player draws a
 * screen, the dim covers that screen and nothing else. On a settled
 * clock, a design tool's board, it is drawn at rest.
 */
/** A tour card's width: fixed, or as wide as its words need between a least and a most. */
export type TourCardWidth = number | { readonly min: number; readonly max: number };

export function Tour(inputs: Inputs<TourProps>, ctx: ComponentContext): UiChild {
  const padding = input(inputs.padding, 8);
  const paused = input(inputs.paused, false);
  const blocks = input<TourBlocks>(inputs.blocks, 'outside');
  const dimColor = input<UiColorValue>(inputs.dim, 'scrim');
  // How it moves, read when it mounts: each part the design leaves out is Gesso's.
  const designed = inputs.motion.getValue();
  const tourMoves = {
    glide: designed?.glide ?? TOUR_MOTION.glide,
    dim: designed?.dim ?? TOUR_MOTION.dim,
    card: designed?.card ?? TOUR_MOTION.card,
    cardFrom: designed?.cardFrom ?? fade
  };
  const moves = () => tourMoves;
  // The glide as the AnimationService takes it: a tween, by its time and curve, in the words of the motion where the
  // tour is drawn. The service knows only its root's, and a design's own names (`walkthroughMove`, `easeInOut`)
  // provided below it fell back to the defaults: a 300 ms ease-in-out glide was nearly there by 100 ms.
  const motionHere = ctx.environment(UiEnvironmentKeys.motion);
  const glideTiming = () => ({
    duration: durationIn(motionHere, tourMoves.glide.duration),
    easing: easingIn(motionHere, tourMoves.glide.easing)
  });
  const say = wordsFor(ctx);
  const doneLabel = orWord(inputs.doneLabel, say('gesso.tour.done'));
  const modal = input(inputs.modal, true);
  const focus = ctx.inject(FocusService);
  const inspection = ctx.inject(InspectionService);
  const animations = ctx.inject(AnimationService);
  const scroll = ctx.inject(ScrollService);
  /** The step and target last scrolled into view, so a step is scrolled to once and not on every show. */
  let scrolledTo: { readonly at: number; readonly node: UiNode } | null = null;
  /**
   * A target still to scroll into view, with its room: done once the card is laid out, as the target then is. A step
   * shown before its target is laid out (the first, as the tour opens) has nowhere to scroll it to yet.
   */
  let toReveal: { readonly node: UiNode; readonly gap: number } | null = null;
  // Where it is drawn: a design tool's board settles the glide, its player may slow it.
  const clock = ctx.environment(UiEnvironmentKeys.clock);
  const viewport = ctx.environment(UiEnvironmentKeys.viewportSize);
  const cardInset = input(inputs.cardInset, 0);
  /**
   * The card's width as box properties, following the width it is given, the screen and the inset. A range sizes it
   * to its words: no width, at least `min`, and at most `max` or the screen less the inset, whichever is less. A fixed
   * width is held to the screen the same way. Before the screen has a size, a fixed width is held to what the tour is
   * drawn in (`percent(100)`), and a range to its `max`.
   */
  const sized = combineLatest([inputs.cardWidth, viewport.changes, cardInset]).pipe(
    map(([cardWidth, size, inset]) => {
      const given = cardWidth ?? 280;
      const room = size.width > 0 ? Math.max(0, size.width - 2 * Math.max(0, inset)) : null;
      return typeof given === 'number'
        ? { width: given, minWidth: undefined, maxWidth: room ?? percent(100) }
        : { width: undefined, minWidth: given.min, maxWidth: room === null ? given.max : Math.min(given.max, room) };
    }),
    shareReplay({ bufferSize: 1, refCount: true })
  );
  const cardSize = () => ({
    width: sized.pipe(map(size => size.width)),
    minWidth: sized.pipe(map(size => size.minWidth)),
    maxWidth: sized.pipe(map(size => size.maxWidth))
  });
  /** The card in the room `cardInset` keeps around it, which the overlay holds on the screen as it does the card. */
  const inset = (child: UiChild): UiChild => Box({ padding: cardInset }, child);
  const hole = useOverlay(ctx, 'tour-dim');
  const card = useOverlay(ctx, 'tour-card');
  const tokens = themeTokenCell(controlTokens);
  /** The theme's sheet radius, the hole's when neither the tour nor the step gives one. */
  let sheetRadius = 0;
  ctx.effect(
    tokens.select(t => t.radius.sheet),
    radius => (sheetRadius = radius)
  );
  /** What the step shown blocks, and its hole's radius, which glides with the hole. */
  const blocksNow = internalState<TourBlocks>('outside');
  const radiusNow = internalState(0);
  const step = controlled<number | null>({
    component: 'Tour',
    name: 'step',
    source: inputs.step,
    initial: inputs.defaultStep,
    fallback: 0,
    onChange: inputs.onStepChange
  });

  let placeholder: UiNode | null = null;
  /** The card's node while focus is kept in it. */
  let trapped: UiNode | null = null;
  /** The box whose shadow is the dim, the size of the hole. */
  let holeNode: UiNode | null = null;
  /** The element the step shown points at, once it is drawn. */
  let shownNode: UiNode | null = null;
  /** The card's node, while it is drawn. The overlay keeps the same node from step to step. */
  let cardNode: UiNode | null = null;
  /** The step a tour that is not modal last gave the keyboard for, so it is given once a step. */
  let given: object | null = null;
  /** Where the keyboard last was outside the card, for a tour that is not modal: where the person works. */
  let working: UiNode | null = null;
  ctx.effect(focus.focused, node => {
    if (node !== null && !modal.value && (cardNode === null || !within(node, cardNode))) working = node;
  });
  const release = (): void => {
    if (trapped !== null) {
      const scope = trapped;
      trapped = null;
      focus.releaseTrap(scope);
    }
  };

  const steps = (): readonly TourStep[] => inputs.steps.value ?? [];
  const advance = input<TourAdvance>(inputs.advance, 'next');
  const advanceOf = (each: TourStep): TourAdvance => each.advance ?? advance.value;
  const go = (to: number | null): void => step.change(to === null || to < 0 || to >= steps().length ? null : to);

  /** A step target's element: a target's cell, or the nearest holder of a name, followed as holders come and go. */
  const nodeOf = (target: TourTarget | string): Observable<UiNode | null> =>
    typeof target !== 'string'
      ? target.node
      : anchorsMoved.pipe(
          filter(name => name === target),
          startWith(target),
          map(() => (placeholder === null ? null : nearestAnchor(target, placeholder))),
          distinctUntilChanged()
        );

  /** The step shown, with its target's node: null for none shown, undefined for a step that has no target. */
  const shown: Observable<{ at: number; node: UiNode | null | undefined } | null> = combineLatest([
    inputs.steps,
    step.value,
    paused.pipe(distinctUntilChanged())
  ]).pipe(
    switchMap(([all, at, held]) => {
      const current = at === null ? undefined : all?.[at];
      if (at === null || current === undefined || held) {
        return of(null);
      }
      if (current.target === undefined) {
        return of({ at, node: undefined });
      }
      return nodeOf(current.target).pipe(map(node => ({ at, node })));
    })
  );

  const cardFor = (at: number, waiting = false): UiChild => {
    const all = steps();
    const current = all[at]!;
    const last = at === all.length - 1;
    /** This step, as the card shows it: the card's node is the same from step to step. */
    const opened = {};
    const mine = (node: UiNode | null): void => {
      if (node === null) {
        cardNode = null;
        return;
      }
      cardNode = node;
      if (trapped === node || given === opened) {
        return;
      }
      if (modal.value) {
        release();
        trapped = node;
        focus.trap(node);
      } else {
        // The keyboard to the card as the step opens, free to go to the target from there; or back to where the
        // person was working, if that is in the step's target. On the next turn: a ref fires before the overlay
        // holding the card is in the tree, where focus would be refused.
        given = opened;
        const target = shownNode;
        setTimeout(() => {
          if (given !== opened || cardNode !== node) return;
          const place = working;
          if (place !== null && target !== null && within(place, target)) {
            focus.focus(place, { preventScroll: true });
            if (focus.focused.value === place) return;
          }
          focus.focus(node, { preventScroll: true, yields: true });
        }, 0);
      }
    };
    const canNext = advanceOf(current) !== 'action';
    const content: TourCard = {
      title: current.title,
      ...(current.body === undefined ? {} : { body: current.body }),
      waiting,
      at,
      count: all.length,
      counter: inputs.counter.value?.(at + 1, all.length) ?? say('gesso.stepOf', { step: at + 1, count: all.length }),
      first: at === 0,
      last,
      canNext,
      nextLabel: last ? doneLabel : say('gesso.tour.next'),
      next: () => go(last ? null : at + 1),
      back: () => go(Math.max(0, at - 1)),
      end: () => go(null)
    };
    return Box(
      {
        ref: mine,
        ...cardSize(),
        role: 'dialog',
        // Modal while the dim takes presses, as a dialog is, but for the element lit in the hole when it can be
        // pressed: an outline of what a person can reach lists the card and that element, and not the page under the
        // dim.
        states: blocksNow.pipe(map(now => (now === 'none' ? [] : ['modal' as const]))),
        controls: blocksNow.pipe(map(now => (now === 'outside' ? shownNode : null))),
        label: current.title,
        description: current.body ?? '',
        // The card's home for the keyboard, as a dialog's is, without a
        // stop of its own in the Tab cycle.
        focusable: true,
        tabStop: false,
        onKeyDown: keymap({
          Escape: () => go(null),
          ArrowRight: () => {
            if (canNext) content.next();
          },
          ArrowLeft: content.back
        }),
        modifiers: [laidOut(placed)]
      },
      // Each step's card comes in on its own, as a design's walkthrough does: the dialog stays, so the keyboard and
      // its place stay with it, and what is drawn in it is made again for the step and moves in.
      Box(
        {
          key: `step-${at}${waiting ? '-waiting' : ''}`,
          position: 'relative',
          width: percent(100),
          modifiers: [motion({ initial: moves().cardFrom, ...moves().card })]
        },
        // Under the card, so the card covers the half of it inside the card and its two edges there.
        arrowNow.pipe(map(place => (place === null || !arrows() ? [] : [arrowFor(place)]))),
        inputs.card.value?.(content) ?? defaultCard(content)
      )
    );
  };

  /** The card as Gesso draws it, when the tour is not given its own. */
  const defaultCard = (content: TourCard): UiChild =>
    Column(
      {
        width: percent(100),
        gap: 8,
        padding: 16,
        backgroundColor: 'surface',
        borderColor: 'border',
        borderWidth: 1,
        borderRadius: tokens.select(t => t.radius.sheet),
        boxShadows: 'large'
      },
      Row(
        { y: 'start', gap: 8 },
        Text({ text: content.title, textStyle: 'title', color: 'text', flex: 1, minWidth: 0 }),
        // The pointer's way out at any step, beside Escape for the keyboard.
        createComponent(Button, {
          label: say('gesso.tour.end'),
          variant: 'plain',
          size: 'small',
          onClick: content.end,
          children: Text({ text: '✕', color: 'textMuted', fontSize: 14 })
        })
      ),
      ...(content.waiting
        ? [Text({ text: say('gesso.tour.waiting'), textStyle: 'body', color: 'textMuted' })]
        : content.body === undefined
          ? []
          : [Text({ text: content.body, textStyle: 'body', color: 'textMuted' })]),
      Row(
        { y: 'center', gap: 8, paddingTop: 4 },
        Text({ text: content.counter, textStyle: 'bodySmall', color: 'textMuted', flex: 1 }),
        ...(content.first
          ? []
          : [
              createComponent(Button, {
                label: say('gesso.tour.back'),
                size: 'small',
                variant: 'plain',
                onClick: content.back
              })
            ]),
        // A step done by doing what it asks has no Next: the target is the way on.
        ...(content.canNext
          ? [
              createComponent(Button, {
                label: content.nextLabel,
                size: 'small',
                variant: 'filled',
                onClick: content.next,
                // The way on has the keyboard on each step, not the ✕ before it: Enter goes on, and never ends the tour
                // on its first card. A tour that is not modal leaves the keyboard where the person works.
                rootModifiers: modal.value ? [autoFocus({ preventScroll: true })] : []
              })
            ]
          : [])
      )
    );

  /** Which edge of the card the arrow is on, and how far along it, once the card is placed beside the hole. */
  const arrowNow = internalState<ArrowPlace | null>(null);
  const arrows = (): boolean => inputs.arrow.value !== undefined && inputs.arrow.value !== false;
  /** Called as the card or the hole is laid out: the arrow goes on the edge that faces the hole, at the hole's middle. */
  const placed = (): void => {
    if (toReveal !== null) {
      const { node, gap } = toReveal;
      toReveal = null;
      scroll.scrollIntoView(node, gap);
    }
    const next =
      cardNode === null || holeNode === null || !arrows() || holeIs === null || !('over' in holeIs)
        ? null
        : arrowPlace(inspection.box(cardNode), inspection.box(holeNode));
    const was = arrowNow.getValue();
    if (
      next === was ||
      (next !== null && was !== null && next.edge === was.edge && Math.abs(next.along - was.along) < 0.5)
    )
      return;
    arrowNow.value = next;
  };
  const arrowFor = (place: ArrowPlace): UiChild => {
    const color = inputs.arrow.value;
    const custom = typeof color === 'string';
    const half = ARROW / 2;
    const along = place.along - half;
    const edges =
      place.edge === 'top'
        ? { top: -half, left: along }
        : place.edge === 'bottom'
          ? { bottom: -half, left: along }
          : place.edge === 'left'
            ? { left: -half, top: along }
            : { right: -half, top: along };
    return Box({
      position: 'absolute',
      ...edges,
      width: ARROW,
      height: ARROW,
      backgroundColor: custom ? (color as UiColorValue) : 'surface',
      ...(custom ? {} : { borderColor: 'border', borderWidth: 1 }),
      transform: { x: half, y: half, rotation: Math.PI / 4 },
      hitTestable: false
    });
  };

  /**
   * The dim with its hole, laid over the target: a rounded box whose
   * shadow is the dim, and around it four boxes reaching past the
   * screen that take the presses the dim would let through.
   */
  const dim = (): UiChild => {
    const outside = blocksNow.pipe(map(now => now !== 'none'));
    const blocker = (edges: Record<string, number>, takes: Observable<boolean>) =>
      Box({ position: 'absolute', ...edges, hitTestable: takes, onPointerDown: () => {}, onWheel: () => {} });
    return Box(
      { position: 'relative', width: percent(100), height: percent(100), hitTestable: false },
      Box({
        ref: node => (holeNode = node),
        width: percent(100),
        height: percent(100),
        borderRadius: radiusNow,
        boxShadows: dimColor.pipe(
          map(color => [{ offsetX: 0, offsetY: 0, blurRadius: 0, spreadRadius: BEYOND, color }])
        ),
        hitTestable: false,
        modifiers: [motion({ initial: fade, ...moves().dim }), laidOut(placed)]
      }),
      blocker({ left: -BEYOND, top: -BEYOND, width: 2 * BEYOND, height: BEYOND }, outside),
      blocker({ left: -BEYOND, bottom: -BEYOND, width: 2 * BEYOND, height: BEYOND }, outside),
      blocker({ left: -BEYOND, top: 0, bottom: 0, width: BEYOND }, outside),
      blocker({ right: -BEYOND, top: 0, bottom: 0, width: BEYOND }, outside),
      // Over the hole itself, for a step that only explains its target.
      blocker({ left: 0, top: 0, right: 0, bottom: 0 }, blocksNow.pipe(map(now => now === 'all')))
    );
  };

  /**
   * The dim while the tour is open: made once when it opens and moved
   * from step to step, never made again, so it does not fade out and in
   * between steps.
   */
  let shownDim: UiChild | null = null;
  /**
   * Where the hole is: over a target, or shrunk to a point (null for the
   * middle of what the tour is drawn in, where it opens on a step with no
   * target); and the
   * glide moving it, if one is. Measured only when a step changes, by
   * which time the tree has been laid out.
   */
  let holeIs: { readonly over: UiNode } | { readonly point: OverlayRect | null } | null = null;
  let glide: {
    readonly from: OverlayRect;
    readonly to: () => OverlayRect;
    readonly progress: InternalState<number>;
  } | null = null;
  /** The room around the hole for the step shown: its own, or the tour's. */
  let gapNow = padding.value;
  const grownBox = (node: UiNode, gap = gapNow): OverlayRect => {
    const box = inspection.box(node);
    return { x: box.x - gap, y: box.y - gap, width: box.width + 2 * gap, height: box.height + 2 * gap };
  };
  const pointAt = (rect: OverlayRect): OverlayRect => ({
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
    width: 0,
    height: 0
  });
  /** The hole as it is drawn now, in the tree's coordinates and grown by the padding. */
  const holeNow = (): OverlayRect | null => {
    if (glide !== null) {
      return between(glide.from, glide.to(), glide.progress.getValue());
    }
    if (holeIs === null) {
      return null;
    }
    // A tour that opened on a step with no target is in the middle of what it is drawn in.
    return 'over' in holeIs
      ? grownBox(holeIs.over)
      : (holeIs.point ?? pointAt(inspection.box(placeholder!.parent ?? placeholder!)));
  };

  /** A hole in the tree's coordinates as the part of the placeholder it covers, less the room the overlay adds. */
  const partOfPlaceholder = (hole: OverlayRect, gap: number): OverlayRect => {
    const base = inspection.box(placeholder!);
    return {
      x: hole.x + gap - base.x,
      y: hole.y + gap - base.y,
      width: hole.width - 2 * gap,
      height: hole.height - 2 * gap
    };
  };

  /**
   * The hole's place while it glides from `from` to `to`, as the part of
   * the tour's placeholder it covers. Anchored to the placeholder, which
   * stays put, and not to the next target: a target that moves as its
   * step opens (a row that reflows once a filter is applied) carried the
   * start of the glide with it, as far as it moved. `to` is read again
   * each frame, so the glide ends where the target is by then, through a
   * scroll too. `arrived` is called once it is there, unless another glide
   * has started since. Null when there is no glide to draw: on a settled
   * clock it is there at once.
   */
  const gliding = (from: OverlayRect, to: () => OverlayRect, arrived?: () => void): Observable<OverlayRect> | null => {
    const gap = gapNow;
    const progress = internalState(0);
    const mine = { from, to, progress };
    glide = mine;
    animations.animate(progress as unknown as { value: number }, 1, { ...glideTiming(), clock });
    if (progress.getValue() >= 1) {
      glide = null;
      return null;
    }
    progress.pipe(first(t => t >= 1)).subscribe(() => {
      if (glide !== mine) return;
      glide = null;
      arrived?.();
    });
    return progress.pipe(map(t => partOfPlaceholder(between(from, to(), t), gap)));
  };

  /** The step whose target is being waited for, and how to stop the wait; see `TourStep.anchorTimeout`. */
  let waitingFor: { readonly at: number; readonly cancel: () => void } | null = null;
  /** The step shown before this one, so a step skipped for want of its target is skipped the way the tour went. */
  let lastAt: number | null = null;
  let cameBack = false;
  const stopWaiting = (): void => {
    waitingFor?.cancel();
    waitingFor = null;
  };
  ctx.onUnmount(stopWaiting);

  const show = (next: { at: number; node: UiNode | null | undefined } | null): void => {
    if (next?.at !== lastAt) {
      cameBack = next !== null && lastAt !== null && next.at < lastAt;
      lastAt = next?.at ?? null;
    }
    if (next === null || next.node !== null || waitingFor?.at !== next.at) {
      stopWaiting();
    }
    shownNode = next?.node ?? null;
    const timeout =
      next === null || next.node !== null ? undefined : (steps()[next.at]?.anchorTimeout ?? inputs.anchorTimeout.value);
    if (next !== null && next.node === null && timeout !== undefined) {
      // Its target not drawn yet, and a time to wait for it: the card in the middle, saying it waits, over the dim.
      if (waitingFor === null) {
        const at = next.at;
        waitingFor = {
          at,
          cancel: animations.after(
            timeout,
            () => {
              if (waitingFor?.at !== at) return;
              waitingFor = null;
              const way = cameBack ? at - 1 : at + 1;
              go(way < 0 ? at + 1 : way >= steps().length ? null : way);
            },
            { clock }
          )
        };
      }
      const was = shownDim === null ? null : holeNow();
      shownDim ??= dim();
      const gap = steps()[next.at]!.padding ?? padding.value;
      gapNow = gap;
      holeIs = { point: was === null ? null : pointAt(was) };
      hole.show(shownDim, {
        anchor: placeholder,
        anchorRect: { x: gap, y: gap, width: -2 * gap, height: -2 * gap },
        placement: 'over',
        offset: gap,
        environment: placeholder
      });
      card.show(inset(cardFor(next.at, true)), { center: 'both', environment: placeholder });
      return;
    }
    if (next === null || next.node === null) {
      // Closed, or its target not drawn yet: nothing over the page until it is.
      card.hide();
      hole.hide();
      shownDim = null;
      holeIs = null;
      glide = null;
      release();
      return;
    }
    const was = shownDim === null ? null : holeNow();
    shownDim ??= dim();
    const current = steps()[next.at]!;
    gapNow = current.padding ?? padding.value;
    const gap = gapNow;
    blocksNow.value = current.blocks ?? blocks.value;
    const radius = current.radius ?? inputs.radius.value ?? sheetRadius;
    if (was === null) {
      animations.stop(radiusNow as unknown as { value: number });
      radiusNow.value = radius;
    } else {
      animations.animate(radiusNow as unknown as { value: number }, radius, { ...glideTiming(), clock });
    }
    if (next.node === undefined) {
      // No target: the same dim, its hole shrunk to a point in the middle
      // of where it was, and the card in the middle.
      const point = was === null ? null : pointAt(was);
      holeIs = { point };
      hole.show(shownDim, {
        anchor: placeholder,
        anchorRect:
          was === null || point === null
            ? { x: gap, y: gap, width: -2 * gap, height: -2 * gap }
            : (gliding(was, () => point) ?? partOfPlaceholder(point, gap)),
        placement: 'over',
        offset: gap,
        environment: placeholder
      });
      card.show(inset(cardFor(next.at)), { center: 'both', environment: placeholder });
      return;
    }
    holeIs = { over: next.node };
    // Its target into view with the room around it, as a design's walkthrough scrolls a pill half off a row to
    // where it can be seen: the hole and the card are anchored to it, so they follow the scroll.
    if (scrolledTo?.at !== next.at || scrolledTo.node !== next.node) {
      scrolledTo = { at: next.at, node: next.node };
      toReveal = { node: next.node, gap };
    }
    const target = next.node;
    const dimmed = shownDim;
    const content = inset(cardFor(next.at));
    /** The hole over `anchor`'s `anchorRect`, or the whole of it, and the card beside it. */
    const place = (anchor: UiNode, anchorRect: Observable<OverlayRect> | undefined): void => {
      hole.show(dimmed, { anchor, anchorRect, placement: 'over', offset: gap, environment: placeholder });
      card.show(content, {
        anchor,
        anchorRect,
        placement: sidesOf(current)[0] as OverlayPlacement,
        fallbackPlacements: sidesOf(current).slice(1) as readonly OverlayPlacement[],
        // The inset's room is part of the gap to the target.
        offset: Math.max(0, gap + 8 - Math.max(0, cardInset.value)),
        environment: placeholder
      });
    };
    // One glide for the hole and the card: the card is placed beside where the hole is as it moves, so it travels
    // with it rather than jumping to the next target ahead of it. Once there, both are anchored to the target, and
    // follow it through scrolling and layout.
    const moving =
      was === null
        ? null
        : gliding(
            was,
            () => grownBox(target, gap),
            () => place(target, undefined)
          );
    if (moving === null) place(target, undefined);
    else place(placeholder!, moving);
  };

  // Opened once mounted, as a dialog is, so the overlay inherits the
  // theme from the placeholder rather than the default palette.
  let following: Subscription | null = null;
  /** The step whose `onEnter` ran last and whose `onLeave` has not, with its controls. */
  let entered: { readonly step: TourStep; readonly controls: TourStepControls } | null = null;
  const leave = (): void => {
    const was = entered;
    entered = null;
    was?.step.onLeave?.(was.controls);
  };
  const enter = (at: number | null): void => {
    const now = at === null ? undefined : steps()[at];
    if (now !== undefined && entered?.step === now) return;
    leave();
    if (now === undefined || at === null) return;
    const controls: TourStepControls = {
      at,
      count: steps().length,
      next: () => go(at + 1 >= steps().length ? null : at + 1),
      back: () => go(Math.max(0, at - 1)),
      end: () => go(null)
    };
    entered = { step: now, controls };
    now.onEnter?.(controls);
  };
  ctx.onMount(() => {
    // The hooks first, so what a step opens is on its way before its target is looked for.
    following = combineLatest([inputs.steps, step.value]).subscribe(([, at]) => enter(at));
    following.add(shown.subscribe(show));
  });
  ctx.onUnmount(() => {
    following?.unsubscribe();
    leave();
    release();
  });

  /** A press that reached the target of a step done by doing it, heard after the target has acted on it. */
  const heard = (event: UiInputEvent): void => {
    const at = step.current();
    const current = at === null ? undefined : steps()[at];
    if (at === null || current === undefined || advanceOf(current) === 'next') return;
    if (shownNode === null || event.target === null || !within(event.target, shownNode)) return;
    go(at + 1 >= steps().length ? null : at + 1);
  };

  const report = (): TourReport => {
    const all = steps();
    return {
      node: placeholder!,
      card: () => cardNode,
      motion: { glide: moves().glide, dim: moves().dim, card: moves().card },
      step: step.current(),
      steps: all.map(each => ({
        title: each.title,
        ...(each.body === undefined ? {} : { body: each.body }),
        ...(each.target === undefined ? {} : { anchor: typeof each.target === 'string' ? each.target : null }),
        side: sidesOf(each)[0]!,
        padding: each.padding ?? padding.value,
        blocks: each.blocks ?? blocks.value,
        advance: advanceOf(each),
        ...((each.radius ?? inputs.radius.value) === undefined
          ? {}
          : { radius: (each.radius ?? inputs.radius.value)! }),
        ...(each.onEnter === undefined ? {} : { enters: true as const })
      })),
      target: at => {
        const target = all[at]?.target;
        if (target === undefined || placeholder === null) return null;
        return typeof target === 'string' ? nearestAnchor(target, placeholder) : target.node.value;
      }
    };
  };

  return Box({
    position: 'absolute',
    width: 0,
    height: 0,
    modifiers: [tourPresses(heard)],
    ref: node => {
      if (placeholder !== null) tours.delete(placeholder);
      placeholder = node;
      if (node !== null) tours.set(node, report);
      toursMoved.next();
    }
  });
}

/** Hears every press in the tree, after whatever it reached has acted on it: how a tour learns a step was done. */
const tourPresses = defineModifier<(event: UiInputEvent) => void>({
  name: 'tourPresses',
  attach(host, heard) {
    host.onRoot(UiEventType.Click, event => heard(event), { capture: false });
  }
});

/** Whether `node` is `ancestor` or under it, in the tree as it is now: false for a node taken out of it. */
function within(node: UiNode, ancestor: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at === ancestor) return true;
  }
  return false;
}

/** The rectangle a fraction `t` of the way from `a` to `b`. */
function between(a: OverlayRect, b: OverlayRect, t: number): OverlayRect {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    width: a.width + (b.width - a.width) * t,
    height: a.height + (b.height - a.height) * t
  };
}
