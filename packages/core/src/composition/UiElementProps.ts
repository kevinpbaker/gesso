import type { Observable } from 'rxjs';
import type { UiModifier } from '../modifiers/UiModifier';
import type { UiTransitionValue } from '../animation/UiTransition';

import type { UiNode } from '../graph/UiNode';
import type {
  UiBeforeInputEvent,
  UiCompositionEvent,
  UiFocusEvent,
  UiKeyboardEvent,
  UiPinchEvent,
  UiPasteEvent,
  UiPointerEvent,
  UiSelectionChangeEvent,
  UiTextChangeEvent,
  UiWheelEvent
} from '../input/UiInputEvent';
import type { UiPropertyName, UiPropertyValues } from '../properties/UiProperty';

/**
 * A prop value that may be supplied once or driven over time.
 *
 * Every element prop is `Reactive`: a plain value is written to the
 * node, an Observable becomes a binding that writes each emission.
 * Cells (`internalState()`, `input()`) are Observables, so they drop straight
 * in.
 */
export type Reactive<T> = T | Observable<T>;

/**
 * Receives the UiNode an element produced, and null when it is removed.
 */
export type UiNodeRef = (node: UiNode | null) => void;

/**
 * The props for a set of registered properties, each `Reactive` and
 * optional. Types come from the registry, so a property's type here
 * is by construction the type the runtime reads.
 */
export type PropsOf<K extends UiPropertyName> = {
  [P in K]?: Reactive<UiPropertyValues[P]>;
};

/**
 * Declarative event handlers, typed by the event each one receives.
 *
 * Gesture events (click, long press, drag, pan) are synthesized from
 * pointer input and carry a pointer event.
 */
export type UiEventProps = {
  onPointerDown?: (event: UiPointerEvent) => void;
  onPointerUp?: (event: UiPointerEvent) => void;
  onPointerMove?: (event: UiPointerEvent) => void;
  onPointerCancel?: (event: UiPointerEvent) => void;
  onPointerEnter?: (event: UiPointerEvent) => void;
  onPointerLeave?: (event: UiPointerEvent) => void;
  onClick?: (event: UiPointerEvent) => void;
  /** A second Click on the same node, within the double-click window. */
  onDoubleClick?: (event: UiPointerEvent) => void;
  onLongPress?: (event: UiPointerEvent) => void;
  onDragStart?: (event: UiPointerEvent) => void;
  onDragMove?: (event: UiPointerEvent) => void;
  onDragEnd?: (event: UiPointerEvent) => void;
  onPanStart?: (event: UiPointerEvent) => void;
  onPanMove?: (event: UiPointerEvent) => void;
  onPanEnd?: (event: UiPointerEvent) => void;
  /** A secondary press or a long press asked for a menu. */
  onContextMenu?: (event: UiPointerEvent) => void;
  onPinchStart?: (event: UiPinchEvent) => void;
  onPinchMove?: (event: UiPinchEvent) => void;
  onPinchEnd?: (event: UiPinchEvent) => void;
  onWheel?: (event: UiWheelEvent) => void;
  onKeyDown?: (event: UiKeyboardEvent) => void;
  onKeyUp?: (event: UiKeyboardEvent) => void;
  onFocus?: (event: UiFocusEvent) => void;
  onBlur?: (event: UiFocusEvent) => void;
  /** An edit is about to reach an editable; preventDefault() rejects it. */
  onBeforeInput?: (event: UiBeforeInputEvent) => void;
  /** An editable's text changed. */
  onInput?: (event: UiTextChangeEvent) => void;
  /**
   * An editable's selection moved, with or without a text change.
   *
   * The caret moves without the text on every arrow key, every click
   * into the text and every select-all, and `onInput` says nothing
   * about any of them. Anything that decorates by caret position — a
   * bracket matched against the one beside it, a hint about the
   * argument being typed — needs this one.
   */
  onSelectionChange?: (event: UiSelectionChangeEvent) => void;
  /**
   * Text from the clipboard, when nothing editable has the caret.
   *
   * `preventDefault()` says it was taken. A paste with a caret in it
   * belongs to the text and never reaches here.
   */
  onPaste?: (event: UiPasteEvent) => void;
  /**
   * An IME opened a composition on a `textInput` surface. Its text
   * arrives as `onCompositionUpdate` and is committed (or abandoned,
   * as empty text) at `onCompositionEnd`.
   */
  onCompositionStart?: (event: UiCompositionEvent) => void;
  /** The composition's text so far, and the caret within it. */
  onCompositionUpdate?: (event: UiCompositionEvent) => void;
  /** The IME committed `text`; empty when the composition was cancelled. */
  onCompositionEnd?: (event: UiCompositionEvent) => void;
};

/** Reconciliation identity and node access; never stored on the node. */
export type IdentityProps = {
  key?: string | number;
  ref?: UiNodeRef;
};

export type BoxModelProps = PropsOf<
  | 'width'
  | 'height'
  | 'minWidth'
  | 'maxWidth'
  | 'minHeight'
  | 'maxHeight'
  | 'padding'
  | 'paddingX'
  | 'paddingY'
  | 'paddingTop'
  | 'paddingRight'
  | 'paddingBottom'
  | 'paddingLeft'
  | 'paddingStart'
  | 'paddingEnd'
  | 'margin'
  | 'marginX'
  | 'marginY'
  | 'marginTop'
  | 'marginRight'
  | 'marginBottom'
  | 'marginLeft'
  | 'marginStart'
  | 'marginEnd'
  | 'aspectRatio'
  | 'baseline'
>;

/** How an element behaves as a child of a Row, Column or ScrollView. */
export type FlexItemProps = PropsOf<
  'flex' | 'flexGrow' | 'flexShrink' | 'flexBasis' | 'selfX' | 'selfY' | 'layoutData'
>;

/** Where an element sits in a Grid. */
export type GridItemProps = PropsOf<'column' | 'columnSpan' | 'row' | 'rowSpan'>;

export type PositionProps = PropsOf<
  | 'position'
  | 'top'
  | 'right'
  | 'bottom'
  | 'left'
  | 'inset'
  | 'zIndex'
  | 'lift'
  | 'liftBoundary'
  | 'anchor'
  | 'anchorPoint'
  | 'anchorRect'
  | 'placement'
  | 'placementFallbacks'
  | 'anchorOffset'
  | 'anchorAlignOffset'
  | 'anchorWidth'
>;

export type PaintProps = PropsOf<
  | 'backgroundColor'
  | 'backgroundGradient'
  | 'borderColor'
  | 'borderWidth'
  | 'borderStyle'
  | 'reserveBorder'
  | 'borderRadius'
  | 'opacity'
  | 'boxShadows'
  | 'backdropBlur'
  // On any element but `paint`, the element and everything in it; on `paint`, its picture (`PaintElementProps`).
  | 'blur'
  | 'grayscale'
  | 'visible'
  | 'transform'
  | 'rasterize'
  | 'holdUnseen'
  | 'keepPicture'
  | 'pictureListener'
  | 'surface'
  | 'surfaceContent'
  | 'surfaceLive'
  | 'pageMotion'
  | 'pageScrollDefault'
  | 'staged'
  | 'surfaceHover'
  | 'surfaceHoverOverlay'
>;

/**
 * Inherited text properties. Legal on any element: set on a container,
 * they cascade to the text below it.
 */
export type TypographyProps = PropsOf<
  | 'color'
  | 'fontFamily'
  | 'fontSize'
  | 'fontWeight'
  | 'lineHeight'
  | 'letterSpacing'
  | 'textAlign'
  | 'textDirection'
  | 'fontStyle'
  | 'fontStretch'
  | 'fontVariant'
  | 'fontVariantNumeric'
  | 'fontKerning'
  | 'textDecoration'
  | 'textDecorationStyle'
  | 'textDecorationColor'
  | 'textShadows'
  | 'lang'
>;

export type InteractionProps = PropsOf<
  | 'cursor'
  | 'scrollSnapAlign'
  | 'pointerEvents'
  | 'touchEmulation'
  | 'focusable'
  | 'tabStop'
  | 'disabled'
  | 'inert'
  | 'hitTestable'
  | 'hitSlop'
  | 'visualState'
  | 'selectable'
  | 'editingGroup'
  | 'textInput'
  | 'overflowAnchor'
>;

/**
 * What the element means, for assistive technology. Legal on any
 * element; a component sets them on the node that *is* the control,
 * not on a wrapper. See `UiSemantics.ts`.
 */
export type SemanticsProps = PropsOf<
  | 'role'
  | 'label'
  | 'description'
  | 'live'
  | 'states'
  | 'valueNow'
  | 'valueMin'
  | 'valueMax'
  | 'valueText'
  | 'posInSet'
  | 'setSize'
  | 'level'
  | 'rowIndex'
  | 'columnIndex'
  | 'rowCount'
  | 'columnCount'
  | 'activeDescendant'
  | 'controls'
  | 'autocomplete'
  | 'orientation'
  | 'agentConfirm'
>;

/** Environment values an element provides to its subtree. */
export type EnvironmentProps = PropsOf<
  | 'theme'
  | 'pointer'
  | 'textScale'
  | 'textStyle'
  | 'contentColor'
  | 'containerSize'
  | 'insets'
  | 'provide'
  | 'fitTextScope'
>;

/**
 * Behaviour attached to an element without wrapping it: hover and
 * press state, a focus ring, a tooltip, drag. See `packages/core/src/modifiers`.
 * The list is static per element — a modifier's own arguments may be
 * Observables, as props are.
 */
export type ModifierProps = {
  modifiers?: readonly UiModifier[];
};

/**
 * How named properties get from one value to the next.
 *
 * A number is a duration in milliseconds; `tween()` and `spring()`
 * build the longer forms. The key names a registered property, and an
 * unknown one throws the way an unknown prop does — but `transition`
 * itself is not a property: nothing in layout, paint, input or the
 * environment reads it, and it is reserved beside `key`, `ref` and
 * `modifiers` for exactly that reason. See `packages/core/src/animation`.
 */
export type TransitionProps = {
  transition?: Partial<Record<UiPropertyName, UiTransitionValue>>;
};

/** Props every element accepts. */
export type CommonProps = IdentityProps &
  UiEventProps &
  BoxModelProps &
  FlexItemProps &
  GridItemProps &
  PositionProps &
  PaintProps &
  TypographyProps &
  InteractionProps &
  SemanticsProps &
  ModifierProps &
  TransitionProps &
  EnvironmentProps;

/**
 * Props of an element that has children.
 *
 * `layout` is here rather than on `BoxProps` alone because a custom
 * layout replaces whatever the container would have done with its
 * children, whichever container it is; see `layout/CustomLayout.ts`.
 */
export type ContainerProps = CommonProps &
  PropsOf<
    | 'overflow'
    | 'scrollbars'
    | 'scrollX'
    | 'scrollY'
    | 'scrollWith'
    | 'scrollWithAxis'
    | 'scrollBehavior'
    | 'overscrollBehavior'
    | 'scrollSnapType'
    | 'layout'
  >;

/** Props of a flex container: Row, Column, ScrollView. */
export type FlexContainerProps = ContainerProps &
  PropsOf<'gap' | 'rowGap' | 'columnGap' | 'x' | 'y' | 'flexWrap' | 'alignContent' | 'direction'>;

/**
 * The text an element draws and how it wraps.
 *
 * `spans` is `text` in runs: set one or the other, never both. The
 * runs' texts concatenated are the paragraph, so everything that reads
 * a paragraph by offset reads either the same way.
 */
export type TextContentProps = PropsOf<
  | 'text'
  | 'spans'
  | 'textWrap'
  | 'maxLines'
  | 'textOverflow'
  | 'fitText'
  | 'wordSpacing'
  | 'tabSize'
  | 'hyphens'
  | 'verticalAlign'
  | 'selectionColor'
  | 'matchColor'
>;

export type TextProps = CommonProps & TextContentProps;

/**
 * Text the user types into. `value` sets the text; `onInput` reports
 * every change; `multiline` lets Enter insert a newline. A field that
 * is not `multiline` keeps its text and its placeholder on one line and
 * scrolls sideways, as an HTML input does; a multiline one wraps. An
 * explicit `textWrap` wins over either.
 *
 * `spans` styles that text in runs, and here it means something
 * narrower than it does on a `Text`: an editable's paragraph is the
 * model's, so the runs describe the text rather than supplying it.
 * Their concatenation has to equal `value`, and when it does not the
 * text is drawn unstyled — every offset the editor works in is an
 * offset into the model's string, and runs describing a different one
 * would put the glyphs where the caret does not agree with them.
 */
export type EditableTextProps = CommonProps &
  PropsOf<
    | 'value'
    | 'spans'
    | 'placeholder'
    | 'multiline'
    | 'readOnly'
    | 'secret'
    | 'inputMode'
    | 'spellCheck'
    | 'textWrap'
    | 'tabSize'
    | 'verticalAlign'
    | 'caretColor'
    | 'selectionColor'
    | 'placeholderColor'
  >;

/**
 * A Box stacks its children in one content box, aligned by `x` / `y`,
 * and may draw an image behind them.
 */
export type BoxProps = ContainerProps & PropsOf<'x' | 'y' | 'image' | 'objectFit' | 'objectPosition'>;

export type StackProps = BoxProps;

/**
 * A Paint element draws itself, through a `paint` function or a static
 * `path`, and is otherwise a Box: a box model, a background, a border,
 * children stacked in its content box.
 *
 * `clipPath` and `blur` shape what it drew. See
 * `rendering/PaintSurface.ts` for the drawing vocabulary.
 */
export type PaintElementProps = BoxProps & PropsOf<'paint' | 'path' | 'clipPath' | 'blur'>;

/** A Button is a Box that also draws `text` when it has no children. */
export type ButtonProps = BoxProps & TextContentProps;

export type RowProps = FlexContainerProps;

export type ColumnProps = FlexContainerProps;

export type ScrollViewProps = FlexContainerProps & {
  /**
   * Scrolled by the page on its own frame rather than by the render
   * worker; see `ScrollView`. Unset, the nearest `pageScrollDefault`
   * above decides, else `pageScrollByDefault` (on). Canvas2D in a render
   * worker only: elsewhere it scrolls as any other.
   */
  readonly pageScroll?: boolean;
};

export type GridProps = ContainerProps &
  PropsOf<
    | 'columns'
    | 'subgrid'
    | 'rows'
    | 'autoColumns'
    | 'autoRows'
    | 'autoFlow'
    | 'gap'
    | 'rowGap'
    | 'columnGap'
    | 'x'
    | 'y'
    | 'justifyContent'
    | 'alignContent'
  >;
