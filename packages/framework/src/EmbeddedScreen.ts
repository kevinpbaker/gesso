import { map } from 'rxjs';

import {
  Box,
  createEnvironmentKey,
  percent,
  provided,
  sizeContainer,
  Text,
  UiContainerSizeSource,
  UiEnvironmentKeys,
  type UiChild,
  type UiDevice,
  type UiProvision
} from 'gesso-core';

import { createComponent } from './createComponent';
import type { ComponentContext, ComponentType, Inputs } from './FunctionComponent';
import { OverlayScope } from './overlay/OverlayScope';
import { StartingInputsKey } from './startingInputsKey';

/** Where an `EmbeddedScreen` is drawn, as the screens above it and the host see it. */
export interface EmbeddedScreenScope {
  /**
   * The screens this part of the tree is drawn inside, outermost first:
   * each `EmbeddedScreen` above it adds its own. A host that draws a
   * screen gives that screen here, so a screen that shows itself is
   * caught at once rather than one screen down.
   */
  readonly within: readonly unknown[];
  /**
   * The host's name for a screen (a design tool's path for it), said on
   * the frame as its label and in what it says when it refuses one.
   * With none, or `undefined` from it, the screen's function name.
   */
  readonly nameOf?: (screen: unknown) => string | undefined;
}

/** What an `EmbeddedScreen` reads from above it; see `EmbeddedScreenScope`. */
export const EmbeddedScreenKey = createEnvironmentKey<EmbeddedScreenScope>({
  name: 'embeddedScreen',
  defaultValue: { within: [] }
});

export interface EmbeddedScreenProps {
  /** The screen to draw: a component that takes no inputs, as a design's screen is written. */
  screen: ComponentType;
  /** The device the screen is drawn for (`UiEnvironmentKeys.device`). The one above it without this. */
  device?: UiDevice;
}

/** A screen's name: the host's, else its function's. */
export function embeddedScreenName(screen: unknown, scope: EmbeddedScreenScope): string {
  const named = scope.nameOf?.(screen);
  if (named !== undefined && named !== '') {
    return named;
  }
  const own = typeof screen === 'function' ? screen.name : '';
  return own === '' ? 'This screen' : own;
}

/**
 * Draws a whole screen inside a box, as a page draws another app in an
 * iframe: the box is that screen's window. It fills what holds it.
 *
 * - Its box is the screen's `UiEnvironmentKeys.viewportSize` (and its
 *   `containerSize`), measured as it lays out, so the screen lays out
 *   for the box and not for the window around it. `device` gives it a
 *   device of its own.
 * - Its overlays stay in the box: a dialog it opens dims and centres in
 *   the box, as in an iframe (`OverlayScope`).
 * - It starts from its own inputs: a `StartingInputs` above the box does
 *   not reach in, as a page's script does not reach into an iframe.
 * - It is live: presses inside it reach its controls.
 *
 * A screen cannot be inside itself, directly or through another screen:
 * that would never end. One that is draws, in its place, a box saying
 * so, and warns.
 */
export function EmbeddedScreen(inputs: Inputs<EmbeddedScreenProps>, ctx: ComponentContext): UiChild {
  const scope = ctx.environment(EmbeddedScreenKey);
  const size = new UiContainerSizeSource();
  return inputs.screen.pipe(
    map(screen => {
      const name = embeddedScreenName(screen, scope);
      if (scope.within.includes(screen)) {
        const through = scope.within
          .slice(scope.within.indexOf(screen) + 1)
          .map(each => embeddedScreenName(each, scope));
        const words =
          through.length === 0 ? `${name} shows itself` : `${name} shows itself through ${through.join(', then ')}`;
        console.warn(`EmbeddedScreen: ${words}. A screen cannot be inside itself, directly or through another screen.`);
        return Box(
          {
            role: 'alert',
            label: name,
            width: percent(100),
            height: percent(100),
            padding: 16,
            borderWidth: 2,
            borderColor: 'danger',
            x: 'center',
            y: 'center'
          },
          Text({ text: `${words}: a screen cannot be inside itself.`, color: 'danger' })
        );
      }
      const provide: UiProvision[] = [
        provided(UiEnvironmentKeys.viewportSize, size),
        provided(EmbeddedScreenKey, { ...scope, within: [...scope.within, screen] }),
        provided(StartingInputsKey, {})
      ];
      return Box(
        {
          label: name,
          width: percent(100),
          height: percent(100),
          overflow: 'hidden',
          // A screen that takes long to build is built over several tasks, and not drawn half built.
          staged: true,
          containerSize: size,
          modifiers: [sizeContainer({ source: size })],
          provide: inputs.device.pipe(
            map(device => (device === undefined ? provide : [...provide, provided(UiEnvironmentKeys.device, device)]))
          )
        },
        createComponent(OverlayScope, { children: createComponent(screen) })
      );
    })
  );
}
