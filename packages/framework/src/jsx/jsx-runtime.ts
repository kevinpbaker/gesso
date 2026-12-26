import type { Observable } from 'rxjs';

import {
  type BoxProps,
  type ButtonProps,
  type ColumnProps,
  type EditableTextProps,
  type GridProps,
  type PaintElementProps,
  type RowProps,
  type ScrollViewProps,
  type StackProps,
  type TextProps,
  type ComponentLikeElement,
  type UiChild,
  type UiElement,
  type UiProps,
  type UiSourceLocation,
  Box,
  Button,
  Column,
  EditableText,
  Grid,
  Paint,
  Row,
  ScrollView,
  Stack,
  Text,
  UiNodeType
} from 'gesso-core';
import { isObservable } from 'gesso-core/internal';
import type { Component } from '../Component';
import type { InputCell } from '../Input';
import { createComponent } from '../createComponent';
import { Each } from '../each';
import { Show } from '../show';
import type { ClassComponent, ComponentContext, ComponentProps, ComponentType } from '../FunctionComponent';

/**
 * The JSX runtime: `<row gap={8}>…</row>` compiles to
 * `jsx('row', { gap: 8, children: … })`, which calls `createElement`;
 * `<Counter label="x" />` calls `createComponent`. There is no virtual
 * DOM and nothing is diffed here — the output is the same UiElement /
 * ComponentElement the factory API produces, so JSX costs nothing at
 * runtime and the two surfaces can be mixed freely.
 *
 * Enabled per project with
 *
 *   "jsx": "react-jsx", "jsxImportSource": "gesso"
 *
 * in tsconfig (the repository maps `gesso/jsx-runtime` to this file).
 *
 * Intrinsic tags are the element factories in lowercase: `text`,
 * `editabletext`, `button`, `box`, `stack`, `row`, `column`,
 * `scrollview`, `grid`, `paint`.
 * A `text` or `button` with a string (or Observable string) child
 * takes it as its `text` prop. A `paint` is a box the application
 * draws into, through its `paint` or `path` prop; its children stack
 * over the picture. See `rendering/PaintSurface.ts`.
 */

/** What may appear between tags: children, or nothing (for conditionals). */
export type JsxChild = UiChild | string | number | boolean | null | undefined;
export type JsxChildren = JsxChild | readonly JsxChildren[];

type WithChildren<P, C = JsxChildren> = P & { children?: C };

/** A text child: a string, or an Observable of one. */
type TextChildren = string | number | Observable<string | number>;

const INTRINSIC_TYPES = {
  text: UiNodeType.Text,
  editabletext: UiNodeType.EditableText,
  button: UiNodeType.Button,
  box: UiNodeType.Box,
  stack: UiNodeType.Box,
  row: UiNodeType.Row,
  column: UiNodeType.Column,
  scrollview: UiNodeType.ScrollView,
  grid: UiNodeType.Grid,
  paint: UiNodeType.Paint
} as const satisfies Record<string, UiNodeType>;

export type IntrinsicTag = keyof typeof INTRINSIC_TYPES;

export namespace JSX {
  export type Element = UiElement | ComponentLikeElement;

  /** Anything a tag may name. */
  export type ElementType = IntrinsicTag | ComponentType;

  /** A class usable as a tag; `Component` satisfies it. */
  export interface ElementClass {
    render(): UiChild;
  }

  /** `key` is accepted on every tag and is never a prop. */
  export interface IntrinsicAttributes {
    key?: string | number;
  }

  export interface ElementChildrenAttribute {
    children: {};
  }

  export interface IntrinsicElements {
    text: WithChildren<TextProps, TextChildren>;
    /** Editable text; takes no children — its text is `value`. */
    editabletext: EditableTextProps & { children?: never };
    button: WithChildren<ButtonProps, JsxChildren | TextChildren>;
    box: WithChildren<BoxProps>;
    stack: WithChildren<StackProps>;
    row: WithChildren<RowProps>;
    column: WithChildren<ColumnProps>;
    scrollview: WithChildren<ScrollViewProps>;
    grid: WithChildren<GridProps>;
    /** A box the application draws into; see `PaintSurface`. */
    paint: WithChildren<PaintElementProps>;
  }

  /**
   * The attributes a component tag takes: computed from the component
   * itself — a class's `input()` fields or a function's `Inputs<P>`
   * parameter — exactly as `createComponent` types them.
   *
   * TypeScript consults this for intrinsic tags too, handing them in
   * as a synthetic `(props: IntrinsicElements[tag]) => Element`
   * signature. That looks like a functional component, so the check
   * is on the parameter: only a record of input cells is one. Anything
   * else keeps `P`, the attributes TypeScript already found.
   *
   * A generic component's type argument written in the tag
   * (`<MenuBar<Command> />`) does not reach here: TypeScript passes the
   * uninstantiated component, so its parameter is `unknown`. Name the
   * instantiation first (`const CommandBar = MenuBar<Command>`) and use
   * that tag.
   */
  export type LibraryManagedAttributes<C, P> = C extends ClassComponent
    ? ComponentProps<C>
    : C extends (props: infer I, ...rest: any[]) => UiChild
      ? unknown extends I
        ? ComponentProps<C>
        : I extends Record<string, InputCell<any>>
          ? ComponentProps<C>
          : P
      : P;
}

type JsxProps = Record<string, unknown> & { children?: JsxChildren };

/**
 * Creates one element. `key` arrives separately, as the compiler
 * passes it; `children` arrives inside props.
 */
export function jsx(type: JSX.ElementType, props: JsxProps | null, key?: string | number): JSX.Element {
  const { children, ...rest } = props ?? {};
  if (typeof type === 'string') {
    return intrinsic(type, rest, children, key);
  }
  if (typeof type !== 'function') {
    throw new Error(`JSX tag must be an intrinsic name or a component, got ${describe(type)}.`);
  }
  if (type === (Each as unknown as JSX.ElementType) || type === (Show as unknown as JSX.ElementType)) {
    // The two structural tags. Neither mounts a component: each one
    // returns the observable list of children its parent binds, so
    // `<Show>` really does add no node and `<Each>` adds no anchor
    // beyond the one an observable child already has. They take a
    // function as their child, which is the other reason they cannot
    // go through `componentProps` below.
    return (type as unknown as (props: JsxProps) => JSX.Element)({ ...props });
  }
  return createComponent(
    type as ClassComponent,
    componentProps(type, rest, children) as ComponentProps<ClassComponent>,
    key
  );
}

/**
 * A component's props, with any JSX children folded in as `children`.
 *
 * This used to throw: components took inputs, not children, and the
 * message said to pass them as a prop instead. The advice did not
 * work. `<Card children={x} />` and `<Card>{x}</Card>` compile to the
 * same `jsx(Card, { children: x })`, so the runtime cannot tell them
 * apart and rejected both, which left every component in the library
 * that takes its content as `children` (`Card`, `Tabs`, `Toolbar`,
 * `Accordion`) unusable as a JSX tag. Since the documentation and the
 * examples are JSX, that is most of the component library.
 *
 * It is also inconsistent: no other prop is checked here. A misspelled
 * or wrongly typed prop is a compile error, and `children` already is
 * one too, because `JSX.ElementChildrenAttribute` maps nested children
 * onto the `children` prop and `LibraryManagedAttributes` types it
 * from the component. A component that does not declare `children`
 * therefore cannot be given any.
 *
 * The one rule left is arity. A component's `children` is a `UiChild`,
 * which is one child and not a list, so several children have to be
 * wrapped in a container tag. That is said here rather than left to
 * become a confusing type error at the call site.
 */
function componentProps(
  type: JSX.ElementType,
  props: Record<string, unknown>,
  children: JsxChildren
): Record<string, unknown> {
  if (children === undefined) {
    return props;
  }
  const list = flattenChildren(children);
  if (list.length === 0) {
    return props;
  }
  if (list.length > 1) {
    throw new Error(
      `Component '${componentName(type)}' was given ${list.length} children. ` +
        `A component takes one child, so wrap them in a container tag: <${componentName(type)}><column>…</column></${componentName(type)}>.`
    );
  }
  return { ...props, children: list[0] };
}

function componentName(type: JSX.ElementType): string {
  return typeof type === 'function' ? ((type as { name?: string }).name ?? 'anonymous') : String(type);
}

/** The compiler's variant for static child lists; identical here. */
export const jsxs = jsx;

/**
 * Development-mode entry (`jsxDEV`), used by Vite in dev. The compiler
 * passes where the tag was written, and the element keeps it, so the
 * inspector and an editor can go from a node on screen back to its
 * line; see `UiSourceLocation`. The last argument, `this` at the call
 * site, is not needed.
 */
export function jsxDEV(
  type: JSX.ElementType,
  props: JsxProps | null,
  key?: string | number,
  _isStaticChildren?: boolean,
  source?: UiSourceLocation
): JSX.Element {
  const element = jsx(type, props, key);
  // `<Each>` and `<Show>` give back the observable their parent binds,
  // which is not an element and has nowhere to keep a location.
  if (source === undefined || isObservable(element)) {
    return element;
  }
  return { ...element, source };
}

/**
 * What a compiler calls for a tag whose `key` comes after a spread,
 * `<Card {...card} key={card.id} />`: the classic form, with the key and
 * (in development) `__source` among the props and the children after
 * them. The automatic runtime cannot tell such a key from one the spread
 * held, so oxc, Babel and TypeScript alike fall back to it and import
 * it from the package itself (`gesso-framework`), not from
 * `/jsx-runtime`. Without it the module failed to load, naming nothing
 * but a missing export.
 *
 * The same element `jsx` makes: the key taken out, the children folded
 * in, and the source kept as `jsxDEV` keeps it. Not `gesso-core`'s
 * `createElement`, which builds a node of a type from props and a list.
 */
export function createElement(
  type: JSX.ElementType,
  props: (JsxProps & { key?: string | number; __source?: UiSourceLocation; __self?: unknown }) | null,
  ...children: JsxChildren[]
): JSX.Element {
  const { key, __source: source, __self: _self, ...rest } = props ?? {};
  const given = children.length === 0 ? {} : { children: children.length === 1 ? children[0] : children };
  return jsxDEV(type, { ...rest, ...given } as JsxProps, key, children.length > 1, source);
}

/**
 * `<>…</>` has no node to become. Children of a fragment are spliced
 * into the parent, so it can only be used where a list of children is
 * accepted — which is every container tag.
 */
export function Fragment(_props: { children?: JsxChildren }): never {
  throw new Error('JSX fragments are not supported: return a list of elements, or wrap them in a container tag.');
}

/**
 * The element factories, by tag.
 *
 * JSX calls these rather than `createElement`, so an intrinsic tag and
 * the factory of the same name are the same code path and cannot
 * diverge. They already had: `Button()` injects `BUTTON_INTERACTION`,
 * so every button made with the factory shows hover and press, and a
 * `<button>` made here went straight to `createElement` and showed
 * neither. Nothing caught it, because nothing reads `visualState` yet.
 */
const INTRINSIC_FACTORIES = {
  text: Text,
  editabletext: EditableText,
  button: Button,
  box: Box,
  stack: Stack,
  row: Row,
  column: Column,
  scrollview: ScrollView,
  grid: Grid,
  paint: Paint
} as const satisfies Record<IntrinsicTag, unknown>;

/** Every factory, seen as the one shape this file calls them with. */
type ElementFactory = (props: UiProps, ...children: UiChild[]) => UiElement;

function intrinsic(
  tag: string,
  props: Record<string, unknown>,
  children: JsxChildren,
  key?: string | number
): UiElement {
  const type = (INTRINSIC_TYPES as Record<string, UiNodeType | undefined>)[tag];
  const factory = (INTRINSIC_FACTORIES as Record<string, ElementFactory | undefined>)[tag];
  if (type === undefined || factory === undefined) {
    throw new Error(
      `Unknown JSX tag '${tag}'. Intrinsic tags are ${Object.keys(INTRINSIC_TYPES)
        .map(name => `'${name}'`)
        .join(', ')}.`
    );
  }
  const elementProps: UiProps = key !== undefined ? { ...props, key } : props;
  if ((type === UiNodeType.Text || type === UiNodeType.Button) && isTextChild(children)) {
    if (elementProps.text !== undefined) {
      throw new Error(`<${tag}> has both a text prop and a text child; use one.`);
    }
    return factory({ ...elementProps, text: typeof children === 'number' ? String(children) : children });
  }
  return factory(elementProps, ...flattenChildren(children));
}

/**
 * Inside <text> and <button> a single string, number or Observable
 * child is the label. An Observable cannot be told apart from an
 * observable child list at runtime, so the rule is by tag: these two
 * take it as text, and a button whose children are observable elements
 * wraps them in a container tag.
 */
function isTextChild(value: JsxChildren | TextChildren): value is TextChildren {
  return typeof value === 'string' || typeof value === 'number' || isObservableValue(value);
}

function isObservableValue(value: unknown): value is Observable<unknown> {
  return typeof value === 'object' && value !== null && typeof (value as Observable<unknown>).subscribe === 'function';
}

/**
 * Nested arrays are flattened and `null`, `undefined` and booleans are
 * dropped, so `{cond && <text/>}` and `{items.map(…)}` both work. So is
 * a string of white space only: JSX keeps the space between two things
 * on one line (`<x /> {…}`, a comment after an element) as a child, and
 * CSS draws no white space between a flex container's items, so neither
 * does a container here. Any other string is an error: words go in a
 * <text>.
 */
function flattenChildren(children: JsxChildren, out: UiChild[] = []): UiChild[] {
  if (children === null || children === undefined || typeof children === 'boolean') {
    return out;
  }
  if (Array.isArray(children)) {
    for (const child of children as readonly JsxChildren[]) {
      flattenChildren(child, out);
    }
    return out;
  }
  if (typeof children === 'string' && children.trim() === '') {
    return out;
  }
  if (typeof children === 'string' || typeof children === 'number') {
    throw new Error(
      `A bare string child ('${String(children)}') is only allowed inside <text> or <button>. Wrap it: <text>{…}</text>.`
    );
  }
  out.push(children as UiChild);
  return out;
}

function describe(value: unknown): string {
  return value === null ? 'null' : typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

export type { Component, ComponentContext };
