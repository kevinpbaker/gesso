/**
 * `gesso-core/export`: a laid-out tree as a file's shapes and text.
 *
 * An entry of its own, imported by the applications that export and by
 * no others: a render worker loads all of its code before its first
 * frame, and none of this is needed to draw one. Most applications want
 * `gesso-framework/export`, which lays a component out and calls this.
 */
export { recordScene, measuringContext, type RecordSceneOptions, type SceneBox } from './export/recordScene';
export { writeSvg, type SvgFontFace, type WriteSvgOptions } from './export/svgWriter';
export { writePdf, type WritePdfOptions } from './export/pdfWriter';
export type { Deflate } from './export/pdfFile';
export type { RasterCanvasFactory } from './export/rasterItems';
export { GlyphTracer, type GlyphPixels, type GlyphOutline, type TraceCanvas } from './export/glyphOutlines';
export type { TextGauge } from './export/VectorContext';
export type {
  VectorBounds,
  VectorClip,
  VectorColor,
  VectorDrawn,
  VectorGradient,
  VectorGroupItem,
  VectorImageItem,
  VectorItem,
  VectorMask,
  VectorMatrix,
  VectorPaint,
  VectorPath,
  VectorPathItem,
  VectorScene,
  VectorStroke,
  VectorTextItem,
  VectorTextStyle
} from './export/VectorScene';
export {
  dataUrl,
  encodeImages,
  type EncodeCanvas,
  type EncodedImage,
  type EncodeImagesOptions
} from './export/encodeImages';
export { blankCanvas } from './export/recordScene';
export { groupAt, paginate, stretchOf, type PageStretch } from './export/paginate';
