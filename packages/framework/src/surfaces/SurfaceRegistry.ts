import { BehaviorSubject, type Observable } from 'rxjs';

import type { SurfaceCamera, SurfaceCameraMessage, SurfaceCommand, SurfaceOptions } from './SurfaceProtocol';

const DEFAULT_OPTIONS: SurfaceOptions = { gestures: 'camera', minScale: 0.01, maxScale: 4, dots: null };

/**
 * The worker's handle on one surface's camera, which the page owns.
 *
 * `camera$` is where the page last said it is: a frame or so behind what
 * is on screen while it moves. `set` asks the page to move it (a fit, a
 * jump to a frame); the page applies it and says so, as for its own moves.
 *
 * The page says so a frame or more after the set, by which time this
 * may have set the camera again: a list the worker scrolls on the wheel
 * sets it every frame. A report of where an older set put the camera is
 * not a move of the page's, and taken as one it pulled the camera back,
 * which a scroll in flight read as another hand on it and stopped: a
 * 120 px notch over a form field scrolled anywhere from 9 to 120 px
 * (2026-12-21). So each set is counted, the page says the last it
 * applied, and a report from before the last set is dropped.
 */
export class SurfaceView {
  private readonly current: BehaviorSubject<SurfaceCamera>;
  private readonly still = new BehaviorSubject(true);
  private options: SurfaceOptions = DEFAULT_OPTIONS;
  /** The sets sent: the last one's \`seq\`. */
  private sets = 0;

  readonly camera$: Observable<SurfaceCamera>;
  /** False while the page is moving the camera. */
  readonly still$: Observable<boolean>;

  constructor(
    readonly id: string,
    initial: SurfaceCamera,
    private readonly registry: SurfaceRegistry
  ) {
    this.current = new BehaviorSubject(initial);
    this.camera$ = this.current as Observable<SurfaceCamera>;
    this.still$ = this.still as Observable<boolean>;
  }

  get camera(): SurfaceCamera {
    return this.current.value;
  }

  set(camera: SurfaceCamera): void {
    if (sameCamera(camera, this.current.value)) {
      return;
    }
    this.current.next(camera);
    this.sets += 1;
    this.registry.send({ kind: 'set', id: this.id, camera, seq: this.sets });
  }

  configure(options: Partial<SurfaceOptions>): void {
    this.options = { ...this.options, ...options };
    this.registry.send({ kind: 'configure', id: this.id, ...this.options });
  }

  /**
   * @internal Its options and its camera, sent as they are: for a page
   * whose pixels are not the size they were (`UiScaleBoundary`). A set
   * like any other, so a report from before it is dropped.
   */
  resend(): void {
    this.registry.send({ kind: 'configure', id: this.id, ...this.options });
    this.sets += 1;
    this.registry.send({ kind: 'set', id: this.id, camera: this.current.value, seq: this.sets });
  }

  /** Lets the page pan with the pointer just pressed, until it is let go: no step of it waits for this thread. */
  beginDrag(): void {
    this.registry.send({ kind: 'drag', id: this.id });
  }

  /** @internal What the page reported, after the set numbered \`seq\`; whether it was taken (it is newer than the last set). */
  receive(camera: SurfaceCamera, moving: boolean, seq: number): boolean {
    if (seq < this.sets) {
      return false;
    }
    if (!sameCamera(camera, this.current.value)) {
      this.current.next(camera);
    }
    if (this.still.value === moving) {
      this.still.next(!moving);
    }
    return true;
  }

  /** @internal What a page that has just attached needs to catch up. */
  replay(): SurfaceCommand[] {
    return [
      { kind: 'configure', id: this.id, ...this.options },
      { kind: 'set', id: this.id, camera: this.current.value, seq: this.sets }
    ];
  }
}

/** The surfaces of the app running in this worker, and the line to the page. */
export class SurfaceRegistry {
  private readonly views = new Map<string, SurfaceView>();
  private sink: ((command: SurfaceCommand) => void) | null = null;

  /** The surface with this id, made the first time with `initial` as its camera. */
  view(id: string, initial: SurfaceCamera = { x: 0, y: 0, scale: 1 }): SurfaceView {
    let view = this.views.get(id);
    if (view === undefined) {
      view = new SurfaceView(id, initial, this);
      this.views.set(id, view);
      if (this.sink !== null) {
        for (const command of view.replay()) {
          this.sink(command);
        }
      }
    }
    return view;
  }

  /** @internal The render root's line to the page; what was asked before it existed is sent now. */
  attach(sink: ((command: SurfaceCommand) => void) | null): void {
    this.sink = sink;
    if (sink !== null) {
      for (const view of this.views.values()) {
        for (const command of view.replay()) {
          sink(command);
        }
      }
    }
  }

  /** @internal */
  send(command: SurfaceCommand): void {
    this.sink?.(command);
  }

  /** @internal Whether the report was taken: false for one from before the worker's last set (see \`SurfaceView\`). */
  receive(message: SurfaceCameraMessage): boolean {
    return this.views.get(message.id)?.receive(message.camera, message.moving, message.seq) ?? true;
  }
}

/** One per worker: a worker runs one app. */
export const surfaces = new SurfaceRegistry();

/** The camera of the surface with this id (see the `surface` property). */
export function surfaceView(id: string, initial?: SurfaceCamera): SurfaceView {
  return surfaces.view(id, initial);
}

function sameCamera(a: SurfaceCamera, b: SurfaceCamera): boolean {
  return a.x === b.x && a.y === b.y && a.scale === b.scale;
}
