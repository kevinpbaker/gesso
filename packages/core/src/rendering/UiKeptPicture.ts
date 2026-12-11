/** A copy of a node's kept pixels (`RasterCache.pictureOf`), placed in the node's layout coordinates. */
export interface UiKeptPicture {
  readonly bitmap: ImageBitmap;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
