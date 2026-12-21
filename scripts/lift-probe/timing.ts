/**
 * How long a push plays, in ms.
 *
 * Its motion starts on the frame that takes the click, and the page plays it from the frame that sends its
 * lifts, which on a runner with no GPU can come most of a second later: drawing the screens at rest there reads
 * the canvas back (\`CoveredClip\`) and waits on a software GPU, 0.1 to 0.8 s on a 4-core machine and over a
 * second on CI. Long enough that what is left of it once the page has it can still be seen moving.
 */
export const PUSH_MS = 2000;
/**
 * How long after a push the worker is held busy, and for how long: a second past the push's end, so a push
 * that started late on a loaded runner still ends while the page holds it (\`check-motion-lifts\`'s \`settled\`).
 * The stall waits for the push's first frame however long it takes, as a timer in the worker does.
 */
export const STALL_AFTER_MS = 150;
export const STALL_MS = 2850;
