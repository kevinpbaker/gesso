import type { ComponentType } from '../FunctionComponent';

/**
 * The pictures an application draws off the render worker, by name.
 * Each is a component that takes plain data (what structured clone
 * carries), since its inputs cross threads.
 */
export type PictureRegistry = Readonly<Record<string, ComponentType>>;

/**
 * Names the pictures an application draws on a picture worker. The
 * picture worker's entry draws them (`pictureRoot`), and `Picture` asks
 * for one by its name.
 *
 * ```ts
 * export const pictures = definePictures({ FlowStep, Thumbnail });
 * ```
 */
export function definePictures<T extends PictureRegistry>(pictures: T): T {
  return pictures;
}
