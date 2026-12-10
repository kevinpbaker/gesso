import { BehaviorSubject, map } from 'rxjs';

import {
  Box,
  Column,
  ScrollView,
  transform,
  type UiChild,
  type UiPointerEvent
} from '../../packages/core/src/index.ts';
import { renderRoot, surfaceView } from '../../packages/framework/src/index.ts';
import type { Scene } from './scene.ts';
import { HEIGHT, WIDTH } from './scene.ts';
import { STRIPE, STRIPES, stripeCss } from './stripes.ts';

/**
 * The probe's render worker: one scene, named by the worker's name.
 *
 *   - `scroll`: a ScrollView over the stripes. The wheel goes to this
 *     worker and its wheel controller scrolls it.
 *   - `drag`: the stripes follow a pressed pointer, moved by this
 *     worker's handler, as a design tool moves a selected frame.
 *   - `surface`: the stripes on a camera surface. The page pans it, on
 *     the wheel and on a drag, without this worker.
 *
 * `?work=` (ms) spins in each render of the dragged column, standing in
 * for an app whose frame costs more than drawing a few boxes.
 */
const scene = (self.name || 'scroll') as Scene;
const work = Number(new URLSearchParams(self.location.search).get('work') ?? '0');

// The frames' times (`FrameMetrics.at`) are on this worker's clock: where it starts, on the shared one.
self.postMessage({ type: 'latencyProbeOrigin', origin: performance.timeOrigin });

function stripes(): UiChild[] {
  const children: UiChild[] = [];
  for (let index = 0; index < STRIPES; index++) {
    children.push(Box({ width: WIDTH, height: STRIPE, flexShrink: 0, backgroundColor: stripeCss(index) }));
  }
  return children;
}

function spin(ms: number): void {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    // standing in for an app's own work
  }
}

function scrollScene(): UiChild {
  return ScrollView(
    { width: WIDTH, height: HEIGHT, overflow: 'scroll', backgroundColor: '#101010' },
    Column({ width: WIDTH, flexShrink: 0 }, ...stripes())
  );
}

function dragScene(): UiChild {
  const top = new BehaviorSubject(-4000);
  let start: { y: number; top: number } | null = null;
  return Box(
    {
      width: WIDTH,
      height: HEIGHT,
      overflow: 'hidden',
      position: 'relative',
      backgroundColor: '#101010',
      onPointerDown: (event: UiPointerEvent) => {
        start = { y: event.y, top: top.value };
      },
      onPointerMove: (event: UiPointerEvent) => {
        if (start !== null && (event.buttons & 1) !== 0) {
          top.next(start.top + event.y - start.y);
        }
      },
      onPointerUp: () => {
        start = null;
      }
    },
    Column(
      {
        position: 'absolute',
        left: 0,
        top: top.pipe(
          map(value => {
            if (work > 0) spin(work);
            // Where the frame about to be drawn puts the stripes, for the page (see `main.ts`).
            self.postMessage({ type: 'latencyProbe', offset: -value, at: performance.timeOrigin + performance.now() });
            return value;
          })
        ),
        width: WIDTH
      },
      ...stripes()
    )
  );
}

function surfaceScene(): UiChild {
  const view = surfaceView('probe', { x: 0, y: -4000, scale: 1 });
  view.configure({ gestures: 'camera', minScale: 0.1, maxScale: 4 });
  return Box(
    {
      width: WIDTH,
      height: HEIGHT,
      overflow: 'hidden',
      position: 'relative',
      surface: 'probe',
      onPointerDown: () => view.beginDrag()
    },
    Column(
      {
        position: 'absolute',
        left: 0,
        top: 0,
        width: WIDTH,
        surfaceContent: true,
        transform: view.camera$.pipe(
          map(camera =>
            transform({ scaleX: camera.scale, scaleY: camera.scale, translateX: camera.x, translateY: camera.y })
          )
        )
      },
      ...stripes()
    )
  );
}

renderRoot(scene === 'drag' ? dragScene() : scene === 'surface' ? surfaceScene() : scrollScene());
