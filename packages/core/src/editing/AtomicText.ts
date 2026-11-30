import type { UiTextRange } from '../properties/UiTextStyle';

/**
 * Atomic runs: text a field draws, which the caret treats as one
 * character. A tag chip in a translation, a mention, a formula
 * reference: the person can move it, select it and delete it, but never
 * put the caret inside it, so they can never type into it or break it.
 *
 * Every rule comes down to one step. An offset strictly inside an
 * atomic run is moved to one of its ends: the end a move or a delete is
 * going toward, or the nearer end for a press, an up or down move and
 * anything else with no direction. Runs that touch are separate atoms,
 * so the caret can stop between two chips.
 */

/** The atomic range an offset is strictly inside, if any. */
export function atomAround(atoms: readonly UiTextRange[], offset: number): UiTextRange | undefined {
  for (const range of atoms) {
    if (offset <= range.start) {
      return undefined;
    }
    if (offset < range.end) {
      return range;
    }
  }
  return undefined;
}

/**
 * An offset moved out of an atomic run: to its end when `direction` is
 * 1, its start when -1, and the nearer end (the end on a tie) when 0.
 * Any other offset as it is.
 */
export function outOfAtom(atoms: readonly UiTextRange[], offset: number, direction: -1 | 0 | 1): number {
  const range = atomAround(atoms, offset);
  if (range === undefined) {
    return offset;
  }
  if (direction === 0) {
    return offset - range.start < range.end - offset ? range.start : range.end;
  }
  return direction < 0 ? range.start : range.end;
}

/** A range widened to whole atoms at both ends. */
export function widenToAtoms(atoms: readonly UiTextRange[], start: number, end: number): [number, number] {
  return [outOfAtom(atoms, start, -1), outOfAtom(atoms, end, 1)];
}
