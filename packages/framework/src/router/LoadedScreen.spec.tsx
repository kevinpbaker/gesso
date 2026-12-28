import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { map } from 'rxjs';

import type { UiChild, UiNode } from 'gesso-core';

import { mountRuntime } from '../app/RuntimeTestUtils';
import { ErrorBoundary } from '../ErrorBoundary';
import type { ComponentContext, Inputs } from '../FunctionComponent';
import type { ComponentType } from '../FunctionComponent';
import { route, type OutletProps, type RouteDefinition } from './RouteDefinition';
import { RouterOutlet } from './RouterOutlet';
import { RouterService } from './RouterService';

/**
 * A route's screen fetched when it is first shown: what is drawn while
 * it is on its way, when it does not come, and once it is here.
 */

/** A `load` that settles when the test says. */
function later(): {
  load: ReturnType<typeof vi.fn<() => Promise<ComponentType>>>;
  give: (screen: ComponentType) => Promise<void>;
  refuse: (message: string) => Promise<void>;
} {
  let settle: { resolve: (screen: ComponentType) => void; reject: (error: Error) => void }[] = [];
  const load = vi.fn(() => new Promise<ComponentType>((resolve, reject) => settle.push({ resolve, reject })));
  const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
  return {
    load,
    give: screen => {
      settle.forEach(each => each.resolve(screen));
      settle = [];
      return flush();
    },
    refuse: message => {
      settle.forEach(each => each.reject(new Error(message)));
      settle = [];
      return flush();
    }
  };
}

const Home = route({ path: '/', component: () => <text text="Home" /> });
const Loading = (): UiChild => <text text="Loading" />;
const Reports = (): UiChild => <text text="Reports" />;

function mount(routes: readonly RouteDefinition[], url = '/') {
  const reported: string[] = [];
  const ui = mountRuntime(
    <column>
      <text text="App" />
      <ErrorBoundary fallback={({ error }) => <text text={`Outside: ${(error as Error).message}`} />}>
        <RouterOutlet />
      </ErrorBoundary>
    </column>,
    { routes: { routes }, url, onCreate: runtime => runtime.onBuildError(message => reported.push(message)) }
  );
  ui.frame();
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
  return { ui, texts, reported, router: ui.runtime.services.get(RouterService) };
}

describe('a route given `load`', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads nothing until it is shown, then draws `pending` until the screen is here', async () => {
    const reports = later();
    const Route = route({ path: '/reports', load: reports.load, pending: Loading });
    const { router, texts } = mount([Home, Route]);
    expect(reports.load).not.toHaveBeenCalled();

    router.go(Route);
    expect(texts()).toEqual(['App', 'Loading']);
    await reports.give(Reports);
    expect(texts()).toEqual(['App', 'Reports']);
    expect(reports.load).toHaveBeenCalledTimes(1);
  });

  it('draws nothing in its place without a `pending`', async () => {
    const reports = later();
    const { texts } = mount([Home, route({ path: '/reports', load: reports.load })], '/reports');
    expect(texts()).toEqual(['App']);
    await reports.give(Reports);
    expect(texts()).toEqual(['App', 'Reports']);
  });

  it('keeps the screen: a later visit draws it at once', async () => {
    const reports = later();
    const Route = route({ path: '/reports', load: reports.load, pending: Loading });
    const { router, texts } = mount([Home, Route], '/reports');
    await reports.give(Reports);
    router.go(Home);
    expect(texts()).toEqual(['App', 'Home']);
    router.go(Route);
    expect(texts()).toEqual(['App', 'Reports']);
    expect(reports.load).toHaveBeenCalledTimes(1);
  });

  it('takes a module by its default export', async () => {
    const load = async () => ({ default: Reports });
    const { texts } = mount([route({ path: '/reports', load })], '/reports');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(texts()).toEqual(['App', 'Reports']);
  });

  it('leaves the screen that is showing alone when one left behind arrives', async () => {
    const reports = later();
    const Route = route({ path: '/reports', load: reports.load, pending: Loading });
    const { router, texts } = mount([Home, Route], '/reports');
    router.go(Home);
    await reports.give(Reports);
    expect(texts()).toEqual(['App', 'Home']);
  });

  it('draws `failed`, reports the failure, and loads again on `retry`', async () => {
    const reports = later();
    let retry = (): void => {};
    const Route = route({
      path: '/reports',
      load: reports.load,
      pending: Loading,
      failed: failure => {
        retry = failure.retry;
        return <text text={(failure.error as Error).message} />;
      }
    });
    const { texts, reported } = mount([Home, Route], '/reports');
    await reports.refuse('offline');
    expect(texts()).toEqual(['App', "The screen of route '/reports' did not load: offline"]);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toContain('offline');

    retry();
    expect(texts()).toEqual(['App', 'Loading']);
    await reports.give(Reports);
    expect(texts()).toEqual(['App', 'Reports']);
    expect(reports.load).toHaveBeenCalledTimes(2);
  });

  it('draws `failed` for a screen that arrives and throws', async () => {
    const reports = later();
    const Route = route({ path: '/reports', load: reports.load, failed: () => <text text="Failed" /> });
    const { texts, reported } = mount([Home, Route], '/reports');
    await reports.give(() => {
      throw new Error('no rows');
    });
    expect(texts()).toEqual(['App', 'Failed']);
    expect(reported).toHaveLength(1);
  });

  it('leaves the failure to the boundary around the outlet without a `failed`', async () => {
    const reports = later();
    const { texts } = mount([Home, route({ path: '/reports', load: reports.load })], '/reports');
    await reports.refuse('offline');
    expect(texts()).toEqual(['App', "Outside: The screen of route '/reports' did not load: offline"]);
  });

  it('loads again when it is come back to after a failure', async () => {
    const reports = later();
    const Route = route({ path: '/reports', load: reports.load, failed: () => <text text="Failed" /> });
    const { router, texts } = mount([Home, Route], '/reports');
    await reports.refuse('offline');
    router.go(Home);
    router.go(Route);
    await reports.give(Reports);
    expect(texts()).toEqual(['App', 'Reports']);
  });

  it('says what is wrong when `load` gives something that is no component', async () => {
    const load = async () => ({ Reports }) as unknown as ComponentType;
    const { texts } = mount(
      [route({ path: '/reports', load, failed: ({ error }) => <text text={(error as Error).message} /> })],
      '/reports'
    );
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(texts()[1]).toContain('Give the module a default export');
  });

  it('is told a `load` that throws as one that fails', async () => {
    const load = (): Promise<ComponentType> => {
      throw new Error('typo');
    };
    const { texts } = mount([route({ path: '/reports', load, failed: () => <text text="Failed" /> })], '/reports');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(texts()).toEqual(['App', 'Failed']);
  });

  it('loads a layout and the screen inside it side by side, and keeps the layout when the screen changes', async () => {
    const layout = later();
    const day = later();
    const week = later();
    let built = 0;
    const Layout = route({ path: '/reports', load: layout.load, pending: Loading });
    const Day = route({ path: '/reports/day', load: day.load, pending: Loading, parent: Layout });
    const Week = route({ path: '/reports/week', load: week.load, pending: Loading, parent: Layout });
    const { router, texts } = mount([Layout, Day, Week], '/reports/day');
    expect(layout.load).toHaveBeenCalledTimes(1);
    expect(day.load).toHaveBeenCalledTimes(1);

    await layout.give((inputs: Inputs<OutletProps>) => {
      built++;
      return (
        <column>
          <text text="Layout" />
          <box>{inputs.outlet}</box>
        </column>
      );
    });
    expect(texts()).toEqual(['App', 'Layout', 'Loading']);
    await day.give(() => <text text="Day" />);
    expect(texts()).toEqual(['App', 'Layout', 'Day']);

    router.go(Week);
    expect(texts()).toEqual(['App', 'Layout', 'Loading']);
    await week.give(() => <text text="Week" />);
    expect(texts()).toEqual(['App', 'Layout', 'Week']);
    router.go(Layout);
    expect(texts()).toEqual(['App', 'Layout']);
    expect(built).toBe(1);
  });

  it('keeps its screen, and its params, when only the params change', async () => {
    let built = 0;
    const report = later();
    const Report: RouteDefinition<'/reports/:id'> = route({ path: '/reports/:id', load: report.load });
    const { router, texts } = mount([Report], '/reports/1');
    await report.give((_inputs: unknown, ctx: ComponentContext) => {
      built++;
      const params = ctx.inject(RouterService).observeParams(Report);
      return <text text={params.pipe(map(found => `Report ${found?.id}`))} />;
    });
    expect(texts()).toEqual(['App', 'Report 1']);
    router.go(Report, { id: '2' });
    expect(texts()).toEqual(['App', 'Report 2']);
    expect(built).toBe(1);
  });

  it('is built in the frame it is shown once `preload` has fetched it, with its layout', async () => {
    const Layout = route({
      path: '/reports',
      load: async () => (inputs: Inputs<OutletProps>) => <box>{inputs.outlet}</box>,
      pending: Loading
    });
    const Day = route({ path: '/reports/day', load: async () => Reports, pending: Loading, parent: Layout });
    const { router, texts } = mount([Home, Layout, Day]);
    await router.preload(Day);
    router.go(Day);
    expect(texts()).toEqual(['App', 'Reports']);
  });

  it('is not refused by a `preload` that fails, nor by a route with nothing to load', async () => {
    const load = vi.fn(async (): Promise<ComponentType> => {
      throw new Error('offline');
    });
    const Route = route({ path: '/reports', load });
    const { router } = mount([Home, Route]);
    await expect(router.preload(Route)).resolves.toBeUndefined();
    await expect(router.preload(Home)).resolves.toBeUndefined();
    await router.preload(Route);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('is `component` or `load`, never both', () => {
    // @ts-expect-error a route has one screen
    route({ path: '/both', component: Reports, load: async () => Reports });
    // @ts-expect-error a route has a screen
    route({ path: '/neither' });
    // @ts-expect-error nothing is pending for a screen that is here
    route({ path: '/here', component: Reports, pending: Loading });
  });
});
