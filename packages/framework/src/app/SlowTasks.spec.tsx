import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchSlowTasks, type SlowTask, type UiChild } from 'gesso-core';
import { describeSlowTask, saySlowTasksInConsole, slowTaskWatching } from 'gesso-core/internal';
import { BehaviorSubject, map } from 'rxjs';

import type { ComponentContext } from '../FunctionComponent';
import { InspectionService } from './InspectionService';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * A render-worker task that runs long names what made it long: the
 * component that built, with the phase around it and the line that used
 * it. On a held clock, so a component "takes" exactly the milliseconds
 * it is given and the spec does not wait for them.
 */
describe('slow tasks', () => {
  let clock = 0;
  beforeEach(() => {
    clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => {
    watchSlowTasks(false);
    saySlowTasksInConsole(true);
    vi.restoreAllMocks();
  });

  /** A component whose body takes `ms` on the held clock: a picture built where it is drawn. */
  function FlowStepPicture(): UiChild {
    clock += 120;
    return <box width={200} height={120} backgroundColor="surface" />;
  }

  /**
   * The app: the slow component is shown when `open` turns true. A
   * press in a render worker is a message from the page, which is its
   * task (`renderRoot` begins one per message); `press` is that message.
   */
  function mount(open: BehaviorSubject<boolean>) {
    const slow: SlowTask[] = [];
    function Board(_inputs: unknown, ctx: ComponentContext): UiChild {
      ctx.inject(InspectionService).slowTasks.subscribe(task => slow.push(task));
      return <column>{open.pipe(map(shown => (shown ? [<FlowStepPicture key="step" />] : [])))}</column>;
    }
    const mounted = mountRuntime(<Board />);
    mounted.frame();
    const press = (shown: boolean): void => {
      const watch = slowTaskWatching.watch;
      watch?.beginTask('message pointer');
      try {
        open.next(shown);
      } finally {
        watch?.endTask();
      }
      mounted.frame();
    };
    return { mounted, slow, press };
  }

  it('names the component that built for 120 ms, to the inspector and the console', () => {
    watchSlowTasks(true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const open = new BehaviorSubject(false);
    const { slow, press } = mount(open);
    expect(slow).toEqual([]);

    press(true);

    expect(slow).toHaveLength(1);
    const [task] = slow;
    expect(task!.label).toBe('message pointer');
    expect(task!.durationMs).toBe(120);
    expect(task!.causes[0]).toMatchObject({ kind: 'component', name: 'FlowStepPicture', selfMs: 120, count: 1 });
    // Compiled for development, the line that used it.
    expect(task!.causes[0]!.source).toMatch(/SlowTasks\.spec\.tsx:\d+:\d+$/);
    // The phase it built in took nothing of its own: the component is the cause, not the phase.
    expect(task!.causes.some(cause => cause.kind === 'phase')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('<FlowStepPicture> built or reconciled');
    expect(warn.mock.calls[0]![0]).toBe(describeSlowTask(task!));
  });

  it('says nothing of a task under the threshold', () => {
    watchSlowTasks({ thresholdMs: 200 });
    saySlowTasksInConsole(false);
    const open = new BehaviorSubject(false);
    const { slow, press } = mount(open);

    press(true);

    expect(slow).toEqual([]);
  });

  it('watches nothing while off, as in a production build, where nothing is there to watch', () => {
    watchSlowTasks(false);
    const open = new BehaviorSubject(false);
    const { slow, press } = mount(open);

    press(true);

    expect(slow).toEqual([]);
    expect(slowTaskWatching.watch).toBeNull();
  });
});
