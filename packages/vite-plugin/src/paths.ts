/** A path that starts at a Windows drive or at a `\\server`, not at `/`. */
const WINDOWS = /^(?:[A-Za-z]:[\\/]|\\\\)/;

/** A Windows path with `/` between its parts, as Vite and TypeScript write it; any other is kept, `\` being a letter in its names. */
export function slashed(path: string): string {
  return WINDOWS.test(path) ? path.replaceAll('\\', '/') : path;
}

/**
 * A path from the root, made whole; a whole one is kept. On Windows a
 * whole path starts with its drive: taken as one from the root, a
 * tsconfig on another drive was looked for under the project, and the
 * catalog read there had no components.
 */
export function wholePath(root: string, path: string): string {
  return path.startsWith('/') || WINDOWS.test(path)
    ? slashed(path)
    : `${slashed(root).replace(/\/+$/, '')}/${path.replace(/^\.\//, '')}`;
}
