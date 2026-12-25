/**
 * How long a push plays, in ms.
 *
 * Its motion starts on the frame that takes the click, and the page plays it from the frame that sends its
 * lifts, which on a runner with no GPU can come most of a second later: drawing the screens at rest there reads
 * the canvas back (\`CoveredClip\`) and waits on a software GPU, 0.1 to 0.8 s on a 4-core machine and over a
 * second on CI. Long enough that what is left of it once the page has it can still be seen moving: CI has had the
 * lifts 1.5 s after the click, and their landing pictures come a slow frame or two after that.
 */
export const PUSH_MS = 3000;
/**
 * How long after a push the worker is held busy, and for how long: a second past the push's end, so a push
 * that started late on a loaded runner still ends while the page holds it (\`check-motion-lifts\`'s \`settled\`).
 * The stall waits for the push's first frame however long it takes, as a timer in the worker does.
 */
export const STALL_AFTER_MS = 150;
export const STALL_MS = PUSH_MS + 850;
/** The channel the worker says on that a stall starts, as a `Stall`. */
export const STALL_CHANNEL = 'lift-probe';
export interface Stall {
  /** When it starts, in ms since the epoch. */
  readonly at: number;
  /** How long after the click the worker's first frame was sent, in ms; null when none was before the stall. */
  readonly firstFrame: number | null;
}
