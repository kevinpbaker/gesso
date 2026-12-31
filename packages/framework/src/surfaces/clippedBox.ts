import type { SurfaceClip } from 'gesso-core/internal';

/**
 * What of a surface's box its clips leave, as a rectangle in device
 * pixels, the scissor's: null when they leave none of it.
 */
export function clippedBox(
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  clips: readonly SurfaceClip[] | undefined
): { x: number; y: number; width: number; height: number } | null {
  let left = box.x;
  let top = box.y;
  let right = box.x + box.width;
  let bottom = box.y + box.height;
  for (const clip of clips ?? []) {
    left = Math.max(left, clip.x);
    top = Math.max(top, clip.y);
    right = Math.min(right, clip.x + clip.width);
    bottom = Math.min(bottom, clip.y + clip.height);
  }
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}
