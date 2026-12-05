import { BehaviorSubject, type Observable } from 'rxjs';

import type { SurfaceCamera, SurfaceCameraMessage, SurfaceCommand, SurfaceOptions } from './SurfaceProtocol';

const DEFAULT_OPTIONS: SurfaceOptions = { gestures: 'camera', minScale: 0.01, maxScale: 4, dots: null };

/**
 * The worker's handle on one surface's camera, which the page owns.
 *
 * `camera$` is where the page last said it is: a frame or so behind what
 * is on screen while it moves. `set` asks the page to move it (a fit, a
 * jump to a frame); the page applies it and says so, as for its own moves.
 */
export class SurfaceView {
  private readonly current: BehaviorSubject<SurfaceCamera>;
  private readonly still = new BehaviorSubject(true);
  private options: SurfaceOptions = DEFAULT_OPTIONS;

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
    this.registry.send({ kind: 'set', id: this.id, camera });
  }

  configure(options: Partial<SurfaceOptions>): void {
    this.options = { ...this.options, ...options };
    this.registry.send({ kind: 'configure', id: this.id, ...this.options });
  }

  /** Lets the page pan with the pointer just pressed, until it is let go: no step of it waits for this thread. */
  beginDrag(): void {
    this.registry.send({ kind: 'drag', id: this.id });
  }

  /** @internal What the page reported. */
  receive(camera: SurfaceCamera, moving: boolean): void {
    if (!sameCamera(camera, this.current.value)) {
      this.current.next(camera);
    }
    if (this.still.value === moving) {
      this.still.next(!moving);
    }
  }

  /** @internal What a page that has just attached needs to catch up. */
  replay(): SurfaceCommand[] {
    return [
      { kind: 'configure', id: this.id, ...this.options },
      { kind: 'set', id: this.id, camera: this.current.value }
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

  /** @internal */
  receive(message: SurfaceCameraMessage): void {
    this.views.get(message.id)?.receive(message.camera, message.moving);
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
