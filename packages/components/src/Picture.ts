import { BehaviorSubject, combineLatest, map } from 'rxjs';

import {
  input,
  PictureChannel,
  ShellService,
  PictureService,
  type ComponentContext,
  type Inputs,
  type PictureInputs,
  type PictureTicket
} from 'gesso-framework';
import {
  Paint,
  sizeContainer,
  UiContainerSizeSource,
  UiEnvironmentKeys,
  type ObjectFit,
  type UiObjectPosition,
  type UiChild,
  type UiColorValue,
  type UiHoldState,
  type UiNodeRef,
  type UiBorderRadiusValue
} from 'gesso-core';

import { mapped } from './derived';
import { layoutOf, modifiersOf, type ControlLayoutProps } from './internals';

export interface PictureProps extends ControlLayoutProps {
  ref?: UiNodeRef;
  /** The picture's name, as `definePictures` names it. */
  of: string;
  /** What it is drawn from: plain data, since it crosses threads. */
  inputs?: PictureInputs;
  /** A key to bump when the picture should be drawn again though its inputs did not change. */
  version?: string | number;
  /** What a screen reader reads instead of the picture. Without it, or with an empty `alt=""`, the picture is decorative. */
  alt?: string;
  objectFit?: ObjectFit;
  /** Where the picture sits when `objectFit` leaves room or cuts some off: a share of the room on each axis, 0.5 the middle, as CSS's `object-position`. Centered when unset. */
  objectPosition?: UiObjectPosition;
  /** Corner rounding: pixels, a step of the theme's shape scale (`'small'`, `'extraSmall'`), or each corner, as a box's `borderRadius` takes. */
  borderRadius?: UiBorderRadiusValue;
  /** The colour shown until the picture is drawn. The theme's control background by default. */
  placeholderColor?: UiColorValue;
}

/** How far outside the view a picture is drawn ahead of being scrolled to, in logical pixels. */
const NEAR = 400;

/**
 * A named picture, drawn off the render worker: on a picture worker
 * when the page started one, and otherwise on this thread a picture at
 * a time, between other tasks.
 *
 * ```tsx
 * <Picture of="FlowStep" inputs={{ title: step.title, color: step.color }} width={240} height={160} />
 * ```
 *
 * It is drawn at its laid-out size in device pixels, once it is in
 * view or near it, and drawn again when its inputs, `version`, size or
 * the shell's color scheme change. It is drawn in the theme where it
 * was placed. Until it is drawn it shows `placeholderColor`; while
 * it is drawn again, it shows the last picture.
 */
export function Picture(inputs: Inputs<PictureProps>, ctx: ComponentContext): UiChild {
  const pictures = PictureService.of(ctx.inject(PictureChannel));
  const theme = ctx.environment(UiEnvironmentKeys.theme);
  const objectFit = input(inputs.objectFit, 'fill' as ObjectFit);
  const radius = input(inputs.borderRadius, 0);
  const alt = input(inputs.alt, undefined);
  const size = new UiContainerSizeSource();
  const where = new BehaviorSubject<UiHoldState | null>(null);
  const image = new BehaviorSubject<ImageBitmap | undefined>(undefined);

  let key = '';
  let shown: PictureTicket | null = null;
  let coming: PictureTicket | null = null;
  const scheme = ctx.inject(ShellService).colorScheme;
  const subscription = combineLatest([inputs.of, inputs.inputs, inputs.version, size.changes, where, scheme]).subscribe(
    ([name, data, version, box, state, colorScheme]) => {
      if (state === null || state === 'away' || !(box.width > 0) || !(box.height > 0)) {
        // Out of view: what has not been drawn yet is not drawn.
        coming?.cancel();
        coming = null;
        key = '';
        return;
      }
      const priority = state === 'seen' ? 0 : 1;
      const next = JSON.stringify([name, data ?? {}, version ?? null, box.width, box.height, colorScheme]);
      if (next === key) {
        (coming ?? shown)?.prioritize(priority);
        return;
      }
      key = next;
      coming?.cancel();
      let ticket: PictureTicket | null = null;
      let early: ImageBitmap | undefined;
      const deliver = (bitmap: ImageBitmap): void => {
        if (ticket === null) {
          // A picture drawn before is delivered at once, inside `request`.
          early = bitmap;
          return;
        }
        if (coming === ticket) {
          // The last picture stays on view until this one is here, then is let go.
          shown?.cancel();
          shown = ticket;
          coming = null;
        }
        if (shown === ticket) {
          image.next(bitmap);
        }
      };
      ticket = pictures.request(
        { name, inputs: data ?? {}, version, width: box.width, height: box.height, theme, priority },
        deliver
      );
      coming = ticket;
      if (early !== undefined) {
        deliver(early);
      }
    }
  );
  ctx.onUnmount(() => {
    subscription.unsubscribe();
    coming?.cancel();
    shown?.cancel();
  });

  return Paint({
    ...layoutOf(inputs),
    ref: inputs.ref?.value,
    modifiers: modifiersOf(inputs, sizeContainer({ source: size })),
    containerSize: size,
    holdUnseen: { hold: false, margin: NEAR, onChange: state => where.next(state) },
    image,
    objectFit,
    objectPosition: inputs.objectPosition,
    borderRadius: radius,
    backgroundColor: image.pipe(
      map(bitmap => (bitmap === undefined ? (inputs.placeholderColor.value ?? 'controlBackground') : undefined))
    ),
    role: mapped(alt, text => (text === undefined || text === '' ? undefined : ('image' as const))),
    label: mapped(alt, text => (text === '' ? undefined : text)),
    selectable: false
  });
}
