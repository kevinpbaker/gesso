import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, map, Observable, of, Subject, throwError } from 'rxjs';

import { defineModifier, type UiChild, type UiNode } from 'gesso-core';

import { mountRuntime, type MountedRuntime } from './app/RuntimeTestUtils';
import { ErrorBoundary, type ErrorBoundaryFailure } from './ErrorBoundary';
import type { ComponentContext, Inputs } from './FunctionComponent';

/**
 * One broken part of a screen shows a fallback, and the rest of the
 * screen goes on. Each way a part can fail to build is here, at the
 * first build and later, since the two reach the boundary by different
 * routes: a node being built is not linked to its parent yet.
 */
describe('ErrorBoundary', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const says = (error: unknown): string => (error instanceof Error ? error.message : String(error));
  const fallback = ({ error }: ErrorBoundaryFailure): UiChild => <text text={`Broken: ${says(error)}`} />;

  /** Mounts `child` between two rows that must stay, and collects what `onError` would hear. */
  function screen(child: UiChild): { ui: MountedRuntime; reported: string[]; texts: () => string[] } {
    const reported: string[] = [];
    const ui = mountRuntime(
      <column>
        <text text="Above" />
        {child}
        <text text="Below" />
      </column>,
      { width: 400, height: 300, onCreate: runtime => runtime.onBuildError(message => reported.push(message)) }
    );
    ui.frame();
    /** Every text in the tree, in order. */
    const texts = (): string[] => {
      ui.frame();
      const found: string[] = [];
      const walk = (node: UiNode): void => {
        const text = node.properties.get('text');
        if (typeof text === 'string') {
          found.push(text);
        }
        for (let at = node.firstChild; at !== null; at = at.nextSibling) {
          walk(at);
        }
      };
      walk(ui.runtime.debugRoot());
      return found;
    };
    return { ui, reported, texts };
  }

  function Broken(): UiChild {
    throw new Error('no orders');
  }

  it('draws its children while nothing fails', () => {
    const { reported, texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <column>
          <text text="One" />
          <text text="Two" />
        </column>
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'One', 'Two', 'Below']);
    expect(reported).toEqual([]);
  });

  it('adds nothing layout sees', () => {
    const box = (boundary: boolean): unknown => {
      let node!: UiNode;
      const boxes = <box ref={at => at !== null && (node = at)} width={40} height={20} flexGrow={1} />;
      const { ui } = screen(boundary ? <ErrorBoundary fallback={fallback}>{boxes}</ErrorBoundary> : boxes);
      return ui.runtime.debugLayoutBox(node);
    };
    expect(box(true)).toEqual(box(false));
  });

  it('draws the fallback in place of a component that throws, and reports it once', () => {
    const { reported, texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <column>
          <text text="Orders" />
          <Broken />
        </column>
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'Broken: no orders', 'Below']);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toContain('no orders');
  });

  it('takes a component that throws deep inside elements still being built', () => {
    const { texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <column>
          <row>
            {of(1).pipe(
              map(() => (
                <column>
                  <Broken />
                </column>
              ))
            )}
          </row>
          <text text="Orders" />
        </column>
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'Broken: no orders', 'Below']);
  });

  it('takes a property whose stream has failed before the first frame, and one that fails later', () => {
    const early = screen(
      <ErrorBoundary fallback={fallback}>
        <column>
          <text text={throwError(() => new Error('offline'))} />
        </column>
      </ErrorBoundary>
    );
    expect(early.texts()).toEqual(['Above', 'Broken: offline', 'Below']);

    const total = new BehaviorSubject('$12');
    const late = screen(
      <ErrorBoundary fallback={fallback}>
        <column>
          <text text={total} />
        </column>
      </ErrorBoundary>
    );
    expect(late.texts()).toEqual(['Above', '$12', 'Below']);
    total.error(new Error('offline'));
    expect(late.texts()).toEqual(['Above', 'Broken: offline', 'Below']);
    expect(late.reported).toHaveLength(1);
  });

  it('takes a stream handed to a component that fails, at once or later', () => {
    const Total = (inputs: Inputs<{ value: string }>): UiChild => <text text={inputs.value} />;
    const inside = (value: Observable<string>): ReturnType<typeof screen> =>
      screen(
        <ErrorBoundary fallback={fallback}>
          <column>
            <Total value={value} />
          </column>
        </ErrorBoundary>
      );
    expect(inside(throwError(() => new Error('offline'))).texts()).toEqual(['Above', 'Broken: offline', 'Below']);

    const total = new BehaviorSubject('$12');
    const late = inside(total);
    expect(late.texts()).toEqual(['Above', '$12', 'Below']);
    total.error(new Error('offline'));
    expect(late.texts()).toEqual(['Above', 'Broken: offline', 'Below']);
    expect(late.reported).toEqual([expect.stringContaining('offline (input: value on ')]);
  });

  it('takes a stream of children that fails', () => {
    const rows = new Subject<readonly UiChild[]>();
    const { texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <column>{rows}</column>
      </ErrorBoundary>
    );
    rows.next([<text key="a" text="A" />]);
    expect(texts()).toEqual(['Above', 'A', 'Below']);
    rows.error(new Error('gone'));
    expect(texts()).toEqual(['Above', 'Broken: gone', 'Below']);
  });

  it('takes a part that fails in a list built again later, once that build is over', async () => {
    const rows = new BehaviorSubject<readonly string[]>(['a']);
    const held = new BehaviorSubject('held');
    const Row = (inputs: Inputs<{ id: string }>): UiChild => (
      // The failing stream is in a node not linked to its parent yet, inside a pass the boundary is not in.
      <row>
        <text text={inputs.id.value === 'b' ? throwError(() => new Error('bad row')) : inputs.id.value} />
        <text label={held} />
      </row>
    );
    const { ui, texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <column>{rows.pipe(map(ids => ids.map(id => <Row key={id} id={id} />)))}</column>
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'a', 'Below']);
    rows.next(['a', 'b', 'c']);
    await Promise.resolve();
    ui.frame();
    expect(texts()).toEqual(['Above', 'Broken: bad row', 'Below']);
    // The build in progress was let finish, so the row it had still to build is let go of with the others.
    expect(held.observed).toBe(false);
  });

  it('builds the children again from nothing on retry', () => {
    let up = false;
    let bodies = 0;
    const lives: string[] = [];
    const Orders = (_: Inputs<object>, ctx: ComponentContext): UiChild => {
      bodies++;
      ctx.onMount(() => lives.push('mount'));
      ctx.onUnmount(() => lives.push('unmount'));
      if (!up) {
        throw new Error('down');
      }
      return <text text="Orders" />;
    };
    let again = (): void => {};
    const { reported, texts } = screen(
      <ErrorBoundary
        fallback={({ error, retry }) => {
          again = retry;
          return <text text={`Broken: ${says(error)}`} />;
        }}>
        <Orders />
      </ErrorBoundary>
    );
    again();
    // Still down: a fallback again, for the second failure.
    expect(texts()).toEqual(['Above', 'Broken: down', 'Below']);
    expect(bodies).toBe(2);
    expect(reported).toHaveLength(2);
    expect(lives).toEqual([]);

    up = true;
    again();
    expect(texts()).toEqual(['Above', 'Orders', 'Below']);
    expect(bodies).toBe(3);
    expect(lives).toEqual(['mount']);
  });

  it('subscribes to a failed stream again on retry', () => {
    let subscribed = 0;
    const total = new Observable<string>(subscriber => {
      if (++subscribed === 1) {
        subscriber.error(new Error('offline'));
      } else {
        subscriber.next('$20');
      }
    });
    let again = (): void => {};
    const { texts } = screen(
      <ErrorBoundary
        fallback={({ retry }) => {
          again = retry;
          return <text text="Broken" />;
        }}>
        <text text={total} />
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'Broken', 'Below']);
    again();
    expect(texts()).toEqual(['Above', '$20', 'Below']);
    // A second press of the same button is late, and does nothing.
    again();
    expect(subscribed).toBe(2);
  });

  it('keeps what follows a change of its children after a retry', () => {
    const child = new BehaviorSubject<UiChild>(<Broken />);
    let again = (): void => {};
    const { texts } = screen(
      <ErrorBoundary
        children={child}
        fallback={({ retry }) => {
          again = retry;
          return <text text="Broken" />;
        }}
      />
    );
    child.next(<text text="Fixed" />);
    expect(texts()).toEqual(['Above', 'Broken', 'Below']);
    again();
    expect(texts()).toEqual(['Above', 'Fixed', 'Below']);
    child.next(<text text="Next" />);
    expect(texts()).toEqual(['Above', 'Next', 'Below']);
  });

  it('gives a failure to the nearest boundary, and a fallback that fails to the one outside', () => {
    const inner = screen(
      <ErrorBoundary fallback={() => <text text="Outer" />}>
        <column>
          <text text="Beside" />
          <ErrorBoundary fallback={() => <text text="Inner" />}>
            <Broken />
          </ErrorBoundary>
        </column>
      </ErrorBoundary>
    );
    expect(inner.texts()).toEqual(['Above', 'Beside', 'Inner', 'Below']);

    const outer = screen(
      <ErrorBoundary fallback={({ error }) => <text text={`Outer: ${says(error)}`} />}>
        <column>
          <text text="Beside" />
          <ErrorBoundary
            fallback={() => {
              throw new Error('fallback');
            }}>
            <Broken />
          </ErrorBoundary>
        </column>
      </ErrorBoundary>
    );
    expect(outer.texts()).toEqual(['Above', 'Outer: fallback', 'Below']);
    expect(outer.reported).toHaveLength(2);
  });

  it('draws nothing in its place when its fallback fails and no boundary is outside', () => {
    const { reported, texts } = screen(
      <ErrorBoundary fallback={() => <Broken />}>
        <column>
          <text text="Orders" />
          <Broken />
        </column>
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'Below']);
    expect(reported).toHaveLength(2);
  });

  it('leaves the children up for a modifier that throws', () => {
    const throwing = defineModifier<null>({
      name: 'throwing',
      attach: () => {
        throw new Error('modifier');
      }
    });
    const { reported, texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <text text="Orders" modifiers={[throwing(null)]} />
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'Orders', 'Below']);
    expect(reported).toHaveLength(1);
  });

  it('leaves another boundary of the same screen alone', () => {
    const total = new BehaviorSubject('$1');
    const { texts } = screen(
      <column>
        <ErrorBoundary fallback={fallback}>
          <text text={total} />
        </ErrorBoundary>
        <ErrorBoundary fallback={fallback}>
          <text text="Mine" />
        </ErrorBoundary>
      </column>
    );
    total.error(new Error('x'));
    expect(texts()).toEqual(['Above', 'Broken: x', 'Mine', 'Below']);
  });

  it('lets go of the failed children: their hosts, and the streams they hold', () => {
    const held = new BehaviorSubject('held');
    const { texts } = screen(
      <ErrorBoundary fallback={fallback}>
        <column>
          <text text={held} />
          <Broken />
        </column>
      </ErrorBoundary>
    );
    expect(texts()).toEqual(['Above', 'Broken: no orders', 'Below']);
    expect(held.observed).toBe(false);
  });
});
