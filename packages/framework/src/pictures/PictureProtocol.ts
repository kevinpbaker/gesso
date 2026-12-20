import type { UiTheme } from 'gesso-core';

import type { ColorScheme } from '../app/colorScheme';
import type { FontFamilyDeclaration } from '../app/FontService';

/** Plain data a picture is drawn from: what structured clone carries. */
export type PictureInputs = Readonly<Record<string, unknown>>;

/** From the render worker to the picture worker. */
export type RenderToPictureMessage =
  /** Font families the application declared since the last: the picture worker declares them too. */
  | { readonly type: 'fonts'; readonly fonts: readonly FontFamilyDeclaration[] }
  | {
      readonly type: 'draw';
      readonly id: number;
      readonly name: string;
      readonly inputs: PictureInputs;
      /** In logical pixels. */
      readonly width: number;
      readonly height: number;
      /** Device pixels per logical pixel, UI scale included. */
      readonly scale: number;
      /** The theme where the picture is shown, and the shell's scheme, so it looks as it would drawn there. */
      readonly theme: UiTheme | undefined;
      readonly colorScheme: ColorScheme;
      /** Lower first: 0 in view, 1 near it. */
      readonly priority: number;
    }
  | { readonly type: 'cancel'; readonly id: number };

/** From the picture worker to the render worker. */
export type PictureToRenderMessage =
  | { readonly type: 'drawn'; readonly id: number; readonly bitmap: ImageBitmap }
  | { readonly type: 'failed'; readonly id: number; readonly message: string };

/** The message the page sends a picture worker with its end of the render worker's channel. */
export interface PicturePortMessage {
  readonly type: 'gesso:picturePort';
  readonly port: MessagePort;
}

export function isPicturePortMessage(data: unknown): data is PicturePortMessage {
  return typeof data === 'object' && data !== null && (data as { type?: unknown }).type === 'gesso:picturePort';
}
