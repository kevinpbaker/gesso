/**
 * What an `Image` with an SVG source needs and no other node does: the
 * reader and the painter. `loadSvgDrawing` imports it with `import()`.
 */
export { parseSvg } from './SvgDocument';
export { svgPaint } from './SvgDraw';
