import type { ColorScheme } from '../app/colorScheme';
import type { FontFamilyDeclaration } from '../app/FontService';
import type { PictureRegistry } from './definePictures';

/**
 * Where a runtime's pictures (`Picture`) are drawn, and what they are
 * drawn in. The runtime registers one and fills it in; the picture
 * code reads it, and is loaded only by an application that shows a
 * picture, so a runtime with none carries only this.
 */
export class PictureChannel {
  /** The render worker's end of the channel to the picture worker, when the page started one. */
  port: MessagePort | undefined = undefined;
  /** The pictures, to draw on this thread when there is no picture worker (`renderRoot(App).usePictures`). */
  load: (() => Promise<PictureRegistry>) | undefined = undefined;
  /** Device pixels per logical pixel now. */
  pixelRatio: () => number = () => 1;
  /** The scheme the shell has now. */
  colorScheme: () => ColorScheme = () => 'light';
  /** The font families the application has declared, in the order it declared them. */
  fonts: () => readonly FontFamilyDeclaration[] = () => [];
  /** The picture code's own state, made by the first picture shown (`PictureService.of`). */
  service: unknown = undefined;
}
