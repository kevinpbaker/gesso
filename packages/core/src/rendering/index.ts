export { Canvas2DRenderer, traceRoundedRect } from './canvas2d/Canvas2DRenderer';
export type { Canvas2DRendererOptions } from './canvas2d/Canvas2DRenderer';
export type { Canvas2DContext } from './canvas2d/Canvas2DContext';
export type { LayerCanvasFactory } from './canvas2d/LayerCanvas';
export type { ScrollLayerStats } from './canvas2d/ScrollLayers';
export type { FrameDamageStats } from './FrameDamage';
export { CanvasSurface, createCanvasSurface } from './canvas2d/CanvasSurface';
export type { CanvasSurfaceOptions } from './canvas2d/CanvasSurface';
export type { CanvasHost } from './canvas2d/CanvasSurface';
export { CanvasTextMeasurer } from './canvas2d/CanvasTextMeasurer';
export { LayoutInspector, INSPECTOR_HEAT_MS } from './LayoutInspector';
export type { InspectorOverlay, LayoutInspectorOptions } from './LayoutInspector';
export { drawOverlayShapes, labelOrigin, LABEL_PADDING_X } from './OverlayShapes';
export type { OverlayShape } from './OverlayShapes';
export {
  decorationColor,
  decorationPieces,
  decorationRect,
  hasDecorationPhase,
  paintsAfterChildren
} from './Decorations';
export type { DecorationShape, DecorationFill, DecorationStroke, DecorationRect } from './Decorations';
export { DefaultImageResolver } from './ImageResolver';
export type { ImageResolver, DefaultImageResolverOptions } from './ImageResolver';
export { FetchQueue, FetchTimeoutError, hostOf, isInPlaceSource, sharedFetchQueue } from './FetchQueue';
export type { FetchPriority, FetchQueueOptions, FetchTaskOptions, QueuedFetch } from './FetchQueue';
export { parseSvg } from './svg/SvgDocument';
export type { SvgDocument, SvgRect } from './svg/SvgDocument';
export { drawSvg, svgPaint } from './svg/SvgDraw';
export type { SvgDrawOptions, SvgFit } from './svg/SvgDraw';
export { DefaultSvgResolver, isSvgSource } from './svg/SvgResolver';
export type { SvgResolver, DefaultSvgResolverOptions } from './svg/SvgResolver';
export { IconRasterizer, iconKey } from './IconRasterizer';
export type { IconSpec, IconRasterizerOptions, IconCanvas, IconContext } from './IconRasterizer';
export {
  createPaintState,
  paintStateOf,
  resolvePaintState,
  isPaintVisible,
  normalizeTextAlign,
  normalizeVerticalAlign,
  computeObjectFitRect,
  colorToCss,
  DEFAULT_FONT_SIZE,
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONT_WEIGHT,
  DEFAULT_TEXT_COLOR,
  DEFAULT_LINE_HEIGHT_FACTOR
} from './PaintState';
export type { PaintState, UiImage, TextAlign, VerticalAlign, ObjectFit } from './PaintState';
export { paintValuesEqual, pathValuesEqual, inputsEqual } from './PaintSurface';
export { measurePaintText, paintTextMetrics, type PaintTextMetrics } from './PaintFont';
export type {
  PaintSurface,
  PaintBox,
  PaintFillRule,
  PaintLineCap,
  PaintLineJoin,
  PaintBlendMode,
  PaintMaskMode,
  PaintTextAlign,
  PaintTextStyle,
  UiPaint,
  UiPath
} from './PaintSurface';
export { PaintRecorder, replayPaint, EMPTY_RECORDING } from './PaintRecording';
export type { PaintOp, PaintRecording } from './PaintRecording';
export { tracePathData } from './PaintPathData';
export { PaintTarget } from './PaintTarget';
export type {
  PaintContext2D,
  PaintDeviceRect,
  PaintGradient,
  PaintLayers,
  PaintMatrix,
  PaintPixels,
  PaintResolver
} from './PaintTarget';
export { PaintPictureCache, paintPictures } from './PaintPicture';
export type { PaintCanvas, PaintCanvasFactory, PaintStats, ZoomedPictureMemory } from './PaintPicture';
export { parseTransform } from '../properties/UiTransform';
export type { UiTransform } from '../properties/UiTransform';
export type { LayoutReader, RenderChanges, RenderContext } from './RenderContext';
export {
  layoutTextLines,
  drawText,
  buildFontString,
  runFontString,
  applyCanvasTextStyle,
  createCanvasTextStyle,
  runCanvasStyleInto,
  fillTextRects,
  textRunBackgrounds,
  textRunDecorations
} from './TextRenderer';
export {
  registerFontStack,
  fontStackFor,
  bumpFontStack,
  clearFontStacks,
  tabularFamilyName,
  declaredFontMetrics
} from './FontStacks';
export type { FontStackOptions, DeclaredFace } from './FontStacks';
export type { TextLinePlacement, PlacedTextRun, TextRunRect, CanvasTextStyle, SpanPaint } from './TextRenderer';
export type { PaintBoxShadow, PaintTextSpan } from './PaintState';
export type { UiRenderer, RendererBackend } from './UiRenderer';
export type { UiKeptPicture } from './UiKeptPicture';
export type {
  SurfaceBoxUpdate,
  SurfaceClip,
  SurfaceFrameUpdate,
  SurfaceLayerUpdate,
  SurfaceStick
} from './SurfaceLayers';
export { allowOwnSurface, clipsThatCut, surfaceIdOf } from './SurfaceLayers';
export {
  composeLift,
  holdsNestedLifts,
  motionLiftOf,
  motionLiftWithin,
  motionLiftReach,
  poseMatrix,
  setMotionLift,
  type MotionLift,
  type LiftPose,
  type LiftRect,
  type MotionLiftChannel,
  type MotionLiftLayer,
  type MotionLiftRefusal,
  type SurfaceLiftUpdate
} from './MotionLift';
export { compareKeys, paintKey, type PaintOrderSource } from './paintOrder';
export {
  DisplayListRecorder,
  displayListDraws,
  replayDisplayList,
  type DisplayGradient,
  type DisplayOp,
  type SurfaceListUpdate
} from './canvas2d/DisplayList';
export {
  collectHoverBoxes,
  HOVER_BOX_STRIDE,
  HoverMatrix,
  pickHoverBox,
  type HoverTransformer,
  type SurfaceHoverRoot,
  type SurfaceHoverUpdate
} from './canvas2d/SurfaceHover';
export { ChildIndex } from './ChildIndex';
export type { ChildIndexOptions } from './ChildIndex';
export { WebGPURenderer } from './webgpu/WebGPURenderer';
export type { WebGPURendererOptions, RenderHooks, DrawStats, CapturedFrame } from './webgpu/WebGPURenderer';
export { createWebGPUSurface, WebGPUSurface } from './webgpu/WebGPUSurface';
export type { WebGPUCanvasHost } from './webgpu/WebGPUSurface';
export { WebGPUError } from './webgpu/WebGPUError';
export { initializeWebGPU, isWebGPUAvailable } from './webgpu/WebGPUDevice';
export {
  buildRenderList,
  createTextCache,
  textRuns,
  glyphCount,
  INSTANCE_STRIDE_FLOATS,
  INSTANCE_STRIDE_BYTES,
  TEXTURED_STRIDE_FLOATS,
  TEXTURED_STRIDE_BYTES,
  CLIP_STRIDE_FLOATS,
  CLIP_STRIDE_BYTES,
  NO_CLIP_INDEX,
  CommandKind,
  PrimitiveKind
} from './webgpu/WebGPURenderData';
export type {
  RenderList,
  RenderCommand,
  PrimitiveCommand,
  GlyphCommand,
  ImageCommand,
  TextRunDraw,
  RenderTextCache,
  ScissorRect,
  Affine
} from './webgpu/WebGPURenderData';
export { WebGPUTextureCache } from './webgpu/WebGPUTextureCache';
export { WebGPUGlyphAtlas, GLYPH_SUBPIXEL_PHASES } from './webgpu/WebGPUGlyphAtlas';
export type { GlyphSlot, GlyphUpload } from './webgpu/WebGPUGlyphAtlas';
export { GlyphShaper } from './webgpu/WebGPUGlyphShaper';
export { WebGPUGlyphPages } from './webgpu/WebGPUGlyphPages';
