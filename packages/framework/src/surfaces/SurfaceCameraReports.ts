import type { SurfaceCamera, SurfaceCameraMessage } from './SurfaceProtocol';

/**
 * How the page tells the worker where it moved a surface's camera: each
 * camera that moved, once a frame, as `moving`; and the camera it stopped
 * at, once it has held still for `STILL_MS`, as not. Stopped, the worker
 * paints the surface sharp at that scale; still moving, it keeps what it
 * has.
 *
 * The frame's report and the stop's timer race. A frame that comes late
 * (a long task on the page, a tab in the background) would tell `moving`
 * after the stop, and the worker would keep its coarse tiles until the
 * camera moved again. So the stop also says what that frame would have,
 * and the frame then has nothing to say.
 */

/** How long the camera holds still before the worker is told it has stopped, to draw it sharp. */
export const STILL_MS = 150;

/** What the reports keep of a surface. */
export interface ReportedSurface {
  readonly id: string;
  camera: SurfaceCamera;
  /** Moved since the worker was last told. */
  unreported: boolean;
  /** The stop's timer, while one is set. */
  stillTimer: unknown;
  /** The last \`set\` from the worker applied to the camera (its \`seq\`), 0 before any: told with each report. */
  seq: number;
  /** Whether the browser scrolls it: said with each report that it moves (`SurfaceCameraMessage.leads`). */
  scrolls?: boolean;
}

/** The timers the stop runs on: the page's own, or a spec's. */
export interface ReportTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const pageTimers: ReportTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>)
};

/** The camera moved: told on the next frame (`reportCameras`), and as stopped once it holds still. */
export function cameraMoved(
  surface: ReportedSurface,
  post: (message: SurfaceCameraMessage) => void,
  timers: ReportTimers = pageTimers,
  /** The camera it stops at, from the one it held still at: placed on whole pixels, say. */
  settle: (camera: SurfaceCamera) => SurfaceCamera = camera => camera
): void {
  surface.unreported = true;
  timers.clear(surface.stillTimer);
  surface.stillTimer = timers.set(() => {
    surface.stillTimer = undefined;
    // The camera this sends is the latest: a frame not come yet has nothing left to tell.
    surface.unreported = false;
    surface.camera = settle(surface.camera);
    post({ type: 'surfaceCamera', id: surface.id, camera: surface.camera, moving: false, seq: surface.seq });
  }, STILL_MS);
}

/** Tells the worker every camera that moved since it was last told. */
export function reportCameras(
  surfaces: Iterable<ReportedSurface>,
  post: (message: SurfaceCameraMessage) => void
): void {
  for (const surface of surfaces) {
    if (surface.unreported) {
      surface.unreported = false;
      post({
        type: 'surfaceCamera',
        id: surface.id,
        camera: surface.camera,
        moving: true,
        seq: surface.seq,
        ...(surface.scrolls === true ? { leads: true as const } : {})
      });
    }
  }
}
