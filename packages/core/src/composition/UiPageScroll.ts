import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import type { UiElement } from './UiElement';
import { createElement } from './UiFactory';
import type { UiProps } from './UiProps';

/**
 * A `ScrollView` the page scrolls, on its own frame, rather than the
 * render worker.
 *
 * The builder decides it as it builds the view, from the view's own
 * `pageScroll`, else the nearest `pageScrollDefault` above it, else
 * `pageScrollByDefault` (on unless turned off). The view becomes a
 * `surface`, and its children go in a row or column that is its
 * `surfaceContent`. That box is the builder's, not the application's:
 * every walk that shows the tree (the devtools tree, `nodesAt`, a
 * node's report and its source) skips it, so the view's children are
 * seen directly under the view (`isImplicitNode`, `shownParent`,
 * `shownChildren`).
 */

/** Marks a `ScrollView` element that the builder may give to the page. Lazy lists and sheets make theirs without it. */
const PAGE_SCROLLABLE = Symbol('gesso.pageScrollable');

/** The `surfaceContent` boxes the builder made for a page scroll, by element and then by node. */
const implicitElements = new WeakSet<UiElement>();
const implicitNodes = new WeakSet<UiNode>();

let pageScrollDefault = true;

/**
 * Makes `pageScroll` the default, or no longer, for every scroll view
 * built after it whose own `pageScroll` and whose ancestors'
 * `pageScrollDefault` say nothing. On by default. A view the page
 * cannot scroll falls back to the render worker on its own
 * (`ScrollSurfaces`).
 */
export function pageScrollByDefault(on: boolean): void {
  pageScrollDefault = on;
}

/** Whether a view that says nothing itself, with nothing above it that does, is page scrolled. */
export function pageScrollIsDefault(): boolean {
  return pageScrollDefault;
}

/** Marks a `ScrollView` element as one the builder may page scroll. The `ScrollView` factory does. */
export function pageScrollable(props: UiProps): UiProps {
  return { ...props, [PAGE_SCROLLABLE]: true } as UiProps;
}

/** Whether the builder decides `pageScroll` for this element. */
export function isPageScrollable(element: UiElement): boolean {
  return element.type === UiNodeType.ScrollView && (element.props as Record<symbol, unknown>)[PAGE_SCROLLABLE] === true;
}

/**
 * The element the builder builds for a page-scrollable view: as it was
 * written with `pageScroll` taken off, or, when `on`, a `surface` whose
 * one child is the `surfaceContent` box that holds its children.
 */
export function pageScrollElement(element: UiElement, on: boolean): UiElement {
  const { pageScroll: _decided, ...rest } = element.props as UiProps & { pageScroll?: boolean };
  if (!on) {
    return { ...element, props: rest as UiProps };
  }
  const view: Record<string, unknown> = { surface: true, ...rest };
  const content: Record<string, unknown> = { surfaceContent: true };
  for (const name of PAGE_SCROLL_CONTENT_PROPS) {
    if (name in view) {
      content[name] = view[name];
      if (name !== 'direction') {
        delete view[name];
      }
    }
  }
  // Its direction stays on the view too, which scrolls along it: the content is as long as its rows that way.
  const across = typeof view['direction'] === 'string' && /^(row|horizontal)/.test(view['direction']);
  const box = createElement(across ? UiNodeType.Row : UiNodeType.Column, content as UiProps, element.children);
  implicitElements.add(box);
  return { ...element, props: view as UiProps, children: [box] };
}

/** Called by the builder for each node it creates: one made from a page scroll's content box is implicit. */
export function noteImplicitNode(node: UiNode, element: UiElement): void {
  if (implicitElements.has(element)) {
    implicitNodes.add(node);
  }
}

/** Whether the builder made this node, not the application: a page scroll's `surfaceContent` box. */
export function isImplicitNode(node: UiNode): boolean {
  return implicitNodes.has(node);
}

/** The node's parent as the application wrote it: past a page scroll's content box, to the view. */
export function shownParent(node: UiNode): UiNode | null {
  let parent = node.parent;
  while (parent !== null && implicitNodes.has(parent)) {
    parent = parent.parent;
  }
  return parent;
}

/** The node's children as the application wrote them: a page scroll's content box gives its own in its place. */
export function shownChildren(node: UiNode): UiNode[] {
  const children: UiNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    if (implicitNodes.has(child)) {
      children.push(...shownChildren(child));
    } else {
      children.push(child);
    }
  }
  return children;
}

/**
 * What of a `pageScroll` view arranges its children, and so goes on the
 * box that holds them: the content's box is at the view's top left, or
 * the page's camera and the view's offset would not be one.
 */
const PAGE_SCROLL_CONTENT_PROPS = [
  'direction',
  'gap',
  'rowGap',
  'columnGap',
  'x',
  'y',
  'flexWrap',
  'alignContent',
  'padding',
  'paddingX',
  'paddingY',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'paddingStart',
  'paddingEnd'
] as const;
