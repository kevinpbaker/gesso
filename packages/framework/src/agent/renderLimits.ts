// The picture size limits of `render_frame`, in a module of their own: the agent's tool list (ui.ts) names
// them, and it is loaded where nothing is drawn, such as a desktop app's main process. render.ts pulls in
// the whole drawing graph (themes, components, renderFrame); importing a value from it there put that graph
// in the main process's bundle, where Bun's bundler left Gesso's theme modules uninitialised, and the
// desktop app failed on start ("parseCache.get" of undefined).

/**
 * The most device pixels `render_frame` draws unless asked for more: a
 * phone screen (390 by 844) at 1x is about a third of it. Its picture
 * was over a megabyte at 2x, which is more than some clients take in
 * one answer, so a scale above 1 is lowered to fit this.
 */
export const RENDER_MAX_PIXELS = 1_000_000;

/** The most `maxPixels` an agent can ask for. */
export const RENDER_MAX_PIXELS_LIMIT = 8_000_000;

/**
 * A whole number as the tools write one, `1,000,000`.
 *
 * By hand rather than with `toLocaleString`: the tool list is built as
 * its module loads, and the first number an engine formats makes it
 * start its locale data, which took longer than loading all the other
 * agent code.
 */
export function grouped(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+$)/g, ',');
}
