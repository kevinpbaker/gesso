import type { UiPointer } from './UiPointer';
import { textScaleKey } from './UiTextScale';
import { createEnvironmentKey } from './UiEnvironmentKey';
import type { UiTheme } from './UiTheme';
import type { UiTextStyle } from '../properties/UiTextStyle';
import type { UiColor } from '../properties/UiColor';
import { lightTheme, themesEqual } from './UiTheme';
import { defaultTextStyle, textStylesEqual } from '../properties/UiTextStyle';
import { UiBasicColors, colorValuesEqual, colorsEqual } from '../properties/UiColor';
import type { UiColorValue, UiTextDirection } from '../properties/UiPropertyValues';
import type { UiContainerSize } from './UiContainerSize';
import { unknownContainerSize } from './UiContainerSize';
import type { UiInsetSource } from './UiInsets';
import { UiInsetRegistry } from './UiInsets';
import type { UiClock } from '../animation/UiClock';
import { defaultMotion, type UiMotion } from './UiMotion';
import { devicesEqual, platformDevice, type UiDevice } from './UiDevice';

/**
 * Built-in environment keys.
 *
 * These are the scoped values that nodes can provide and
 * descendants can resolve. Additional keys can be defined anywhere
 * by calling createEnvironmentKey().
 */
export const UiEnvironmentKeys = {
  theme: createEnvironmentKey<UiTheme>({
    name: 'theme',
    defaultValue: lightTheme,
    compare: themesEqual
  }),

  textStyle: createEnvironmentKey<UiTextStyle>({
    name: 'textStyle',
    defaultValue: defaultTextStyle,
    compare: textStylesEqual
  }),

  /**
   * The text colour a subtree inherits: the `color` of the nearest
   * ancestor that set one, or the colour of the nearest `textStyle`,
   * whichever is closer.
   *
   * Its own key rather than a field of `textStyle`, because what an
   * ancestor sets is often a palette name, and a name has to travel
   * down unresolved: it is looked up against the theme where it is
   * painted, so `color="text"` beside a `theme` means that theme's
   * text, and a card under it that provides another theme gets that
   * theme's. A `UiTextStyle` holds a resolved `UiColor`, which would
   * have fixed the name to whichever theme was in scope where it was
   * written.
   *
   * With nothing set above it, the theme's `text`: the palette name,
   * not the colour, so plain text under a dark theme is that theme's
   * light text. It was the default style's near-black, the light
   * theme's text resolved once, and a `<text>` with no `color` and no
   * `textStyle` in a dark app or a dialog drew near-black on dark.
   */
  color: createEnvironmentKey<UiColorValue>({
    name: 'color',
    defaultValue: 'text',
    compare: colorValuesEqual
  }),

  /**
   * The reading direction an ancestor set itself, with `textDirection`,
   * or none.
   *
   * Its own key because a type role is a size and a weight, not a
   * reading direction: a label naming `bodySmall` inside a box that
   * reads right to left keeps reading right to left, as `font` in CSS
   * leaves `direction` alone. A role still brings its own direction
   * where nothing above set one, which is how a theme whose roles all
   * read right to left mirrors a page from its root.
   */
  textDirection: createEnvironmentKey<UiTextDirection | undefined>({
    name: 'textDirection',
    defaultValue: undefined,
    compare: (a, b) => a === b
  }),

  contentColor: createEnvironmentKey<UiColor>({
    name: 'contentColor',
    defaultValue: UiBasicColors.black,
    compare: colorsEqual
  }),

  /**
   * How much room the nearest container that declared itself one has,
   * as it changes. Provided by `Responsive` and by the
   * `containerSize` property; see `UiContainerSize`.
   */
  /**
   * What the person points with here: the device's, as the runtime
   * reads it (CSS's `pointer` feature), or what an ancestor said with
   * `pointer`. A theme provided under `coarse` is turned for it
   * (`withPointer`). See `UiPointer`.
   */
  pointer: createEnvironmentKey<UiPointer>({
    name: 'pointer',
    defaultValue: 'fine'
  }),

  /** How much larger than written text is drawn; see `UiTextScale.ts`. */
  textScale: textScaleKey,

  containerSize: createEnvironmentKey<UiContainerSize>({
    name: 'containerSize',
    defaultValue: unknownContainerSize
  }),

  /**
   * How big the whole screen is, as it changes: the runtime's surface,
   * or the frame a host draws a screen in. Provided at the root by the
   * runtime, so a component reads it with no `Responsive` above it,
   * which `containerSize` cannot give it: that is the nearest declared
   * container, and zero where there is none.
   *
   * A source, as `containerSize` is and for the same reason. A host
   * that draws several screens in one runtime (a design tool's board of
   * phone and tablet frames) provides one per frame, fed from the
   * frame's box with `sizeContainer`.
   */
  viewportSize: createEnvironmentKey<UiContainerSize>({
    name: 'viewportSize',
    defaultValue: unknownContainerSize
  }),

  /**
   * The device a subtree is drawn for: its operating system, whether
   * it is a phone, a tablet or a desktop, and its web browser if it has
   * one. Read from the platform when
   * nothing provides one; a host drawing a screen for another device
   * provides it for that screen. What the person points with is
   * `pointer`, beside it. See `UiDevice`.
   */
  device: createEnvironmentKey<UiDevice>({
    name: 'device',
    defaultValue: platformDevice(),
    compare: devicesEqual
  }),

  /**
   * What is in the way of the content on each edge: the platform's
   * safe area, the soft keyboard, and whatever the application floats
   * over itself. See `UiInsets`.
   *
   * The default is an empty registry rather than a constant, so a
   * screen mounted outside any provider can still publish into one and
   * read the result back. It is a shared object, which is fine because
   * a runtime with no provider has one screen in it; an application
   * with two windows provides one per window.
   */
  insets: createEnvironmentKey<UiInsetSource>({
    name: 'insets',
    defaultValue: new UiInsetRegistry()
  }),

  /** The durations, easings and springs a name resolves to under a node; see `UiMotion`. */
  motion: createEnvironmentKey<UiMotion>({
    name: 'motion',
    defaultValue: defaultMotion
  }),

  /** The clock the animations under a node run on; null is real time. See `UiClock`. */
  clock: createEnvironmentKey<UiClock | null>({
    name: 'clock',
    defaultValue: null
  })
} as const;
