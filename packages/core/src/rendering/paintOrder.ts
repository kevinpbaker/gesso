import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';

/** What \`paintKey\` reads of the layout: the order \`zIndex\` gave a box's children, where it reordered them. */
export interface PaintOrderSource {
  recordFor(node: UiNode): { readonly paintOrder?: readonly UiNode[] | null } | undefined;
}

/**
 * Where a node is painted under the content, as the place of each box
 * on the way down among the children its parent paints (\`paintOrder\`
 * where \`zIndex\` reordered them, fragments opened): compared in turn,
 * the lower key is painted first. Null when the node is not under it.
 * \`indexes\` keeps each parent's children's places for the next node.
 */
export function paintKey(
  node: UiNode,
  content: UiNode,
  layout: PaintOrderSource,
  indexes: Map<UiNode, Map<UiNode, number>>
): number[] | null {
  const key: number[] = [];
  let child = node;
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at.type === UiNodeType.Fragment && at !== content) {
      continue;
    }
    let index = indexes.get(at);
    if (index === undefined) {
      index = new Map();
      const order = layout.recordFor(at)?.paintOrder;
      if (order != null) {
        for (const [place, painted] of order.entries()) {
          index.set(painted, place);
        }
      } else {
        const open = (parent: UiNode): void => {
          for (let next = parent.firstChild; next !== null; next = next.nextSibling) {
            if (next.type === UiNodeType.Fragment) {
              open(next);
            } else {
              index!.set(next, index!.size);
            }
          }
        };
        open(at);
      }
      indexes.set(at, index);
    }
    key.push(index.get(child) ?? 0);
    if (at === content) {
      return key.reverse();
    }
    child = at;
  }
  return null;
}

/** Orders two \`paintKey\`s: below zero when \`a\` is painted first. A box's key comes before its children's. */
export function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length && i < b.length; i++) {
    if (a[i] !== b[i]) {
      return a[i]! - b[i]!;
    }
  }
  return a.length - b.length;
}
