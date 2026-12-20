/** How long a push plays, in ms. */
export const PUSH_MS = 1200;
/**
 * How long after a push the worker is held busy, and for how long: a second past the push's end, so a push
 * that started late on a loaded runner still ends while the page holds it (\`check-motion-lifts\`'s \`settled\`).
 */
export const STALL_AFTER_MS = 150;
export const STALL_MS = 2050;
