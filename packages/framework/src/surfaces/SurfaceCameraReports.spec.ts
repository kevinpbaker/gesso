import { describe, expect, it } from 'vitest';

import { cameraMoved, reportCameras, STILL_MS, type ReportedSurface, type ReportTimers } from './SurfaceCameraReports';
import type { SurfaceCameraMessage } from './SurfaceProtocol';

/** Timers run by hand, in the order they are due. */
function handTimers(): ReportTimers & { runAll(): void; due: Map<number, { run: () => void; ms: number }> } {
  const due = new Map<number, { run: () => void; ms: number }>();
  let next = 1;
  return {
    due,
    set: (run, ms) => {
      due.set(next, { run, ms });
      return next++;
    },
    clear: handle => {
      due.delete(handle as number);
    },
    runAll: () => {
      // The ones due now: a timer that one of them sets waits for the next run.
      const now = Array.from(due);
      for (const [handle, timer] of now) {
        due.delete(handle);
        timer.run();
      }
    }
  };
}

function surface(): ReportedSurface {
  return { id: 'board', camera: { x: 0, y: 0, scale: 1 }, unreported: false, stillTimer: undefined, seq: 0 };
}

describe('camera reports', () => {
  it('tells the move on the frame, then the stop', () => {
    const sent: SurfaceCameraMessage[] = [];
    const timers = handTimers();
    const board = surface();
    cameraMoved(board, message => sent.push(message), timers);
    reportCameras([board], message => sent.push(message));
    timers.runAll();
    expect(sent.map(message => message.moving)).toEqual([true, false]);
    expect([...timers.due.values()]).toEqual([]);
  });

  it('stops at the camera it settles on, and keeps it', () => {
    const sent: SurfaceCameraMessage[] = [];
    const timers = handTimers();
    const board = surface();
    board.camera = { x: 10.3, y: 4.6, scale: 1.5 };
    cameraMoved(
      board,
      message => sent.push(message),
      timers,
      camera => ({ ...camera, x: Math.round(camera.x), y: Math.round(camera.y) })
    );
    timers.runAll();
    expect(sent.at(-1)!.camera).toEqual({ x: 10, y: 5, scale: 1.5 });
    expect(board.camera).toEqual({ x: 10, y: 5, scale: 1.5 });
  });

  it('waits for the camera to hold still before it tells the stop', () => {
    const sent: SurfaceCameraMessage[] = [];
    const timers = handTimers();
    const board = surface();
    cameraMoved(board, message => sent.push(message), timers);
    cameraMoved(board, message => sent.push(message), timers);
    expect(timers.due.size).toBe(1);
    expect([...timers.due.values()][0]!.ms).toBe(STILL_MS);
  });

  it('tells nothing after the stop when the frame comes late', () => {
    const sent: SurfaceCameraMessage[] = [];
    const timers = handTimers();
    const board = surface();
    cameraMoved(board, message => sent.push(message), timers);
    board.camera = { x: 10, y: 0, scale: 2 };
    timers.runAll();
    reportCameras([board], message => sent.push(message));
    expect(sent).toEqual([
      { type: 'surfaceCamera', id: 'board', camera: { x: 10, y: 0, scale: 2 }, moving: false, seq: 0 }
    ]);
  });
});
