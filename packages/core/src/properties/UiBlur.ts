import type { UiNode } from '../graph/UiNode';

/**
 * A node's `blur`, as the radius its whole subtree is blurred by: above zero, or 0 for none. A `paint` element's
 * `blur` blurs its picture alone and is read where the picture is drawn; this is for everything else.
 */
export function subtreeBlurOf(node: UiNode): number {
  const value = node.properties.get('blur');
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
