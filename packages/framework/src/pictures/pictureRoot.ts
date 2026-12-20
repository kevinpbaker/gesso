import type { PictureRegistry } from './definePictures';
import { isPicturePortMessage, type RenderToPictureMessage } from './PictureProtocol';

/** Where a picture worker listens: its own scope, or a port in a spec. */
export interface PictureWorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
}

/**
 * The entry of a picture worker: draws the pictures the render worker
 * asks for, off the render worker's thread, and sends each back as an
 * `ImageBitmap`.
 *
 * ```ts
 * // app.picture.worker.ts
 * import { pictureRoot } from 'gesso-framework/pictures';
 * import { pictures } from './pictures';
 *
 * pictureRoot(pictures);
 * ```
 *
 * The page gives it its end of a channel to the render worker
 * (`createApp({ pictureWorker })`). It draws a picture at a time, those
 * in view before those near it, in the theme, scheme and fonts the
 * render worker has where the picture is shown.
 */
export function pictureRoot(pictures: PictureRegistry, scope: PictureWorkerScope = self as PictureWorkerScope): void {
  scope.addEventListener('message', event => {
    if (isPicturePortMessage(event.data)) {
      servePictures(pictures, event.data.port);
    }
  });
}

/**
 * Draws what one port asks for. A spec gives it one end of a `MessageChannel`.
 *
 * The drawer is loaded with `import()`, as a render worker with no picture
 * worker loads it: imported here, a package build would put it, and the
 * engine it draws with, in the file every render worker loads first.
 */
export function servePictures(pictures: PictureRegistry, port: MessagePort): void {
  const drawer = import('./PictureDrawer').then(
    ({ PictureDrawer }) => new PictureDrawer(pictures, (message, transfer = []) => port.postMessage(message, transfer))
  );
  port.addEventListener('message', (event: MessageEvent<RenderToPictureMessage>) => {
    void drawer.then(each => each.receive(event.data));
  });
  port.start();
}
