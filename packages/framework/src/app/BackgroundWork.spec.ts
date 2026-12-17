import { describe, expect, it } from 'vitest';

import {
  BackgroundPriority,
  BackgroundWork,
  BackgroundWorkService,
  FRAME_MARGIN_MS,
  IDLE_SLICE_MS,
  type BackgroundJob,
  type BackgroundWorkHost
} from './BackgroundWork';

/** A thread the spec drives: tasks and timers run only when it says. */
function manualHost() {
  let time = 0;
  let pending = false;
  const tasks: (() => void)[] = [];
  const timers = new Map<number, { at: number; run: () => void }>();
  let ids = 0;
  const host: BackgroundWorkHost = {
    now: () => time,
    framePending: () => pending,
    yieldTo: run => void tasks.push(run),
    setTimer: (run, ms) => {
      const id = ++ids;
      timers.set(id, { at: time + ms, run });
      return id;
    },
    clearTimer: id => void timers.delete(id as number)
  };
  return {
    host,
    setPending: (value: boolean) => void (pending = value),
    advance: (ms: number) => void (time += ms),
    get time() {
      return time;
    },
    /** Runs what is due, tasks and timers, until nothing is left that is due now. */
    drain(): number {
      let ran = 0;
      for (;;) {
        const task = tasks.shift();
        if (task !== undefined) {
          task();
          ran++;
          continue;
        }
        const due = [...timers].filter(([, timer]) => timer.at <= time).sort((a, b) => a[1].at - b[1].at)[0];
        if (due === undefined) {
          return ran;
        }
        timers.delete(due[0]);
        due[1].run();
        ran++;
      }
    }
  };
}

/**
 * The same thread run on its own: what is due runs in the order of its
 * time, the clock moves on to it, and each timer asked for is noted.
 */
function runningHost() {
  let time = 0;
  let ids = 0;
  const due: { at: number; id: number; run: () => void }[] = [];
  const timers: number[] = [];
  const ask = (run: () => void, ms: number): number => {
    due.push({ at: time + ms, id: ++ids, run });
    return ids;
  };
  const host: BackgroundWorkHost = {
    now: () => time,
    framePending: () => false,
    yieldTo: run => void ask(run, 0.02),
    setTimer: (run, ms) => {
      timers.push(ms);
      // A browser's shortest timer.
      return ask(run, Math.max(ms, 1));
    },
    clearTimer: id => {
      const at = due.findIndex(each => each.id === id);
      if (at >= 0) {
        due.splice(at, 1);
      }
    }
  };
  return {
    host,
    timers,
    advance: (ms: number) => void (time += ms),
    get time() {
      return time;
    },
    run(): void {
      while (due.length > 0) {
        due.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = due.shift()!;
        time = Math.max(time, next.at);
        next.run();
      }
    }
  };
}

/** A job of `pieces` pieces, each taking `pieceMs` of the manual clock, that keeps to its deadline. */
function piecesJob(
  thread: ReturnType<typeof manualHost>,
  pieces: number,
  pieceMs: number,
  done: string[],
  name: string,
  priority?: number
): BackgroundJob {
  let left = pieces;
  return {
    priority: priority === undefined ? undefined : () => priority,
    run(deadline) {
      do {
        thread.advance(pieceMs);
        left--;
        done.push(name);
      } while (left > 0 && thread.time < deadline);
      return left > 0;
    }
  };
}

describe('BackgroundWork', () => {
  it('runs a job in slices no longer than the idle slice, giving the thread back between them', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    const done: string[] = [];
    work.post(piecesJob(thread, 10, 2, done, 'a'));
    thread.drain();
    expect(done).toHaveLength(10);
    expect(work.stats.slices).toBe(Math.ceil(10 / (IDLE_SLICE_MS / 2)));
    expect(work.stats.longest).toBeLessThanOrEqual(IDLE_SLICE_MS);
  });

  it('waits while a frame is armed, and goes on once it has been drawn', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    const done: string[] = [];
    thread.setPending(true);
    work.post(piecesJob(thread, 3, 1, done, 'a'));
    thread.drain();
    expect(done).toEqual([]);
    thread.setPending(false);
    work.frameEnded(thread.time);
    thread.drain();
    expect(done).toEqual(['a', 'a', 'a']);
  });

  it('ends a slice before the next frame is due while frames are coming', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    // Frames at 60 Hz, each taking 10 ms: 6.7 ms left of each period.
    for (let frame = 0; frame < 4; frame++) {
      thread.advance(frame === 0 ? 0 : 1000 / 60 - 10);
      work.frameStarted(thread.time);
      thread.advance(10);
      work.frameEnded(thread.time);
    }
    const started = thread.time;
    // From the frame's end: what is left of its period, less the margin.
    expect(work.deadline(started)).toBeCloseTo(started + (1000 / 60 - 10) - FRAME_MARGIN_MS, 5);
    // Too close to the next frame: no slice at all.
    expect(work.deadline(started + 1000 / 60 - 10 - FRAME_MARGIN_MS - 0.5)).toBeNull();
    // Frames stopped: a whole idle slice.
    expect(work.deadline(started + 100)).toBe(started + 100 + IDLE_SLICE_MS);
  });

  it('waits past the next beat, not for one gone by, when frames have just stopped', () => {
    const period = 1000 / 60;
    for (const pieceMs of [0.25, 0.5, 1]) {
      const thread = runningHost();
      const work = new BackgroundWork(thread.host);
      let started = 0;
      for (let frame = 0; frame < 5; frame++) {
        thread.advance(frame === 0 ? 0 : period - 3);
        started = thread.time;
        work.frameStarted(started);
        thread.advance(3);
        work.frameEnded(thread.time);
      }
      let left = 200;
      const slices: { start: number; end: number; deadline: number }[] = [];
      work.post({
        run(deadline) {
          const start = thread.time;
          do {
            thread.advance(pieceMs);
            left--;
          } while (left > 0 && thread.time + pieceMs <= deadline);
          slices.push({ start, end: thread.time, deadline });
          return left > 0;
        }
      });
      thread.run();
      // All of it is done though no frame comes again, and no slice ran past what it was given.
      expect(left).toBe(0);
      for (const slice of slices) {
        expect(slice.end).toBeLessThanOrEqual(slice.deadline + 1e-9);
      }
      // One timer a beat while frames may still come, each for a time ahead.
      expect(thread.timers.length).toBeGreaterThan(1);
      expect(thread.timers.length).toBeLessThanOrEqual(4);
      expect(Math.min(...thread.timers)).toBeGreaterThanOrEqual(FRAME_MARGIN_MS);
      // The slices after a beat leave the frame due at it its margin, as after the first.
      for (let beat = 1; beat <= 3; beat++) {
        const at = started + beat * period;
        const first = slices.find(slice => slice.start >= at - 1e-9)!;
        expect(first.start).toBeCloseTo(at + FRAME_MARGIN_MS, 5);
        expect(slices.some(slice => slice.start < at && slice.end > at - FRAME_MARGIN_MS + 1e-9)).toBe(false);
      }
    }
  });

  it('runs the most urgent job first, and jobs of one priority in the order they were posted', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    const done: string[] = [];
    work.post(piecesJob(thread, 1, 1, done, 'later', BackgroundPriority.Later));
    work.post(piecesJob(thread, 1, 1, done, 'ahead', BackgroundPriority.Ahead));
    work.post(piecesJob(thread, 1, 1, done, 'visible-1', BackgroundPriority.Visible));
    work.post(piecesJob(thread, 1, 1, done, 'visible-2', BackgroundPriority.Visible));
    thread.drain();
    expect(done).toEqual(['visible-1', 'visible-2', 'ahead', 'later']);
  });

  it('calls a job that asks for a time again then, and not before', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    let calls = 0;
    work.post({
      run: () => {
        calls++;
        return calls === 1 ? thread.time + 100 : false;
      }
    });
    thread.drain();
    expect(calls).toBe(1);
    thread.advance(99);
    thread.drain();
    expect(calls).toBe(1);
    thread.advance(1);
    thread.drain();
    expect(calls).toBe(2);
    expect(work.has({ run: () => false })).toBe(false);
  });

  it('makes a waiting job ready at once when it is posted again', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    let calls = 0;
    const job: BackgroundJob = { run: () => (++calls === 1 ? thread.time + 1000 : false) };
    work.post(job);
    thread.drain();
    work.post(job);
    thread.drain();
    expect(calls).toBe(2);
  });

  it('drops a job that throws, and runs the rest', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    const done: string[] = [];
    const error = console.error;
    console.error = () => {};
    try {
      work.post({
        priority: () => 0,
        run: () => {
          throw new Error('no');
        }
      });
      work.post(piecesJob(thread, 1, 1, done, 'b'));
      thread.drain();
    } finally {
      console.error = error;
    }
    expect(done).toEqual(['b']);
  });

  it('takes a cancelled job out before it runs', () => {
    const thread = manualHost();
    const work = new BackgroundWork(thread.host);
    const done: string[] = [];
    const cancel = work.post(piecesJob(thread, 1, 1, done, 'a'));
    cancel();
    thread.drain();
    expect(done).toEqual([]);
  });

  it('runs a job to its end where there is no runtime', () => {
    const service = new BackgroundWorkService();
    let left = 3;
    service.post({ run: () => --left > 0 });
    expect(left).toBe(0);
  });
});
