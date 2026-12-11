import { cubicBezier } from '../animation/UiEasing';
import type { AnimatedCell } from '../animation/UiAnimation';
import { UiEventType, type UiPointerEvent } from '../input/UiInputEvent';
import { parseColor, type UiColor } from '../properties/UiColor';
import type { DecorationShape } from '../rendering/Decorations';
import { defineModifier, type UiModifier } from './UiModifier';

export interface RippleOptions {
  /** A CSS colour: the ripple's at its start, fading to nothing. Default `rgba(150, 150, 150, 0.7)`. */
  readonly color?: string;
  /** How long one ripple takes to grow and fade, in milliseconds. Default 750. */
  readonly duration?: number;
  /**
   * Draw it over the node's children rather than under them: a button
   * whose art fills it, opaque, would hide a ripple drawn beneath. Still
   * cut to the node's own box and corners. Default `false`.
   */
  readonly over?: boolean;
  /** Draw nothing; a node that is `disabled` draws nothing either. */
  readonly disabled?: boolean;
}

/** CSS's `ease-out`. */
const EASE_OUT = cubicBezier(0, 0, 0.58, 1);

/** How many times its starting size a ripple grows to. */
const GROWTH = 4;

const DEFAULT_COLOR: UiColor = { r: 150 / 255, g: 150 / 255, b: 150 / 255, a: 0.7 };

const kind = defineModifier<RippleOptions>({
  name: 'ripple',
  attach(host, args) {
    const base = (args.color === undefined ? undefined : parseColor(args.color)) ?? DEFAULT_COLOR;
    const duration = args.duration ?? 750;
    let at = { x: 0, y: 0, diameter: 0 };
    let progress = 1;
    const draw = (): void => {
      if (progress >= 1 || at.diameter <= 0) {
        host.decorate(null);
        return;
      }
      const radius = (at.diameter * GROWTH * progress) / 2;
      const shape: DecorationShape = {
        kind: 'fill',
        color: { ...base, a: base.a * (1 - progress) },
        x: at.x - radius,
        y: at.y - radius,
        width: radius * 2,
        height: radius * 2,
        radius,
        clip: 'node',
        ...(args.over === true ? { after: 'children' as const } : {})
      };
      host.decorate([shape]);
    };
    const cell: AnimatedCell<number> = {
      get value(): number {
        return progress;
      },
      set value(next: number) {
        progress = next;
        draw();
      }
    };
    host.on(UiEventType.Click, event => {
      if (args.disabled === true || host.node.properties.get('disabled') === true) {
        return;
      }
      const drawn = host.layoutBox();
      const laid = host.flowBox() ?? drawn;
      if (drawn === null || laid === null || drawn.width <= 0 || drawn.height <= 0) {
        return;
      }
      // The click is where the node is drawn; the decoration is in its
      // own laid-out pixels, which a zoom above it scales.
      const pointer = event as UiPointerEvent;
      const scale = laid.width / drawn.width;
      at = {
        x: (pointer.x - drawn.x) * scale,
        y: (pointer.y - drawn.y) * scale,
        diameter: Math.max(laid.width, laid.height)
      };
      progress = 0;
      draw();
      host.animate(cell, 1, { duration, easing: EASE_OUT });
    });
  }
});

const DEFAULT_RIPPLE: UiModifier<RippleOptions> = kind(Object.freeze({}));

/**
 * A ripple from where the node is clicked: a circle as wide as the
 * node's longer side, centred on the click, that grows to four times
 * that and fades to nothing as it goes, as Material's and HighGuide's
 * `appRipple` draw one.
 *
 * Drawn as a decoration over the node's background and under its
 * children (over them with `over`, for a node its art fills), and cut to the node's own box and corners (`clip: 'node'`),
 * so a ripple on a rounded button stays inside it without the button
 * having to clip its children. A click while one runs starts another
 * from the new place, which takes its stead. Under reduced motion the
 * ripple is landed, which is gone.
 *
 * With no options it returns one shared value.
 */
export function ripple(options?: RippleOptions): UiModifier<RippleOptions> {
  return options === undefined ? DEFAULT_RIPPLE : kind(options);
}
