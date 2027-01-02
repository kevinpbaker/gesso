import type { UiNode } from '../graph/UiNode';
import { UiEventType, UiFocusEvent } from './UiInputEvent';
import { contains, isNodeFocusable, isNodeTabStop } from './UiInteraction';
import { isEditableNode } from '../editing/UiEditable';
import { editingGroupOf } from '../editing/UiEditingGroup';
import type { UiInputDispatcher } from './UiInputDispatcher';

/**
 * One entry on the focus scope stack.
 *
 * `restore` is what held focus when the scope was pushed, so popping
 * can hand focus back to the control that opened the dialog. Scopes
 * nest: a confirmation dialog over a dialog pushes a second one, and
 * each pop restores its own opener.
 */
/**
 * What moved focus, which decides whether the focused node is scrolled
 * into view.
 *
 * A browser draws the same distinction and it is the reason it exists:
 * keyboard focus must reveal its target, because a control the person
 * cannot see is a control they cannot use, while a *click* has already
 * shown them where they are — the thing they pressed is under their
 * cursor. Scrolling after a click moves the page out from under a
 * pointer that is still there, and on a tall element that is a jump of
 * most of the screen.
 */
export type FocusSource = 'pointer' | 'keyboard' | 'program';

/**
 * How focus is moved, beyond what moved it. The DOM's `FocusOptions`,
 * for the part of it that means something here.
 */
export interface FocusOptions {
  /**
   * Leaves every scroll container where it is, as
   * `element.focus({ preventScroll: true })` does: the node takes focus
   * without being scrolled into view.
   *
   * For focus placed for a screen reader's sake rather than the eye's.
   * A page that focuses its content region when it opens, so the region
   * is read out, starts at its top; revealing the region as well would
   * scroll a tall one to a few pixels short of its own edge, because a
   * reveal keeps a margin from the viewport.
   *
   * Kept for as long as the node holds focus: a key pressed later makes
   * the focus visible without scrolling to it either. Moving focus
   * again, by Tab or by code, reveals as usual.
   */
  readonly preventScroll?: boolean;
  /**
   * Leaves focus where it is when a person types in a field outside the
   * bound (`OverlayScope`) the node is in. For what takes focus by
   * itself, as an `autoFocus` or a menu drawn open does: a design tool's
   * text field closed as soon as a frame with an open menu was drawn.
   */
  readonly yields?: boolean;
}

const NO_OPTIONS: FocusOptions = {};

/**
 * How the person last drove the app, as far as focus can tell: the
 * pointer or the keyboard. This is what decides whether focus is
 * *visible*, the way `:focus-visible` does in a browser: a ring that
 * appeared on every mouse click would mark a control nobody is about to
 * drive with the keyboard, so the ring waits until the keyboard is used.
 */
export type FocusModality = 'pointer' | 'keyboard';

interface FocusScope {
  readonly root: UiNode;
  readonly restore: UiNode | null;
  /**
   * The bound the scope is modal inside (`setFocusBounds`); null for the
   * whole tree, undefined until found. Until then the scope confines
   * nothing: it cannot be told whose focus it is for.
   */
  within?: UiNode | null;
}

/**
 * Logical focus within the UI tree.
 *
 * At most one node holds focus at a time. Focus transitions are
 * target-only: the node losing focus receives Blur (with the new
 * node as `relatedNode`), then the node gaining focus receives Focus
 * (with the old node as `relatedNode`).
 *
 * Tab / Shift+Tab navigation walks the focusable nodes in document
 * (depth-first) order and wraps around. A node participates when
 * `isNodeFocusable` says so: focusable by type (Button), explicitly
 * opted in via `focusable: true`, and never when inert.
 *
 * Focus-on-press is applied through `focusOnPress`, which the pointer
 * pipeline calls after a successful pointerdown (skipped when the
 * down was defaultPrevented).
 *
 * **Scopes.** `pushScope(node)` confines focus to a subtree: traversal
 * collects only that subtree's focusables, so Tab wraps inside it, and
 * `focus()` refuses a node outside it — which is what makes a modal
 * dialog modal for the keyboard. `popScope()` restores focus to
 * whatever held it when the scope was pushed. Components reach both
 * through `FocusService`, never directly.
 *
 * A scope inside a bound (`setFocusBounds`) is modal only inside it. A
 * dialog open in one of a design tool's frames confines the keyboard in
 * that frame, when it is there, and leaves the tool around it, and every
 * other frame, to the person: it takes no focus from outside, and gives
 * none back when it closes.
 */
export class UiFocusManager {
  private root: UiNode;
  private focused: UiNode | null = null;
  /**
   * Keyboard until told otherwise, so focus placed before any input
   * (an `autoFocus`, a dialog's first field) is visible, as a browser
   * would show it.
   */
  private modality: FocusModality = 'keyboard';
  /** How the focused node took focus; see `FocusOptions.preventScroll`. */
  private focusedOptions: FocusOptions = NO_OPTIONS;
  private readonly listeners = new Set<(node: UiNode | null, source: FocusSource, options: FocusOptions) => void>();
  private readonly scopeListeners = new Set<() => void>();
  private readonly scopes: FocusScope[] = [];
  /**
   * The scope whose root took focus as its fallback, because nothing in it could yet (`settleScope`), until the next
   * settle or until anything else takes focus.
   */
  private fellBackIn: FocusScope | null = null;
  /** Whether a scope waits for its root to be in the tree, to say then that it confines (`onScopeChange`). */
  private scopeWaits = false;
  private isBound: ((node: UiNode) => boolean) | null = null;
  /** What runs as the next key comes, for each node that waits for one (`awaitKey`). */
  private readonly awaiting = new Map<UiNode, () => void>();
  /** The field of each editing group that last had focus, where Tab back into the group lands. */
  private readonly groupEntries = new WeakMap<UiNode, UiNode>();
  /**
   * Called, after focus is dropped, when Tab moves past the last stop
   * (1) or Shift+Tab before the first (-1) with no trap active. Null,
   * the default, wraps around, which is right for an application that
   * is the whole page. An application embedded among other controls
   * sets it so the keyboard can leave: without it, Tab cycles inside
   * the canvas forever, which is a keyboard trap.
   */
  edgeExit: ((direction: 1 | -1) => void) | null = null;

  constructor(
    root: UiNode,
    private readonly dispatcher: UiInputDispatcher
  ) {
    this.root = root;
  }

  /**
   * Has `take` run as the next key comes, before the key is sent, if
   * `node` is in the tree by then. It is how a node that takes focus at
   * its first layout (`autoFocus`) gets the keys typed before that
   * frame: a person who clicks to place a text field and types at once
   * is quicker than the frame, and the keys went to the root. Once
   * only. Returns what takes it back, as a node's first layout does.
   */
  awaitKey(node: UiNode, take: () => void): () => void {
    this.awaiting.set(node, take);
    return () => {
      if (this.awaiting.get(node) === take) {
        this.awaiting.delete(node);
      }
    };
  }

  /** Runs what waits for a key (`awaitKey`) for each node in the tree; the keyboard controller's, before a key. */
  settleAwaiting(): void {
    if (this.awaiting.size === 0) {
      return;
    }
    const waiting = [...this.awaiting];
    this.awaiting.clear();
    for (const [node, take] of waiting) {
      if (this.isAttached(node)) {
        take();
      }
    }
  }

  /** The root used for focus-order traversal. Clears any active scope. */
  setRoot(root: UiNode): void {
    this.root = root;
    this.scopes.length = 0;
    this.scopeWaits = false;
  }

  /**
   * Which nodes bound a scope taken inside them: a trap under one is
   * modal only inside it. `OverlayScope`'s, set by the framework.
   */
  setFocusBounds(isBound: ((node: UiNode) => boolean) | null): void {
    this.isBound = isBound;
  }

  /** The node that currently holds logical focus, or null. */
  get focusedNode(): UiNode | null {
    return this.focused;
  }

  hasFocus(): boolean {
    return this.focused !== null;
  }

  /** How the person last drove the app. */
  get focusModality(): FocusModality {
    return this.modality;
  }

  /**
   * Whether the focus held should be shown. True while focus was
   * reached by the keyboard, or by code with no pointer since; false
   * after a pointer press, until the next key.
   */
  get focusVisible(): boolean {
    return this.focused !== null && this.modality === 'keyboard';
  }

  /**
   * Records an input the person made. A change of modality while a node
   * holds focus is reported to the focus listeners as a change on that
   * node, so a ring can appear on a mouse-focused control the moment an
   * arrow key is pressed, and disappear again on the next press.
   */
  noteInput(modality: FocusModality): void {
    if (this.modality === modality) {
      return;
    }
    this.modality = modality;
    if (this.focused !== null) {
      this.notify(this.focused, modality, this.focusedOptions);
    }
  }

  /**
   * The subtree focus is currently confined to: the innermost scope,
   * or the whole tree when none is active.
   */
  get scopeRoot(): UiNode {
    return this.scopeFor(this.focused)?.root ?? this.root;
  }

  /** Whether focus is confined to a subtree. */
  get trapped(): boolean {
    return this.scopeFor(this.focused) !== null;
  }

  /**
   * Moves focus to the node. Returns false when the node cannot be
   * focused (inert, non-focusable, outside the active scope); true
   * otherwise, including when the node already held focus (a no-op
   * that emits nothing).
   *
   * `options` travel with the change to the listeners, which is where
   * the runtime decides whether to scroll the node into view.
   */
  focus(node: UiNode, source: FocusSource = 'program', options: FocusOptions = NO_OPTIONS): boolean {
    if (!isNodeFocusable(node) || !this.withinScope(node) || this.insideHidden(node)) {
      return false;
    }
    const previous = this.focused;
    if (options.yields && previous !== null && isEditableNode(previous)) {
      const within = this.boundOf({ root: node, restore: null });
      if (within && !contains(within, previous)) {
        return false;
      }
    }
    this.fellBackIn = null;
    if (node === previous) {
      return true;
    }
    if (source !== 'program') {
      this.modality = source;
    }
    this.focused = node;
    this.focusedOptions = options;
    const group = this.groupOf(node);
    if (group !== null) {
      this.groupEntries.set(group, node);
    }
    if (previous !== null) {
      this.dispatcher.dispatch(new UiFocusEvent(UiEventType.Blur, node), previous);
    }
    this.dispatcher.dispatch(new UiFocusEvent(UiEventType.Focus, previous), node);
    this.notify(node, source, options);
    return true;
  }

  /**
   * Called after focus moves or clears, with the new focused node. The
   * runtime uses it to scroll the focused node into view, unless the
   * options say not to.
   */
  onFocusChange(listener: (node: UiNode | null, source: FocusSource, options: FocusOptions) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Called after a scope is pushed or popped. */
  onScopeChange(listener: () => void): () => void {
    this.scopeListeners.add(listener);
    return () => {
      this.scopeListeners.delete(listener);
    };
  }

  private notify(node: UiNode | null, source: FocusSource, options: FocusOptions = NO_OPTIONS): void {
    for (const listener of this.listeners) {
      listener(node, source, options);
    }
  }

  private notifyScope(): void {
    for (const listener of this.scopeListeners) {
      listener();
    }
  }

  /** Drops focus without moving it anywhere. */
  blur(): void {
    if (this.focused === null) {
      return;
    }
    const previous = this.focused;
    this.focused = null;
    this.dispatcher.dispatch(new UiFocusEvent(UiEventType.Blur, null), previous);
    this.notify(null, 'program');
  }

  /**
   * Lets go of focus held by a node since hidden or disabled, or put
   * under one that is, as a browser blurs what `visibility: hidden` or
   * `inert` takes: it could not be focused now, so it is not left
   * focused. A form's submit button kept focus in a panel that closed
   * and hid, and its ring stayed drawn where the button had been. Run
   * at the start of each frame, so what changed since the last one is
   * seen before anything is drawn; one walk up from one node.
   */
  releaseHidden(): void {
    const node = this.focused;
    if (node === null) {
      return;
    }
    if (this.insideHidden(node, node)) {
      this.blur();
    }
  }

  /**
   * Focus-on-press hook: focuses the nearest focusable node at or above
   * the one that was pressed.
   *
   * The walk upward is what the DOM does, and what a container that is
   * one tab stop needs: pressing a tab hits the Text inside it, a table
   * cell hits a Box three levels below the table, and a component whose
   * arrows move a selection is keyboard-dead after a mouse press if the
   * press left focus where it was. Found in a browser, on `Tabs` —
   * clicking a tab selected it and the arrows then did nothing.
   *
   * Nothing focusable above the press leaves focus untouched, as before:
   * pressing the page background is not a request to blur.
   */
  focusOnPress(node: UiNode): void {
    // A press is a press whether or not it lands on something focusable:
    // the person is on the mouse now, and a ring on whatever holds
    // focus should go.
    this.noteInput('pointer');
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      if (isNodeFocusable(current)) {
        this.focus(current, 'pointer');
        return;
      }
    }
  }

  /** Moves focus to the next focusable node, wrapping to the first. */
  focusNext(): boolean {
    return this.moveFocus(1);
  }

  /** Moves focus to the previous focusable node, wrapping to the last. */
  focusPrevious(): boolean {
    return this.moveFocus(-1);
  }

  /**
   * Confines focus to `root` until the matching `popScope`; inside a
   * bound, only for focus inside it (see the class's note).
   *
   * Focus that is outside the new scope moves to its first focusable,
   * so the very next Tab stays inside; a scope with nothing focusable
   * in it drops focus rather than leaving it behind the dialog.
   *
   * Where scopes can be bounded, one whose root is not in the tree yet
   * (a trap taken from the `ref` of a dialog that has just opened) moves
   * nothing until it is, at the frame's `settleScope`: it may turn out
   * to be in a bound that the focus is outside of, and focus taken and
   * given back would be a blur to whatever held it.
   */
  pushScope(root: UiNode): void {
    const scope: FocusScope = { root, restore: this.focused };
    this.scopes.push(scope);
    this.scopeWaits ||= this.boundOf(scope) === undefined;
    this.settleScope();
    this.notifyScope();
  }

  /**
   * Moves focus into the innermost scope when it is outside it, and
   * drops it when the scope has nothing to focus.
   *
   * A scope is usually taken from a `ref`, which fires before the
   * node's children are reconciled — so at that moment a dialog is an
   * empty box and there is nothing in it to focus. The runtime calls
   * this again once the frame's tree is built, which is when a dialog
   * gets its caret. Idempotent: with focus already inside the scope,
   * or no scope at all, it does nothing.
   *
   * **The scope root is the fallback, and it is the whole reason
   * `tabStop` exists.** A scope with no tab stop inside it used to
   * blur, which hands the keyboard to nothing: a `Dialog` whose body
   * is a sentence and a button could not be dismissed with Escape,
   * because Escape had nowhere to be delivered. Falling back to the
   * root fixes that only if the root can hold focus without becoming a
   * stop of its own, or every dialog grows a tab stop that announces
   * nothing. `focusable: true, tabStop: false` on the body is exactly
   * that pair, and the fallback is what makes it worth setting.
   *
   * Blurring is still what happens when the root cannot hold focus
   * either, because a scope that has genuinely nothing to focus is
   * better admitted than faked.
   *
   * The root taken as the fallback at the `ref`, when the scope was
   * still empty, is given up once on the next settle for the first tab
   * stop its children brought, as a browser's modal `<dialog>` opens on
   * its first field: the body stays focused only when it is the one
   * thing to focus. Focus anything else in between and that is kept.
   */
  settleScope(): void {
    this.enterScope();
    if (this.scopeWaits && this.scopes.every(scope => this.boundOf(scope) !== undefined)) {
      this.scopeWaits = false;
      this.notifyScope();
    }
  }

  private enterScope(): void {
    const scope = this.scopeFor(this.focused);
    if (scope !== null && this.fellBackIn === scope && this.focused === scope.root) {
      this.fellBackIn = null;
      this.focusNext();
      return;
    }
    if (scope === null || (this.focused !== null && contains(scope.root, this.focused))) {
      return;
    }
    if (this.focusNext()) {
      return;
    }
    if (this.focus(scope.root)) {
      this.fellBackIn = scope;
    } else {
      this.blur();
    }
  }

  /**
   * Ends the innermost scope and hands focus back to whatever held it
   * when that scope was pushed, when that node is still in the tree
   * and still focusable. Otherwise focus is dropped rather than left
   * on a node the scope was hiding.
   *
   * Given its root, only that scope ends: none, when it has gone already
   * (its subtree removed, which pops it), so a trap released after its
   * content was taken away cannot end the one under it, a submenu's
   * menu's; and one under another is taken out where it is.
   */
  popScope(root?: UiNode): void {
    if (root !== undefined && this.scopes.at(-1)?.root !== root) {
      const at = this.scopes.findIndex(each => each.root === root);
      if (at >= 0) {
        this.scopes.splice(at, 1);
        this.notifyScope();
      }
      return;
    }
    const scope = this.scopes.pop();
    if (scope === undefined) {
      return;
    }
    // A bounded scope gives back only focus it took: none to what held it outside its bound.
    const within = this.boundOf(scope) ?? null;
    const restore =
      scope.restore !== null && (within === null || contains(within, scope.restore)) ? scope.restore : null;
    if (restore !== null && this.isAttached(restore) && this.focus(restore)) {
      this.notifyScope();
      return;
    }
    if (this.focused !== null && contains(scope.root, this.focused)) {
      this.blur();
    }
    this.notifyScope();
  }

  /**
   * Reacts to a subtree leaving the graph.
   *
   * The graph reports the root of a removed subtree after detaching
   * every node in it, so the descendants' parent links are already
   * gone: the test is "is this node still attached", not "was it in
   * that subtree".
   *
   * A scope whose subtree has gone is a trap that ended, so it is
   * popped as though the component had released it and focus returns
   * to the opener — a dialog that unmounts hands the keyboard back
   * without having to sequence its own teardown. Focus lost with the
   * subtree is dropped without a Blur, since the node's listeners were
   * released with it.
   */
  handleNodeRemoved(_node: UiNode): void {
    const hadFocus = this.focused !== null;
    if (this.focused !== null && !this.isAttached(this.focused)) {
      this.focused = null;
    }
    while (this.scopes.length > 0 && !this.isAttached(this.scopes.at(-1)!.root)) {
      this.popScope();
    }
    // One under another left too (a frame's dialog, drawn again): gone without handing focus anywhere.
    for (const scope of this.scopes.filter(each => !this.isAttached(each.root))) {
      this.popScope(scope.root);
    }
    if (hadFocus && this.focused === null) {
      this.notify(null, 'program');
    }
  }

  private moveFocus(delta: number): boolean {
    const focusables = this.collectFocusable();
    if (focusables.length === 0) {
      return false;
    }
    let index = this.focused === null ? -1 : focusables.indexOf(this.focused);
    const from = this.focused === null ? null : this.groupOf(this.focused);
    if (index === -1 && from !== null) {
      // A field of an editing group other than the one standing for it.
      index = focusables.findIndex(node => this.groupOf(node) === from);
    }
    let placed = index !== -1;
    if (!placed && this.focused !== null && contains(this.scopeRoot, this.focused) && this.withinScope(this.focused)) {
      // Focus is on something that is no stop (`tabStop: false`, as a
      // card that takes the keyboard as it opens): Tab goes on from where
      // that is in the page, as a browser's does from `tabindex="-1"`,
      // and not from the page's start.
      const focused = this.focused;
      const before = focusables.filter(node => precedes(node, focused)).length;
      index = delta > 0 ? before - 1 : before;
      placed = true;
    }
    if (!placed) {
      // Nothing focused, or focus sits outside the active scope: move
      // to the first (next) or last (previous).
      index = delta > 0 ? focusables.length - 1 : 0;
    } else if (this.edgeExit !== null && !this.trapped) {
      const beyond = index + delta;
      if (beyond < 0 || beyond >= focusables.length) {
        // Past the last stop (or before the first) of an application
        // that is one part of a page: the page has the next stop, so
        // focus leaves rather than wrapping. A trap still wraps, as a
        // dialog does on any page.
        this.blur();
        this.edgeExit(delta > 0 ? 1 : -1);
        return false;
      }
    }
    let next = focusables[(index + delta + focusables.length) % focusables.length]!;
    const into = this.groupOf(next);
    if (into !== null) {
      // Into a group, at the field the person was last in.
      const entry = this.groupEntries.get(into);
      if (entry !== undefined && this.isAttached(entry) && isNodeTabStop(entry) && this.groupOf(entry) === into) {
        next = entry;
      }
    }
    return this.focus(next, 'keyboard');
  }

  /**
   * The tab stops in document order (parent before children).
   *
   * Tab stops and not every focusable node: a container with
   * `tabStop: false` can hold focus and is not a place the cycle
   * stops, which is what lets a dialog body be the keyboard's home of
   * last resort without becoming a stop of its own.
   */
  /**
   * The tab stops under `within`, or in the active scope, in the order
   * Tab visits them: what a design tool numbers to show a screen's
   * keyboard order.
   */
  tabStops(within?: UiNode): UiNode[] {
    return this.collectFocusable(within);
  }

  private collectFocusable(within: UiNode = this.scopeRoot): UiNode[] {
    const result: UiNode[] = [];
    // An editing group's fields are one stop, where its first field is:
    // a document of two hundred paragraphs is one place to Tab to and one
    // to Tab past, not two hundred. Anything else focusable inside the
    // group (a task's checkbox) keeps its own stop.
    const groups = new Set<UiNode>();
    // What a dialog in here keeps focus from is no stop: `focus` refuses it,
    // so Tab with nothing focused stuck on the page under a bounded dialog.
    // A scope above or beside `within` says nothing of the order in it.
    const confined = this.scopes.some(scope => scope.root !== within && contains(within, scope.root));
    const reaches = (node: UiNode): boolean => {
      const scope = confined ? this.scopeFor(node) : null;
      return scope === null || !contains(within, scope.root) || contains(scope.root, node);
    };
    const visit = (node: UiNode): void => {
      // A hidden or disabled subtree has no stops, as `display: none` and
      // a disabled fieldset have none in a page: a toolbar hidden until
      // something is selected was a run of stops nothing could see.
      if (node.properties.get('visible') === false || withheld(node)) {
        return;
      }
      if (isNodeTabStop(node) && reaches(node)) {
        const group = this.groupOf(node);
        if (group === null) {
          result.push(node);
        } else if (!groups.has(group)) {
          groups.add(group);
          result.push(node);
        }
      }
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child);
      }
    };
    visit(within);
    return result;
  }

  /** Whether an ancestor is hidden or disabled, which takes the node's focus away with it. */
  private insideHidden(node: UiNode, from = node.parent): boolean {
    for (let current = from; current !== null; current = current.parent) {
      if (current.properties.get('visible') === false || withheld(current)) {
        return true;
      }
    }
    return false;
  }

  /** The editing group a field belongs to, by its root, or null for anything that isn't a field of one. */
  private groupOf(node: UiNode): UiNode | null {
    return isEditableNode(node) ? (editingGroupOf(node)?.root ?? null) : null;
  }

  /** Whether the node may hold focus given the active scope, if any. */
  private withinScope(node: UiNode): boolean {
    const scope = this.scopeFor(node);
    return scope === null || contains(scope.root, node);
  }

  /**
   * The innermost scope that confines a node: a bounded one only inside
   * its bound, so a node, or no focus at all, outside it answers to the
   * scope under it. One whose root is not in the tree yet confines none.
   */
  private scopeFor(node: UiNode | null): FocusScope | null {
    for (let at = this.scopes.length - 1; at >= 0; at -= 1) {
      const scope = this.scopes[at]!;
      const within = this.boundOf(scope);
      if (within === undefined) {
        continue;
      }
      if (within === null || (node !== null && contains(within, node))) {
        return scope;
      }
    }
    return null;
  }

  /**
   * The bound above a scope's root, found once the root is in the tree
   * (a trap is taken from a `ref`, which may fire before) and kept, so
   * a scope whose subtree has gone still knows it. Null for a scope of
   * the whole tree, undefined for one whose root is not in it yet.
   */
  private boundOf(scope: FocusScope): UiNode | null | undefined {
    if (scope.within !== undefined) {
      return scope.within;
    }
    if (this.isBound === null) {
      return null;
    }
    for (let at = scope.root.parent; at !== null; at = at.parent) {
      if (this.isBound(at)) {
        return (scope.within = at);
      }
      if (at === this.root) {
        return (scope.within = null);
      }
    }
    return undefined;
  }

  /** Whether the node is still connected to the traversal root. */
  private isAttached(node: UiNode): boolean {
    return contains(this.root, node);
  }
}

/** Whether `a` comes before `b` in document order; a node comes before what is in it. */
function precedes(a: UiNode, b: UiNode): boolean {
  const from = ancestry(a);
  const to = ancestry(b);
  let depth = 0;
  while (depth < from.length && depth < to.length && from[depth] === to[depth]) {
    depth += 1;
  }
  if (depth === from.length || depth === to.length) {
    return from.length < to.length;
  }
  for (let next = from[depth]!.nextSibling; next !== null; next = next.nextSibling) {
    if (next === to[depth]) {
      return true;
    }
  }
  return false;
}

/** A node's ancestors from the root down, and the node itself. */
function ancestry(node: UiNode): UiNode[] {
  const path: UiNode[] = [];
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    path.unshift(at);
  }
  return path;
}

/** Disabled or inert: nothing in it may hold focus. */
function withheld(node: UiNode): boolean {
  return node.properties.get('disabled') === true || node.properties.get('inert') === true;
}
