const colors = new Map<string, [number, number, number, number] | null>();

/** A CSS colour as straight RGBA from 0 to 1, read once through a 2D canvas. */
export function parseColor(css: string): [number, number, number, number] | null {
  let color = colors.get(css);
  if (color === undefined) {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    color = null;
    if (context !== null) {
      context.canvas.width = 1;
      context.canvas.height = 1;
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      color = a === 0 ? [0, 0, 0, 0] : [r! / 255, g! / 255, b! / 255, a! / 255];
    }
    colors.set(css, color);
  }
  return color;
}
