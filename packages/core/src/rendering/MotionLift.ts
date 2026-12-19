import type { AnimationTrack } from '../animation/AnimationTrack';
import type { UiNode } from '../graph/UiNode';

/** One channel of a motion lifted to the page: where it stands, or the track it is moving on. */
export type MotionLiftChannel = number | AnimationTrack;

/**
 * One motion layer on a node (see \`motion\`), channel by channel. The
 * page composes the layers as \`MotionComposer\` does: translations and
 * rotations add, scales and opacities multiply.
 */
export interface MotionLiftLayer {
  readonly opacity: MotionLiftChannel;
  readonly x: MotionLiftChannel;
  readonly y: MotionLiftChannel;
  readonly scaleX: MotionLiftChannel;
  readonly scaleY: MotionLiftChannel;
  readonly rotate: MotionLiftChannel;
}

/**
 * A node's motion as the page plays it: its layers, about its centre.
 * Each track's \`startedAt\` is on the wall clock (\`performance.timeOrigin\`
 * plus the frame time), the one clock the worker and the page share.
 */
export interface MotionLift {
  readonly pivotX: number;
  readonly pivotY: number;
  readonly layers: readonly MotionLiftLayer[];
}

const lifts = new WeakMap<UiNode, MotionLift>();

/**
 * Lifts a node to the page while its transform and opacity are moving, or
 * puts it back with null. Lifted, the renderer draws the node once, at
 * rest, sends the picture with the motion, and leaves it off its own
 * canvas; the page moves and fades the picture on its own frame. Whether
 * the node may be lifted is the caller's question (\`MotionLifts\` in the
 * framework); the renderer only refuses where it cannot place it.
 * Returns whether it changed.
 */
export function setMotionLift(node: UiNode, lift: MotionLift | null): boolean {
  const had = lifts.get(node);
  if (lift === null) {
    lifts.delete(node);
    return had !== undefined;
  }
  lifts.set(node, lift);
  return had === undefined || JSON.stringify(had) !== JSON.stringify(lift);
}

/** The motion a node is lifted to the page with; see \`setMotionLift\`. */
export function motionLiftOf(node: UiNode): MotionLift | undefined {
  return lifts.get(node);
}
