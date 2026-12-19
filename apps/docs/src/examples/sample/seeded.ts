/**
 * A source of numbers in `[0, 1)`, the shape `Math.random` has.
 *
 * Examples take one of these rather than calling `Math.random`, so the
 * same seed paints the same frame on every load, a still is the same
 * picture on every run, and a spec can name what is on screen.
 */
export type Random = () => number;

/**
 * A small seeded generator (mulberry32).
 *
 * Fast, a single 32-bit word of state, and good enough for sample data.
 * Each call to `seeded` starts a fresh sequence, so two calls with one
 * seed give two generators that agree number for number.
 */
export function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One item, each equally likely. Takes exactly one number from `random`. */
export function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

/**
 * One choice, in proportion to its `weight`.
 *
 * Takes exactly one number from `random`, so swapping it for `pick`
 * does not shift everything generated after it.
 */
export function pickWeighted<T extends { readonly weight: number }>(random: Random, choices: readonly T[]): T {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  let roll = random() * total;
  for (const choice of choices) {
    roll -= choice.weight;
    if (roll < 0) {
      return choice;
    }
  }
  return choices[choices.length - 1];
}

/** A whole number from `low` to `high`, both included. Takes exactly one number from `random`. */
export function integerBetween(random: Random, low: number, high: number): number {
  return low + Math.floor(random() * (high - low + 1));
}
