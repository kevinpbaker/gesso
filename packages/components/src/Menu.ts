import { BehaviorSubject, combineLatest, distinctUntilChanged, map, skip, Subject, type Observable } from 'rxjs';

import {
  createComponent,
  input,
  type ComponentContext,
  type Inputs,
  themeTokenCell,
  AnimationService,
  FocusService,
  ScrollService,
  type ThemeTokenCell
} from 'gesso-framework';
import {
  autoFocus,
  Column,
  EditableText,
  Row,
  Text,
  measureFlow,
  UiEnvironmentKeys,
  resolveString,
  type LayoutBox,
  type MotionStateInput,
  type UiChild,
  type UiColor,
  type UiElement,
  type UiFontWeight,
  type UiKeyboardEvent,
  type UiNode,
  type UiPointerEvent,
  type UiTextChangeEvent,
  type UiTypographyRole
} from 'gesso-core';
import { fuzzyMatch, matchSpans } from './fuzzy';
import { CONTROL_FOCUS_RING, CONTROL_INTERACTION, keymap, menuBadge } from './internals';
import { useOverlay, type OverlayPlacement } from './overlay';
import { anchoredMotion, overlayMotion } from './overlayMotion';
import { orWord, wordsFor } from './messages';
import { controlTokens, type ControlTokens, type MenuRowTokens } from './tokens';

export interface MenuItem {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  /** A rule above this item, starting a group of its own. Ignored on the first. */
  readonly separator?: boolean;
  /** The keys that do the same from anywhere, said at the row's end: `⌘C`, `Ctrl+Shift+K`. */
  readonly shortcut?: string;
  /** It cannot be undone: its label in the danger colour. */
  readonly danger?: boolean;
  /**
   * A short tag after the label, as `Pro` or `New`: small, in the primary
   * colour, in a thin outline, and the row's description to a screen
   * reader, so the item's name stays its label.
   */
  readonly badge?: string;
  /** A disc in this color before the label, where the item is known by its color: a status, a label, a theme. In a menu with one, every row keeps the disc's room. */
  readonly dot?: UiColor;
  /**
   * A setting, on or off: a check before its label while it is on, and
   * a checkbox to a screen reader, which hears whether it is. In a menu
   * with one, every row keeps the check's room, so the labels line up.
   */
  readonly checked?: boolean;
  /**
   * A submenu: the item opens these beside it, toward the end of the
   * row, rather than being chosen (on a press, the pointer resting on
   * it, Enter or Right), and one of them chosen is `onSelect`'s value.
   * Left or Escape goes back. In right-to-left text it opens to the left,
   * and Left and Right trade places.
   */
  readonly items?: readonly MenuItem[];
  /**
   * Kept at the menu's foot, under a rule, while the items over it scroll:
   * a command about the whole list, "New label…" under forty of them. A
   * search does not narrow it away, and never starts on it. Put these last.
   */
  readonly foot?: boolean;
  /** Other words it answers to in a `searchable` menu: "erase" for Delete. */
  readonly keywords?: readonly string[];
}

/**
 * A list of commands, anchored to whatever opened it.
 *
 * The caller owns the trigger and the open state — a menu is opened by
 * a button, a right-click or a keyboard shortcut, and the component
 * should not care which. It owns the keyboard: the arrows walk the
 * items, Enter and Space choose, Escape closes, and focus is trapped
 * in the menu so none of those reach the page underneath.
 */
export interface MenuProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The node the menu sits beside. Null puts it at `top`/`left`. */
  anchor?: UiNode | null;
  items: readonly MenuItem[];
  onSelect?: (value: string) => void;
  placement?: OverlayPlacement;
  label?: string;
  /** For a context menu: where the pointer was. */
  at?: { readonly x: number; readonly y: number };
  /**
   * Smaller rows, for a long context menu in an application dense with
   * them, as an editor's is: the text of a 12px line and four pixels
   * above and below, as `Select`'s `compact` has. A submenu is as its
   * menu is. Read once, when the menu mounts.
   */
  compact?: boolean;
  /**
   * The tallest it is, in pixels, where the window has more room: a list
   * of sixty scrolls in it rather than covering what it was opened over.
   * Default: as tall as its items, or the window.
   */
  maxHeight?: number;
  /** A submenu, opened from another menu's item: Left closes it, back to that item. Set by `Menu` itself. */
  submenu?: boolean;
  /**
   * A field above the items that narrows them as it is typed into, for
   * a menu too long to read: forty labels, every person on a team. The
   * field takes focus when the menu opens and keeps it; the arrows walk
   * what matches and Enter chooses. Read once, when the menu mounts.
   */
  searchable?: boolean;
  /** The search field's placeholder and name. Default "Search". */
  searchPlaceholder?: string;
  /** Shown in a searchable menu when nothing matches. Default "Nothing matches". */
  emptyText?: string;
  /**
   * Where it comes from as it opens, on the clock where it is drawn.
   * Default: it fades and grows a little out of its anchor's side.
   * `null` opens it at rest at once. Read when it opens.
   */
  enter?: MotionStateInput | null;
  /**
   * Where it goes as it closes, after a choice, Escape or `open` going
   * false; a press on the backdrop closes it at once. Default: the way
   * it came. `null` closes it at once. Read when it closes.
   */
  exit?: MotionStateInput | null;
}

/** An item as a searchable menu lists it: what of its label matched, to draw strong. */
interface Listed {
  readonly item: MenuItem;
  readonly positions: readonly number[];
}

const NO_POSITIONS: readonly number[] = [];

/**
 * The items `query` matches, best first and in their own order within
 * a score, with what of each label matched: the fuzzy match
 * `CommandPalette` uses, over each item's label and its keywords. An
 * empty query lists them all, as they are. What is kept at the foot is
 * listed last either way.
 */
function search(items: readonly MenuItem[], query: string): readonly Listed[] {
  const plain = (item: MenuItem): Listed => ({ item, positions: NO_POSITIONS });
  // What is kept at the foot is last, whatever is searched for: a row's index is its place as drawn.
  const foot = items.filter(item => item.foot === true).map(plain);
  const over = foot.length === 0 ? items : items.filter(item => item.foot !== true);
  if (query.trim() === '') return [...over.map(plain), ...foot];
  const found = over
    .map((item, index) => ({ item, index, match: fuzzyMatch(item.label, item.keywords ?? [], query) }))
    .filter(entry => entry.match !== null)
    .sort((a, b) => b.match!.score - a.match!.score || a.index - b.index)
    .map(entry => ({ item: entry.item, positions: entry.match!.positions }));
  return [...found, ...foot];
}

/** How many of the pointer's last moves say the way it goes: one alone is a pixel or two, in steps. */
const TRAIL = 5;
/** Milliseconds the pointer rests on an item it was crossing before the item has it. */
const CROSSING_REST = 250;
/** How far past the submenu's corners the way may lead and still be to it. */
const CROSSING_SLACK = 12;

/** Where each open submenu is, by the row it opened beside: its menu tells a way to it from a way past it. */
const submenuBoxes = new WeakMap<UiNode, LayoutBox>();

export function Menu(inputs: Inputs<MenuProps>, ctx: ComponentContext): UiChild {
  const label = input(inputs.label, 'Menu');
  const placement = input(inputs.placement, 'bottom-start');
  const focus = ctx.inject(FocusService);
  const scroll = ctx.inject(ScrollService);
  const overlay = useOverlay(ctx, 'menu');
  const animations = ctx.inject(AnimationService);
  const clock = ctx.environment(UiEnvironmentKeys.clock);
  const tokens = themeTokenCell(controlTokens);
  /** The side of its anchor it opens on, which it grows out of. */
  const opensOn = (): 'top' | 'bottom' | 'left' | 'right' => {
    const side = (placement.value ?? 'bottom-start').split('-')[0];
    return side === 'top' || side === 'left' || side === 'right' ? side : 'bottom';
  };
  const moves = overlayMotion(ctx, {
    enter: () => (inputs.enter.value === undefined ? anchoredMotion(opensOn()) : inputs.enter.value),
    exit: () => (inputs.exit.value === undefined ? anchoredMotion(opensOn()) : inputs.exit.value)
  });
  const compact = inputs.compact.value === true;
  const searchable = inputs.searchable?.value === true;
  const searchPlaceholder = orWord(inputs.searchPlaceholder, wordsFor(ctx)('gesso.menu.search'));
  const emptyText = input(inputs.emptyText, 'Nothing matches');
  /** What is typed in a searchable menu's field; always '' in one that isn't. */
  const query = new BehaviorSubject('');
  const active = new BehaviorSubject(0);
  /** The submenu open, by its item's index, with the item's row to open beside; null for none. */
  const sub = new BehaviorSubject<{ readonly index: number; readonly node: UiNode; readonly item: MenuItem } | null>(
    null
  );
  /** The rows' nodes, by index, so the highlighted one can be scrolled to. */
  const rows = new Map<number, UiNode>();
  /** Told when `rows` changes, so the search field's `activeDescendant` follows a row that arrives late. */
  const rowsChanged = new BehaviorSubject(0);

  /**
   * The items as they are listed now: all of them, or what a search
   * matches. Every index below (`active`, a row's, a submenu's) is into
   * this list, so a row compares itself with the highlight by the place
   * it is drawn in. Remembered for the items and the query it was made
   * from, since the keys ask for it on every press.
   */
  let listedFrom: { items: readonly MenuItem[]; query: string; list: readonly Listed[] } | null = null;
  const listed = (): readonly Listed[] => {
    const items = inputs.items.value;
    const text = query.value;
    if (listedFrom === null || listedFrom.items !== items || listedFrom.query !== text) {
      listedFrom = { items, query: text, list: search(items, text) };
    }
    return listedFrom.list;
  };
  const listedItems = (): readonly MenuItem[] => listed().map(entry => entry.item);
  /** This menu's own box, kept where the menu it is a submenu of reads it. */
  const ownBox = new Subject<LayoutBox>();
  ownBox.subscribe(box => {
    if (inputs.anchor.value != null) submenuBoxes.set(inputs.anchor.value, box);
  });
  /** The scroller, whenever it is given a new box. */
  const scrollerBox = new Subject<LayoutBox>();
  /** The menu's node while focus is trapped in it. */
  let trapped: UiNode | null = null;
  /** The menu's node while it is open, which reads in the direction it was declared in. */
  let frame: UiNode | null = null;
  let placeholder: UiNode | null = null;

  /**
   * `active` is an index into the whole list, not into the enabled
   * subset, because that is the index the row compares itself against
   * to paint the highlight. Walking the enabled subset and painting by
   * position in the whole list are two different numbers, and a
   * disabled item anywhere but the end makes them disagree.
   */
  const seek = (from: number, delta: number): number => {
    const items = listedItems();
    for (let moved = 0; moved < items.length; moved += 1) {
      const index = (((from + delta * moved) % items.length) + items.length) % items.length;
      if (items[index].disabled !== true) {
        return index;
      }
    }
    return -1;
  };

  /** The first item that can be chosen at or after `from`, wrapping, or -1. */
  const from = (start: number): number => seek(start, 1);
  /** The last one, walking backwards from the end. */
  const last = (): number => seek(listedItems().length - 1, -1);

  const trap = (): void => {
    if (frame !== null && trapped === null) {
      trapped = frame;
      focus.trap(frame);
    }
  };
  const release = (): void => {
    if (trapped !== null) {
      const scope = trapped;
      trapped = null;
      // Its own trap only: closing took the menu out of the tree, which may have ended it already.
      focus.releaseTrap(scope);
    }
  };
  ctx.onUnmount(release);

  /**
   * Every close goes through the entry, so `onOpenChange` is reported
   * from one place: the entry's callback below. A choice, Escape, the
   * backdrop, a write of `false` and the unmount all end in
   * `OverlayService.close`, and calling the prop here as well would
   * report each of them twice.
   *
   * The trap ends here and not when the menu has faded out, as a
   * popover's does: what is chosen acts on what had the focus, and a
   * trap still held refused it, so a right-click's Copy copied nothing.
   */
  const close = (): void => {
    if (overlay.isOpen() && !moves.leaving) {
      release();
      // On its way out it takes no press, and an application that asks which menus are open hears it is none.
      overlay.leave(true);
      moves.leave(() => overlay.hide());
    }
  };

  const moveTo = (index: number): void => {
    if (index !== -1) {
      active.next(index);
    }
  };

  const step = (delta: number): void => moveTo(seek(active.value + delta, delta));

  /**
   * A character typed in a menu with no search field: the next item
   * whose label starts with it, round to the first, as a system's menus
   * do. The key is the menu's whether an item starts with it or not:
   * the menu holds the keyboard, and an application's shortcut for a
   * bare letter, or for Delete, would act on the page behind it.
   */
  const typed = (event: UiKeyboardEvent): void => {
    const { alt, ctrl, meta } = event.modifiers;
    if (event.defaultPrevented || alt || ctrl || meta) return;
    const character = [...event.key].length === 1 && event.key !== ' ';
    if (!character && event.key !== 'Backspace' && event.key !== 'Delete') return;
    event.preventDefault();
    event.stopPropagation();
    if (!character) return;
    const items = listedItems();
    const wanted = event.key.toLowerCase();
    for (let moved = 1; moved <= items.length; moved += 1) {
      const index = (active.value + moved + items.length) % items.length;
      const item = items[index];
      if (item.disabled !== true && item.label.toLowerCase().startsWith(wanted)) {
        if (sub.value !== null) sub.next(null);
        moveTo(index);
        return;
      }
    }
  };

  /** Where the pointer was over this menu, the last few moves, oldest first: the way it goes. */
  const trail: { readonly x: number; readonly y: number }[] = [];
  /** The item the pointer crosses on its way to the submenu, and what lets go of the wait on it. */
  let crossing: { readonly index: number; readonly stop: () => void } | null = null;
  const stopCrossing = (): void => {
    crossing?.stop();
    crossing = null;
  };
  ctx.onUnmount(stopCrossing);

  /** Whether the pointer, now at a point, is on its way into the submenu that is open: between its near corners. */
  const headsForSub = ({ x, y }: { readonly x: number; readonly y: number }): boolean => {
    const box = sub.value === null ? undefined : submenuBoxes.get(sub.value.node);
    const was = trail[0];
    if (box === undefined || was === undefined || x === was.x) return false;
    const edge = box.x + box.width / 2 > x ? box.x : box.x + box.width;
    const share = (edge - was.x) / (x - was.x);
    const at = was.y + (y - was.y) * share;
    return share > 0 && at >= box.y - CROSSING_SLACK && at <= box.y + box.height + CROSSING_SLACK;
  };

  /** The highlight on an item, as the keys move it, with its submenu open and another's closed. */
  const point = (index: number): void => {
    stopCrossing();
    if (listedItems()[index]?.disabled !== true) active.next(index);
    openSub(index);
  };

  /**
   * The pointer on an item. The highlight follows it and its submenu
   * opens, unless it only crosses the item on its way to the submenu
   * of another: the straight way to a submenu's later items goes over
   * the rows under its own, and the first of them closed it, or opened
   * its own there for the press to land in. It has the item it rests on.
   */
  const pointAt = (index: number, event: UiPointerEvent): void => {
    if (index === sub.value?.index || !headsForSub(event)) {
      point(index);
      return;
    }
    stopCrossing();
    crossing = { index, stop: animations.after(CROSSING_REST, () => point(index), { clock }) };
  };

  /** The pointer moving in the menu: turned away from the submenu, it has the item it is on at once. */
  const pointerMoved = (event: UiPointerEvent): void => {
    if (crossing !== null && !headsForSub(event)) point(crossing.index);
    trail.push({ x: event.x, y: event.y });
    if (trail.length > TRAIL) trail.shift();
  };

  /** Opens an item's submenu beside its row, or closes the one open (`index` -1). */
  const openSub = (index: number): void => {
    const item = listedItems()[index];
    const node = rows.get(index);
    if (item?.items === undefined || item.disabled === true || node === undefined) {
      if (sub.value !== null) sub.next(null);
      return;
    }
    if (sub.value?.index === index) return;
    active.next(index);
    sub.next({ index, node, item });
  };

  const choose = (value?: string): void => {
    const items = listedItems();
    const item = value === undefined ? items[active.value] : items.find(entry => entry.value === value);
    // A disabled item is not a command: neither Enter on the highlight
    // nor a press on the row itself can choose one.
    if (item === undefined || item.disabled === true) {
      return;
    }
    // An item with a submenu opens it: it is a way to commands, not one.
    if (item.items !== undefined) {
      openSub(items.indexOf(item));
      return;
    }
    // Closed first: a choice that opens something of its own — a dialog,
    // another menu — opens it over a page the menu has left, with the
    // menu's focus trap released and its close reported. Closed after,
    // the release popped the new dialog's trap, and the close went
    // unreported, leaving the caller's `open` true.
    close();
    inputs.onSelect.value?.(item.value);
  };

  /**
   * The highlighted row is kept on screen, the way a combobox keeps its
   * option: a menu longer than the room it is given scrolls, and the
   * arrows walking past its edge would otherwise walk the highlight out
   * of sight. Only the keys move `active` here, so following it is
   * following the keyboard.
   *
   * Again whenever the scroller is given a new box, because the row a
   * menu opens on has not been laid out when it is chosen, and there is
   * nowhere to scroll it to until the menu's first box arrives — which
   * is reported from inside the frame's layout, where the runtime holds
   * a reveal until every box has settled. The box and not the scroll
   * position, so the wheel is not pulled back to the highlight.
   */
  const reveal = (): void => {
    const node = overlay.isOpen() ? rows.get(active.value) : undefined;
    if (node !== undefined) {
      scroll.scrollIntoView(node, 4);
    }
  };
  ctx.effect(active, reveal);
  ctx.effect(scrollerBox, reveal);

  /**
   * A row arriving or leaving. A leaving row takes out only its own
   * entry: a list that changes while the menu is open can mount the
   * row now at an index before the row that was there has gone.
   */
  const track = (index: number, node: UiNode, present: boolean): void => {
    if (present) {
      rows.set(index, node);
    } else if (rows.get(index) === node) {
      rows.delete(index);
    } else {
      return;
    }
    rowsChanged.next(rowsChanged.value + 1);
  };

  // A new search starts on its best match, with any submenu closed: the
  // row it opened beside may be gone.
  query.pipe(skip(1), distinctUntilChanged()).subscribe(() => {
    if (sub.value !== null) sub.next(null);
    const first = from(0);
    // With nothing found, Enter is not the foot's: what was typed did not name it.
    active.next(listedItems()[first]?.foot === true ? -1 : first);
  });

  /**
   * In a searchable menu the keys arrive from the field, which has the
   * caret: Space is a space, and Home and End move the caret once
   * something is typed. They walk the rows only while it is empty.
   */
  const keys = keymap({
    ArrowDown: () => step(1),
    ArrowUp: () => step(-1),
    Enter: () => choose(),
    Escape: close,
    ...(searchable
      ? {}
      : {
          Home: () => moveTo(from(0)),
          End: () => moveTo(last()),
          ' ': () => choose()
        })
  });
  const ends = keymap({
    Home: () => moveTo(from(0)),
    End: () => moveTo(last())
  });

  /**
   * Left and Right, which mean "into" and "back" rather than a
   * direction: the arrow pointing toward where the rows end opens the
   * highlighted item's submenu, which opens on that side, and the one
   * pointing back closes a submenu, back to its item. In right-to-left
   * text that is Left and Right, the other way round, as the APG asks.
   * The direction is the menu's own, read as the key arrives, which is
   * the direction of the tree it was declared in.
   *
   * Back in a menu that is not a submenu does nothing and is left to
   * whatever is listening further up, as it always was.
   */
  const sideways = (event: UiKeyboardEvent): boolean => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
      return false;
    }
    // In a field with text the arrows move the caret, as they do anywhere.
    if (query.value !== '') {
      return true;
    }
    const rtl = frame !== null && resolveString(frame, 'textDirection') === 'rtl';
    if ((event.key === 'ArrowRight') !== rtl) {
      openSub(active.value);
    } else if (inputs.submenu.value === true) {
      close();
    } else {
      return true;
    }
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  /** The highlighted row, which the search field names as its `activeDescendant`. */
  const activeNode = combineLatest([active, rowsChanged]).pipe(
    map(([at]) => rows.get(at) ?? null),
    distinctUntilChanged()
  );

  /**
   * A searchable menu's field. Focus moves into it as the menu opens
   * and stays there: the rows are walked by a highlight it names as its
   * `activeDescendant`, so a screen reader reads each as it is reached.
   */
  const field = (): UiElement =>
    EditableText({
      modifiers: [autoFocus(), CONTROL_FOCUS_RING],
      value: query,
      placeholder: searchPlaceholder,
      textWrap: 'none',
      color: 'controlForeground',
      backgroundColor: 'controlBackground',
      borderColor: 'controlBorder',
      borderWidth: 1,
      borderRadius: 4,
      minWidth: 200,
      marginBottom: 4,
      flexShrink: 0,
      ...(compact ? { textStyle: 'bodySmall', paddingX: 8, paddingY: 4 } : { padding: 8 }),
      role: 'searchbox',
      label: searchPlaceholder,
      activeDescendant: activeNode,
      onInput: (event: UiTextChangeEvent) => query.next(event.value)
    });

  /**
   * A frame around a column that scrolls. The frame is the menu — its
   * role, its label, its keys and the focus trap — and keeps the border
   * and background still while the rows move under it, when a menu is
   * given less height than it has rows for. The scroller is a column
   * and not a `ScrollView` so the menu stays as wide as its longest
   * item: a scroll view fills the width it is offered, which in the
   * overlay layer is the window's.
   */
  /** The rows of the items over the foot, or of those at it, each at its index in the whole list. */
  const rowsOf = (items: readonly MenuItem[], text: string, atFoot: boolean): UiElement[] => {
    // The check's room is kept for every row of a menu with settings, matched or not, so the labels stay put
    // as the search narrows. A search ranks the rows, so their rules no longer mark groups.
    const checks = items.some(item => item.checked !== undefined);
    const dots = items.some(item => item.dot !== undefined);
    return listed().flatMap((entry, index) =>
      (entry.item.foot === true) === atFoot
        ? [
            row(
              entry.item,
              index,
              active,
              sub,
              choose,
              pointAt,
              stopCrossing,
              track,
              compact,
              checks,
              dots,
              entry.positions,
              text === '' && !atFoot,
              tokens
            )
          ]
        : []
    );
  };
  const body = (): UiElement =>
    Column(
      {
        ref: (node: UiNode | null) => {
          frame = node;
          trap();
        },
        modifiers: [
          tokens.modifier,
          ...moves.modifiers(),
          ...(inputs.submenu.value === true ? [measureFlow(ownBox)] : [])
        ],
        onPointerMove: pointerMoved,
        // Back from the submenu, or from the page, it comes from nowhere it was before.
        onPointerLeave: () => {
          trail.length = 0;
        },
        focusable: true,
        minWidth: 160,
        maxHeight: inputs.maxHeight,
        padding: 4,
        backgroundColor: tokens.select(t => t.menu.background),
        boxShadows: tokens.select(t => t.menu.shadow),
        borderColor: 'border',
        borderWidth: 1,
        borderRadius: 8,
        role: 'menu',
        label: label.value,
        onKeyDown: (event: UiKeyboardEvent) => {
          if (sideways(event)) return;
          if (searchable && query.value === '') ends(event);
          keys(event);
          if (!searchable) typed(event);
        }
      },
      ...(searchable ? [field()] : []),
      Column(
        { overflow: 'auto', minHeight: 0, gap: compact ? 0 : 2, modifiers: [measureFlow(scrollerBox)] },
        combineLatest([inputs.items, query, emptyText]).pipe(
          map(([items, text, nothing]) => {
            const over = rowsOf(items, text, false);
            if (over.length === 0 && text !== '') {
              return [
                Text({
                  key: '∅',
                  text: nothing,
                  color: 'textMuted',
                  selectable: false,
                  ...(compact ? { textStyle: 'bodySmall', padding: 6 } : { padding: 8 })
                })
              ];
            }
            return over;
          })
        )
      ),
      Column(
        { key: 'foot', flexShrink: 0, gap: compact ? 0 : 2 },
        combineLatest([inputs.items, query]).pipe(
          map(([items, text]) => {
            const foot = rowsOf(items, text, true);
            return foot.length === 0
              ? []
              : [
                  Row(
                    { key: '∅foot', paddingY: compact ? 4 : 2, flexShrink: 0, role: 'separator' },
                    Row({ height: 1, flex: 1, backgroundColor: 'border' })
                  ),
                  ...foot
                ];
          })
        )
      ),
      // The submenu, a menu of its own beside its item: its choice is this menu's, and closes both. Always here, an
      // empty placeholder until it opens, rather than only when the items have a submenu as the menu opens: a caller
      // whose open and items change together may give it the open before the items.
      createComponent(Menu, {
        open: sub.pipe(map(open => open !== null)),
        anchor: sub.pipe(map(open => open?.node ?? null)),
        items: sub.pipe(map(open => open?.item.items ?? [])),
        label: sub.pipe(map(open => open?.item.label ?? 'Submenu')),
        // Toward where the rows end, the right or, in right-to-left
        // text, the left, and flipped by the engine to the other side
        // when there is no room for it there.
        placement: 'end-start',
        compact,
        submenu: true,
        onOpenChange: (isOpen: boolean) => {
          if (!isOpen && sub.value !== null) sub.next(null);
        },
        onSelect: (value: string) => {
          sub.next(null);
          close();
          inputs.onSelect.value?.(value);
        }
      })
    );

  /** What the menu shows while it is open: made when it opens, kept while it is moved. */
  let shown: UiChild | null = null;
  /**
   * Whether it was shown with nothing to take its environment from: a
   * menu made already open (a right-click's, declared as it opens)
   * opens before its placeholder is in the tree, and was drawn in the
   * root's theme, not its own, until it was shown again.
   */
  let placedBare = false;
  /** Shows the menu where its inputs say now, beside its anchor or at its point. */
  const place = (content: UiChild): void => {
    placedBare = (inputs.anchor.value ?? placeholder) === null;
    overlay.show(content, {
      anchor: inputs.anchor.value ?? null,
      environment: inputs.anchor.value ?? placeholder,
      // At a point, a menu opens below and to the right of it, and
      // above or to the left when that would run off the screen.
      placement: inputs.at.value === undefined ? placement.value : (placement.value ?? 'bottom-start'),
      offset: inputs.at.value === undefined ? 4 : 0,
      ...(inputs.at.value === undefined ? {} : { point: inputs.at.value }),
      // A submenu leaves presses outside it to its menu, whose backdrop under both closes the two; one of its own would
      // keep the pointer from its menu's other items.
      dismissOnOutsidePress: inputs.submenu.value !== true,
      onClose: () => {
        moves.reset();
        shown = null;
        if (sub.value !== null) sub.next(null);
        release();
        inputs.onOpenChange.value?.(false);
      }
    });
  };

  inputs.open.subscribe(isOpen => {
    if (isOpen === true && overlay.isOpen() && moves.leaving) {
      // Opened again while it was leaving: it turns round where it is.
      overlay.leave(false);
      moves.turnBack();
      trap();
    } else if (isOpen === true && !overlay.isOpen()) {
      // Each opening starts with every item listed.
      query.next('');
      // -1 when nothing can be chosen: no row is highlighted, rather
      // than the first one painted as Enter's when Enter would do nothing.
      active.next(from(0));
      shown = body();
      place(shown);
    } else if (isOpen !== true && overlay.isOpen()) {
      close();
    }
  });
  // Where it is, followed while it is open. A caller that opens it and
  // says where from one change (a row's ⋯, a right-click) cannot say in
  // which order its inputs arrive, and `open` read first used the place
  // it had been given before, or none: the corner of the window.
  const follow = (where: Observable<unknown>): void => {
    where.pipe(skip(1)).subscribe(() => {
      if (shown !== null && overlay.isOpen()) place(shown);
    });
  };
  follow(inputs.at);
  follow(inputs.anchor);
  follow(inputs.placement);

  // The placeholder stays where the component was declared, which
  // is how the overlay's content inherits this tree's theme.
  return Row({
    ref: (node: UiNode | null) => {
      placeholder = node;
      // Open already, in the root's theme: shown again, in this tree's.
      if (node !== null && placedBare && shown !== null && overlay.isOpen()) {
        place(shown);
      }
    },
    visible: false,
    width: 0,
    height: 0
  });
}

/**
 * One command. Not a tab stop: the menu is, and the arrows move a
 * highlight rather than focus, which is what keeps Escape and Enter
 * arriving at the menu itself.
 */
function row(
  item: MenuItem,
  index: number,
  active: Observable<number>,
  sub: Observable<{ readonly index: number } | null>,
  choose: (value: string) => void,
  pointAt: (index: number, event: UiPointerEvent) => void,
  leave: () => void,
  track: (index: number, node: UiNode, present: boolean) => void,
  compact: boolean,
  checks: boolean,
  dots: boolean,
  positions: readonly number[],
  rules: boolean,
  tokens: ThemeTokenCell<ControlTokens>
): UiElement {
  let mounted: UiNode | null = null;
  const nested = item.items !== undefined;
  const trailing = nested ? '›' : item.shortcut;
  const badge = item.badge ?? '';
  /** A value of the theme's own rows (`MenuTokens.row`), or what the library draws without them. */
  const drawn = <T>(own: (row: MenuRowTokens) => T, otherwise: T): Observable<T> =>
    tokens.select(t => (t.menu.row === undefined ? otherwise : own(t.menu.row)));
  const textStyle = drawn<UiTypographyRole | undefined>(own => own.textStyle, compact ? 'bodySmall' : undefined);
  // Without rows of the theme's own the weight is the text style's: unset, which the property's type has no word for.
  const fontWeight = drawn<UiFontWeight | undefined>(own => own.fontWeight, undefined) as Observable<UiFontWeight>;
  const highlighted = (own: (row: MenuRowTokens) => string, otherwise: string, rest: string): Observable<string> =>
    combineLatest([active, drawn(own, otherwise)]).pipe(map(([current, here]) => (current === index ? here : rest)));
  const color =
    item.disabled === true
      ? 'controlForegroundDisabled'
      : item.danger === true
        ? 'danger'
        : highlighted(own => own.highlightedForeground, 'controlForeground', 'controlForeground');
  const text = Text({
    // What a search matched, drawn strong.
    ...(positions.length === 0
      ? { text: item.label, color }
      : { spans: matchSpans(item.label, positions, typeof color === 'string' ? color : 'controlForeground') }),
    selectable: false,
    flex: 1,
    textStyle,
    fontWeight
  });
  const said = !dots
    ? text
    : Row(
        { flex: 1, gap: 8, y: 'center' },
        Row({ width: 8, height: 8, flexShrink: 0, borderRadius: 4, backgroundColor: item.dot ?? 'transparent' }),
        text
      );
  const command = Row(
    {
      key: item.value,
      ref: (node: UiNode | null) => {
        if (node !== null) {
          mounted = node;
          track(index, node, true);
        } else if (mounted !== null) {
          track(index, mounted, false);
          mounted = null;
        }
      },
      // Its own height, in a menu given less room than its rows want:
      // the column scrolls them rather than shrinking them to fit.
      flexShrink: 0,
      modifiers: [CONTROL_INTERACTION],
      cursor: 'pointer',
      height: drawn<number | undefined>(own => own.height, undefined),
      y: drawn<'center' | undefined>(() => 'center', undefined),
      paddingLeft: checks ? 8 : drawn(own => own.labelStart, 8),
      paddingRight: 8,
      paddingY: drawn(() => 0, compact ? 4 : 8),
      borderRadius: 4,
      disabled: item.disabled === true,
      backgroundColor: highlighted(own => own.highlighted, 'controlBackgroundHovered', 'transparent'),
      role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox',
      label: item.shortcut === undefined || nested ? item.label : `${item.label}, ${item.shortcut}`,
      ...(badge === '' ? {} : { description: badge }),
      ...(nested
        ? { states: sub.pipe(map(open => (open?.index === index ? (['expanded'] as const) : []))) }
        : item.checked === true
          ? { states: ['checked'] as const }
          : {}),
      gap: 24,
      onClick: () => choose(item.value),
      // The pointer resting on an item highlights it and opens its submenu, and on another closes it, as a desktop's
      // menus do.
      onPointerEnter: (event: UiPointerEvent) => pointAt(index, event),
      onPointerLeave: () => leave()
    },
    // In a menu with settings, the label after the check's room, so every label starts at one place.
    ...(checks
      ? [
          Row(
            { flex: 1, gap: 6, y: 'center' },
            Text({
              text: item.checked === true ? '✓' : '',
              color: 'controlForeground',
              selectable: false,
              // With the row's 8 before it and the gap of 6 after.
              width: drawn(own => own.labelStart - 14, 12),
              flexShrink: 0,
              textStyle
            }),
            said
          )
        ]
      : [said]),
    ...(trailing === undefined
      ? []
      : [
          Text({
            text: trailing,
            // Quieter than its label, and to be read: only a row that is off has it in the disabled ink.
            color: item.disabled === true ? 'controlForegroundDisabled' : 'textMuted',
            selectable: false,
            flexShrink: 0,
            textStyle,
            fontWeight
          })
        ]),
    // The tag at the row's end, after the shortcut, so a menu's tags stand in one column at its edge.
    ...(badge === '' ? [] : [menuBadge(badge, item.disabled !== true)])
  );
  if (item.separator !== true || index === 0 || !rules) {
    return command;
  }
  // The rule goes with the item after it, so the rows stay one a command and the arrows walk them as before.
  return Column(
    { key: `${item.value}:group`, flexShrink: 0, gap: compact ? 0 : 2 },
    Row(
      { paddingY: compact ? 4 : 2, flexShrink: 0, role: 'separator' },
      Row({ height: 1, flex: 1, backgroundColor: 'border' })
    ),
    command
  );
}
