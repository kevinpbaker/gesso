import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import {
  createEnvironmentKey,
  provided,
  UiEnvironmentKeys,
  type UiChild,
  type UiContainerSize,
  type UiDevice,
  type UiNode
} from 'gesso-core';
import { platformDevice } from 'gesso-core/internal';

import { mountRuntime } from './app/RuntimeTestUtils';
import type { ComponentContext, Inputs } from './FunctionComponent';
import { OverlayService } from './overlay/OverlayService';

/** Where a screen is drawn: a design tool's board, or the player that plays it. */
const Place = createEnvironmentKey<string>({ name: 'spec.place', defaultValue: 'nowhere' });

describe('ctx.environment', () => {
  it('reads what the nearest node above provides, as the body runs, or the key’s default', () => {
    const seen: string[] = [];
    function Screen(_inputs: unknown, ctx: ComponentContext): UiChild {
      seen.push(ctx.environment(Place));
      return <text text="screen" />;
    }
    /** A frame of its own, as a tool's board draws one, that provides its place to what it holds. */
    function Frame(inputs: Inputs<{ place?: string }>): UiChild {
      const place = inputs.place.value;
      return <box provide={place === undefined ? undefined : [provided(Place, place)]}>{<Screen />}</box>;
    }
    const mounted = mountRuntime(
      <column provide={[provided(Place, 'board')]}>
        <Screen />
        <Frame place={undefined} />
        <Frame place="player" />
      </column>
    );
    mounted.frame();
    const alone = mountRuntime(
      <column>
        <Screen />
      </column>
    );
    alone.frame();

    expect(seen).toEqual(['board', 'board', 'player', 'nowhere']);
  });

  it('is there for a component built after the tree was, under the same provider', () => {
    const seen: string[] = [];
    function Screen(_inputs: unknown, ctx: ComponentContext): UiChild {
      seen.push(ctx.environment(Place));
      return <text text="later" />;
    }
    const shown = new BehaviorSubject(false);
    const mounted = mountRuntime(
      <column provide={[provided(Place, 'player')]}>{shown.pipe(map(on => (on ? [<Screen key="s" />] : [])))}</column>
    );
    mounted.frame();
    shown.next(true);
    mounted.frame();

    expect(seen).toEqual(['player']);
  });

  it('is what the opener reads, for a component in an overlay it opens', () => {
    const seen: string[] = [];
    function InDialog(_inputs: unknown, ctx: ComponentContext): UiChild {
      seen.push(ctx.environment(Place));
      return <text text="in the dialog" />;
    }
    let overlays!: OverlayService;
    let placeholder: UiNode | null = null;
    function Opener(_inputs: unknown, ctx: ComponentContext): UiChild {
      overlays = ctx.inject(OverlayService);
      return <box ref={node => (placeholder = node)} width={10} height={10} />;
    }
    const mounted = mountRuntime(
      <column provide={[provided(Place, 'player')]}>
        <Opener />
      </column>
    );
    mounted.frame();
    overlays.open({ id: 'dialog', content: <InDialog />, environment: placeholder, center: 'both' });
    mounted.frame();

    expect(seen).toEqual(['player']);
  });
});

describe('the screen and the device, in the environment', () => {
  it('gives every component the size of the surface, with no Responsive above it, as it changes', () => {
    let viewport!: UiContainerSize;
    let container!: UiContainerSize;
    function Screen(_inputs: unknown, ctx: ComponentContext): UiChild {
      viewport = ctx.environment(UiEnvironmentKeys.viewportSize);
      container = ctx.environment(UiEnvironmentKeys.containerSize);
      return <text text="screen" />;
    }
    const mounted = mountRuntime(
      <column>
        <Screen />
      </column>,
      { width: 390, height: 844 }
    );
    mounted.frame();
    expect(viewport.current).toEqual({ width: 390, height: 844 });
    // The nearest declared container is still none: the two keys answer different questions.
    expect(container.current).toEqual({ width: 0, height: 0 });

    const seen: number[] = [];
    viewport.changes.subscribe(size => seen.push(size.width));
    mounted.runtime.resize(844, 390);
    mounted.frame();
    expect(viewport.current).toEqual({ width: 844, height: 390 });
    expect(seen).toEqual([390, 844]);
  });

  it('reads the device from the platform, or from what a host provides for its frame', () => {
    const seen: UiDevice[] = [];
    function Screen(_inputs: unknown, ctx: ComponentContext): UiChild {
      seen.push(ctx.environment(UiEnvironmentKeys.device));
      return <text text="screen" />;
    }
    const phone: UiDevice = { os: 'ios', formFactor: 'phone' };
    const mounted = mountRuntime(
      <column>
        <Screen />
        <box pointer="coarse" provide={[provided(UiEnvironmentKeys.device, phone)]}>
          <Screen />
        </box>
      </column>
    );
    mounted.frame();
    expect(seen).toEqual([platformDevice(), phone]);
  });
});
