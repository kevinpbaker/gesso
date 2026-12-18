import { afterEach, describe, expect, it, vi } from 'vitest';

import { provided, UiEnvironmentKeys, type UiChild } from 'gesso-core';

import { InspectionService } from './app/InspectionService';
import { mountRuntime } from './app/RuntimeTestUtils';
import { EmbeddedScreen, EmbeddedScreenKey } from './EmbeddedScreen';
import type { ComponentContext, Inputs } from './FunctionComponent';
import { input } from './Input';
import { StartingInputs } from './StartingInputs';

/**
 * A screen drawn inside a box of a bigger screen, as an iframe draws a
 * page: laid out for the box, live, on its own inputs, and never inside
 * itself.
 */
describe('EmbeddedScreen', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gives the screen its box as its viewport, not the window', () => {
    const seen: { width: number; height: number }[] = [];
    function Inner(_inputs: unknown, ctx: ComponentContext): UiChild {
      ctx.effect(ctx.environment(UiEnvironmentKeys.viewportSize).changes, size => seen.push(size));
      return <text text="inner" />;
    }
    const mounted = mountRuntime(
      <column width={800} height={600}>
        <box width={300} height={200}>
          <EmbeddedScreen screen={Inner} />
        </box>
      </column>
    );
    mounted.frame();

    expect(seen.at(-1)).toEqual({ width: 300, height: 200 });
  });

  it('takes presses inside it', () => {
    let pressed = 0;
    function Inner(): UiChild {
      return <box role="button" label="Go" width={100} height={40} onClick={() => (pressed += 1)} />;
    }
    let inspection!: InspectionService;
    function Host(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <box width={300} height={200}>
          <EmbeddedScreen screen={Inner} />
        </box>
      );
    }
    const mounted = mountRuntime(<Host />);
    mounted.frame();

    inspection.pointer('down', 20, 20);
    inspection.pointer('up', 20, 20);
    mounted.frame();
    expect(pressed).toBe(1);
  });

  it('starts from its own inputs: a StartingInputs above it does not reach in', () => {
    const steps: number[] = [];
    function Steps(inputs: Inputs<{ step?: number }>): UiChild {
      steps.push(input(inputs.step, 0).value);
      return <text text="steps" />;
    }
    function Inner(): UiChild {
      return <Steps step={1} />;
    }
    const mounted = mountRuntime(
      <StartingInputs of={{ Steps: { step: 5 } }}>
        <column>
          <Steps step={1} />
          <box width={300} height={200}>
            <EmbeddedScreen screen={Inner} />
          </box>
        </column>
      </StartingInputs>
    );
    mounted.frame();

    expect(steps).toEqual([5, 1]);
  });

  it('is labelled with the host’s name for the screen', () => {
    function Inner(): UiChild {
      return <text text="inner" />;
    }
    let inspection!: InspectionService;
    function Host(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <box
          width={300}
          height={200}
          provide={[
            provided(EmbeddedScreenKey, {
              within: [],
              nameOf: screen => (screen === Inner ? 'shop/Inner.open' : undefined)
            })
          ]}>
          <EmbeddedScreen screen={Inner} />
        </box>
      );
    }
    const mounted = mountRuntime(<Host />);
    mounted.frame();

    const labels = inspection.nodesAt(150, 100).map(node => node.getProperty('label'));
    expect(labels).toContain('shop/Inner.open');
  });

  it('refuses a screen inside itself, through another screen too, and says so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let drawn = 0;
    function First(): UiChild {
      drawn += 1;
      return <EmbeddedScreen screen={Second} />;
    }
    function Second(): UiChild {
      return <EmbeddedScreen screen={First} />;
    }
    let inspection!: InspectionService;
    function Host(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      // The host drawing First says so, as a design tool's frame does.
      return (
        <box width={300} height={200} provide={[provided(EmbeddedScreenKey, { within: [First] })]}>
          <First />
        </box>
      );
    }
    const mounted = mountRuntime(<Host />);
    mounted.frame();

    expect(drawn).toBe(1);
    const said = inspection
      .nodesAt(150, 100)
      .map(node => node.getProperty('text'))
      .filter(text => typeof text === 'string');
    expect(said).toEqual(['First shows itself through Second: a screen cannot be inside itself.']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('First shows itself through Second'));
  });

  it('refuses a screen that shows itself directly', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    function Itself(): UiChild {
      return <EmbeddedScreen screen={Itself} />;
    }
    let inspection!: InspectionService;
    function Host(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <box width={300} height={200} provide={[provided(EmbeddedScreenKey, { within: [Itself] })]}>
          <Itself />
        </box>
      );
    }
    const mounted = mountRuntime(<Host />);
    mounted.frame();

    const said = inspection
      .nodesAt(150, 100)
      .map(node => node.getProperty('text'))
      .filter(text => typeof text === 'string');
    expect(said).toEqual(['Itself shows itself: a screen cannot be inside itself.']);
  });
});
