import type { UiNode } from 'gesso-core';
import type { UiFindController } from 'gesso-core/internal';
import { internalState } from '../InternalState';

/**
 * Matches an application finds in its own data rather than in the node
 * tree: rows a lazy list has not built, text in fields, a document
 * bigger than the screen. Registered with `FindService.setSource`, it
 * takes over the searching while the session, its shortcut, the bar
 * and the counter stay the framework's.
 *
 * Matches are numbered from 0 in the order stepping goes through them.
 * What a match looks like (a highlight, a selection) is the source's to
 * draw, since the text may not be a node yet.
 */
export interface FindSource {
  /** Runs a query over the data and answers how many matches it has. An empty query is never passed. */
  search(query: string, options: { readonly matchCase: boolean }): number;
  /** Shows the match at `index`: scrolls it into view and marks it as the active one. */
  activate(index: number): void;
  /** The session ended or the query emptied: drop every highlight. */
  clear(): void;
  /**
   * Replaces the match at `index` and answers how many matches there are
   * now. Without it, the bar offers no replace.
   */
  replace?(index: number, replacement: string): number;
  /** Replaces every match and answers how many it replaced. */
  replaceAll?(replacement: string): number;
}
/**
 * The find session, as a store components can inject.
 *
 * `UiFindController` does the searching, but it lives in the runtime
 * and a component cannot reach it — components reach the world through
 * stores, as they do for the clipboard (`ShellService`) and overlays.
 * This is the reactive face of it: cells a find bar binds to, actions
 * it dispatches.
 *
 * The bar itself is the app's. The framework knows only that a session
 * is open, which is what makes Ctrl/Cmd+F and Escape mean find; what a
 * find bar looks like is a component, and belongs to F3.
 *
 * The controller searches the node tree. An application whose text is
 * mostly not nodes (a lazy list of fifty thousand rows) registers a
 * `FindSource` instead, and this service then asks it, not the tree.
 * A source that can replace makes the session offer replace as well.
 */
export class FindService {
  /** Whether a find session is running; a bar shows itself for this. */
  readonly open = internalState(false);
  /** The query the matches are for. */
  readonly query = internalState('');
  readonly matchCount = internalState(0);
  /** Which match is active, 1-based for display, or 0 when there is none. */
  readonly activeMatch = internalState(0);
  /**
   * Whether a find bar's field is mounted, so Ctrl/Cmd+F has somewhere
   * to go. The runtime tells the shell, which takes the shortcut from
   * the browser only while this holds.
   */
  readonly hasBar = internalState(false);
  /** Whether case has to match; the bar's toggle sets it. */
  readonly matchCase = internalState(false);
  /** Whether the registered source can replace, so a bar offers it. */
  readonly canReplace = internalState(false);
  /** Whether the bar shows its replace field: opened with `openReplace`, or by the bar's toggle. */
  readonly replacing = internalState(false);
  /** How many matches the last replace replaced, for a bar to say; null until one did, and again once the query changes. */
  readonly replaced = internalState<number | null>(null);

  private source: FindSource | null = null;

  private controller: UiFindController | null = null;
  private detach: (() => void) | null = null;
  /**
   * The query field, kept here as well as on the controller: the app's
   * tree is built — and its refs fire — before the runtime installs the
   * controller, so the node has to wait for one.
   */
  private field: UiNode | null = null;

  /** Installed by the runtime; without one every action is a no-op. */
  setController(controller: UiFindController | null): void {
    this.detach?.();
    this.detach = null;
    this.controller = controller;
    if (controller === null) {
      return;
    }
    this.detach = controller.onChange(() => this.sync(controller));
    controller.setField(this.field);
    this.sync(controller);
  }

  /**
   * Registers the bar's query field, so opening a session puts the
   * caret in it. Pass it as the field's `ref`; null when it unmounts.
   */
  setField(node: UiNode | null): void {
    this.field = node;
    this.controller?.setField(node);
    if (this.hasBar.value !== (node !== null)) {
      this.hasBar.value = node !== null;
    }
  }

  /**
   * Searches the application's data instead of the node tree, until the
   * function this returns is called (or another source is set). A
   * session already running searches again in the new source.
   */
  setSource(source: FindSource | null): () => void {
    this.source?.clear();
    this.source = source;
    this.canReplace.value = source?.replace !== undefined;
    if (source !== null && this.query.value !== '') this.searchSource(this.query.value, 0);
    return () => {
      if (this.source === source) this.setSource(null);
    };
  }

  /** Starts a session. The app shows its bar; the field takes the caret. */
  openFind(): void {
    this.controller?.open();
  }

  /** Starts a session with the replace field showing, when the source can replace. */
  openReplace(): void {
    this.replacing.value = this.canReplace.value;
    this.controller?.open();
  }

  /** Ends the session and drops the highlights. */
  close(): void {
    this.controller?.close();
    // A session that only ever searched a source has no query on the controller, which then does nothing.
    if (this.source !== null) this.end();
  }

  /** Searches for `query`, activating its first match. `matchCase` defaults to the session's. */
  search(query: string, matchCase = this.matchCase.value): void {
    this.replaced.value = null;
    if (matchCase !== this.matchCase.value) this.matchCase.value = matchCase;
    if (this.source === null) {
      this.controller?.search(query, { matchCase });
      return;
    }
    this.query.value = query;
    this.searchSource(query, 0);
  }

  /** Whether case has to match, searching again with the change. */
  setMatchCase(matchCase: boolean): void {
    this.search(this.query.value, matchCase);
  }

  /** Shows or hides the replace field, when the source can replace. */
  setReplacing(replacing: boolean): void {
    this.replacing.value = replacing && this.canReplace.value;
  }

  /** Moves to the next match, wrapping around. */
  next(): void {
    if (this.source === null) this.controller?.next();
    else this.step(1);
  }

  /** Moves to the previous match, wrapping around. */
  previous(): void {
    if (this.source === null) this.controller?.previous();
    else this.step(-1);
  }

  /** Replaces the active match and moves to the one after it. Only with a source that replaces. */
  replace(replacement: string): void {
    const source = this.source;
    const active = this.activeMatch.value - 1;
    if (source?.replace === undefined || active < 0) return;
    const count = source.replace(active, replacement);
    this.matchCount.value = count;
    // What was the next match now has the replaced one's number.
    const next = count === 0 ? -1 : active % count;
    this.activeMatch.value = next + 1;
    if (next >= 0) source.activate(next);
    this.replaced.value = 1;
  }

  /** Replaces every match, and answers how many. Only with a source that replaces. */
  replaceAll(replacement: string): number {
    const source = this.source;
    if (source?.replaceAll === undefined || this.query.value === '') return 0;
    const n = source.replaceAll(replacement);
    this.searchSource(this.query.value, 0);
    this.replaced.value = n;
    return n;
  }

  /**
   * Re-runs the current query because the content changed under it.
   * An app that edits text while a find is open calls this.
   */
  refresh(): void {
    if (this.source === null) this.controller?.refresh();
    else if (this.query.value !== '') this.searchSource(this.query.value, this.activeMatch.value - 1);
  }

  /** Searches the source, keeping the active match where it was when there still is one there. */
  private searchSource(query: string, keep: number): void {
    const source = this.source!;
    if (query === '') {
      source.clear();
      this.matchCount.value = 0;
      this.activeMatch.value = 0;
      return;
    }
    const count = source.search(query, { matchCase: this.matchCase.value });
    const active = count === 0 ? -1 : Math.min(Math.max(keep, 0), count - 1);
    this.matchCount.value = count;
    this.activeMatch.value = active + 1;
    if (active >= 0) source.activate(active);
  }

  private step(direction: 1 | -1): void {
    const count = this.matchCount.value;
    if (count === 0 || this.source === null) return;
    const from = this.activeMatch.value - 1;
    const next = from < 0 ? (direction > 0 ? 0 : count - 1) : (from + direction + count) % count;
    this.activeMatch.value = next + 1;
    this.source.activate(next);
  }

  /** The session ended: a source drops its highlights, and the query and the counts go. */
  private end(): void {
    this.source?.clear();
    this.query.value = '';
    this.matchCount.value = 0;
    this.activeMatch.value = 0;
    this.replacing.value = false;
    this.replaced.value = null;
  }

  private sync(controller: UiFindController): void {
    const wasOpen = this.open.value;
    this.open.value = controller.isOpen;
    if (this.source !== null) {
      // The controller holds the session; the source holds the matches.
      if (wasOpen && !controller.isOpen) this.end();
      return;
    }
    if (!controller.isOpen) this.replacing.value = false;
    this.query.value = controller.query;
    this.matchCount.value = controller.matchCount;
    this.activeMatch.value = controller.activeIndex + 1;
  }
}
