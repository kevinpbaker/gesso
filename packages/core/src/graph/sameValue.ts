/**
 * Whether a property's new value is the one it has: the same value, or a
 * plain object or array holding the same values. A component that renders
 * again writes `width={percent(100)}` as a new object each time, and a
 * frame's transform as a new one too; compared by identity, each was a
 * change, which laid the node out again and drew it whole. Mockz's stage
 * did on every press in Play, its frame and the page in it with it, and
 * the frame that opened a tray repainted and copied the whole canvas.
 *
 * Only plain objects and arrays are looked into, a few levels deep:
 * anything else (a class instance, a function, a stream) is the same only
 * as itself.
 */
export function sameValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (depth > 3 || typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index++) {
      if (!sameValue(a[index], b[index], depth + 1)) {
        return false;
      }
    }
    return true;
  }
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) {
    return false;
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) {
    return false;
  }
  for (const key of keys) {
    if (
      !Object.hasOwn(b, key) ||
      !sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], depth + 1)
    ) {
      return false;
    }
  }
  return true;
}
