/**
 * `gesso-framework/export`: work an application gets out of the window
 * and into a file.
 *
 * An entry of its own, so a render worker that never exports carries
 * none of it. One that does can import it when it is first asked for,
 * with `await import('gesso-framework/export')`.
 */
export { exportSvg, type ExportedSvg, type ExportSvgOptions } from './exportSvg';
export type { ExportOptions, ExportReport } from './settleScene';
