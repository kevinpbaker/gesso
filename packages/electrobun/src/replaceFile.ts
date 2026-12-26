/**
 * Writes a file so that the one it replaces is whole until the new one is.
 *
 * Writing straight over a file empties it first. A disk that fills part
 * way, or an application that ends, then leaves neither the old file nor
 * the new. So the new one is written beside it, under a name of its own,
 * put on the disk, and moved over it, which a file system does whole or
 * not at all.
 *
 * What a person sees of the file stays as it was: a link still leads to
 * it, and it keeps its permissions and its owner. Some files cannot be
 * moved over without losing that, or at all: one with a second name (a
 * hard link), one owned by someone else, one in a folder that takes no
 * new file, one Windows holds open. Those are copied first, then written
 * in place, and put back from the copy if that fails.
 *
 * Not kept, where the file is moved over: a macOS file's tags, and
 * permissions given to it alone on Windows, which come from the folder.
 */

/** A file's facts, as far as this uses them. */
interface FileFacts {
  readonly size: number;
  readonly mode: number;
  readonly uid: number;
  readonly gid: number;
  readonly nlink: number;
  isFile(): boolean;
}

/** An open file, as far as this uses one. */
interface OpenFile {
  write(bytes: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesWritten: number }>;
  truncate(length: number): Promise<void>;
  sync(): Promise<void>;
  close(): Promise<void>;
}

/** Node's modules, as far as this uses them. */
export interface ReplaceModules {
  readonly fs: {
    open(path: string, flags: string, mode?: number): Promise<OpenFile>;
    stat(path: string): Promise<FileFacts>;
    access(path: string, mode: number): Promise<void>;
    realpath(path: string): Promise<string>;
    readlink(path: string): Promise<string>;
    readFile(path: string): Promise<Uint8Array>;
    writeFile(path: string, contents: string | Uint8Array): Promise<void>;
    copyFile(from: string, to: string): Promise<void>;
    rename(from: string, to: string): Promise<void>;
    chmod(path: string, mode: number): Promise<void>;
    chown(path: string, uid: number, gid: number): Promise<void>;
    mkdtemp(prefix: string): Promise<string>;
    rm(path: string, options: { force: true; recursive?: true }): Promise<void>;
  };
  readonly paths: {
    dirname(path: string): string;
    extname(path: string): string;
    join(...parts: string[]): string;
    resolve(...parts: string[]): string;
  };
  /** The system's folder for temporary files. */
  tmpdir(): string;
  /** `process.platform`. */
  readonly platform: string;
}

/** `fs.constants.W_OK`. */
const WRITABLE = 2;
/** What a move over a file fails with where the file may still be written in place. */
const NOT_MOVED: ReadonlySet<string> = new Set(['EPERM', 'EACCES', 'EBUSY', 'EXDEV', 'EEXIST']);
/** What making a file fails with whichever folder it is in: no fault of the folder's. */
const NO_ROOM: ReadonlySet<string> = new Set(['ENOSPC', 'EDQUOT', 'EMFILE', 'ENFILE', 'EIO']);
/** What putting a file on the disk fails with where the file system has no way to. */
const NO_SYNC: ReadonlySet<string> = new Set(['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EPERM', 'EACCES']);
/** How long to wait between tries to move over a file that Windows says is in use: a virus scanner lets go soon. */
const TRIES_MS: readonly number[] = [20, 50, 100, 200, 400];
/** How long a file that was still being written when its writer returned has to hold still, and the longest it is given. */
const STILL_MS = 500;
const WRITTEN_MS = 10_000;

/**
 * Writes `contents` to `path`, in place of the file there if there is
 * one, which is left as it was if this fails:
 *
 *   await replaceFile(path, csv);
 *
 * What `electrobunNative`'s `writeFile` should be, and what a main
 * process should save a person's file with itself. Rejects with why it
 * could not.
 */
export async function replaceFile(path: string, contents: string | Uint8Array): Promise<void> {
  const modules = replaceModules();
  if (modules === null) {
    throw new Error('This process cannot write files.');
  }
  const size = typeof contents === 'string' ? new TextEncoder().encode(contents).length : contents.length;
  await replaceFileWith(path, size, staged => modules.fs.writeFile(staged, contents), modules);
}

/**
 * Has `write` write a new file and puts it in place of `path`.
 *
 * `write` is given the path of a new file, in the folder `path` is in
 * where that takes one, with the same extension. `size` is how many
 * bytes it was handed, to tell when one that returns no promise is done.
 */
export async function replaceFileWith(
  path: string,
  size: number,
  write: (staged: string) => unknown,
  modules: ReplaceModules
): Promise<void> {
  const { fs, paths } = modules;
  const target = await followed(path, modules);
  const old = await factsOf(target, fs);
  if (old !== undefined && !old.isFile()) {
    // A folder, which says for itself why not; a device or a pipe, which holds nothing to keep.
    await write(path);
    return;
  }
  // A file the person may not write is not to be replaced because its folder would let it be.
  if (old !== undefined) await fs.access(target, WRITABLE);

  const extension = paths.extname(target);
  const name = `.gesso-save-${uniqueName()}${extension.length > 16 ? '' : extension}`;
  const beside = paths.join(paths.dirname(target), name);
  const taken = await made(beside, old === undefined ? 0o666 : 0o600, fs);
  if (!taken && old === undefined) {
    // Nothing there to lose, and a folder that takes no new file under this name says why under its own.
    await write(path);
    return;
  }
  const elsewhere = taken ? null : await fs.mkdtemp(paths.join(modules.tmpdir(), 'gesso-save-'));
  const staged = elsewhere === null ? beside : paths.join(elsewhere, name);
  let kept = false;
  try {
    await written(staged, size, write, fs);
    await flushed(staged, fs);
    if (taken && (await matched(staged, old, fs)) && (await moved(staged, target, old !== undefined, modules))) {
      await flushed(paths.dirname(target), fs, 'r').catch(() => {});
      return;
    }
    const copy = `${staged}.old`;
    try {
      await overwritten(target, staged, copy, old!.size, fs);
    } catch (error) {
      kept = error instanceof NotPutBack;
      throw error;
    } finally {
      if (!kept) await fs.rm(copy, { force: true }).catch(() => {});
    }
  } finally {
    await fs.rm(staged, { force: true }).catch(() => {});
    if (elsewhere !== null && !kept) await fs.rm(elsewhere, { force: true, recursive: true }).catch(() => {});
  }
}

/** Said when a file could be neither written nor put back as it was: where it is whole. */
class NotPutBack extends Error {}

const codeOf = (error: unknown): string => String((error as { code?: unknown } | null)?.code ?? '');

function uniqueName(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** The file `path` leads to, through any links, whether or not it is there yet. */
async function followed(path: string, { fs, paths }: ReplaceModules): Promise<string> {
  let at = path;
  for (let links = 0; links < 40; links++) {
    try {
      return await fs.realpath(at);
    } catch {
      // Not there: a new file, or a link to one.
      const to = await fs.readlink(at).catch(() => null);
      if (to === null) return at;
      at = paths.resolve(paths.dirname(at), to);
    }
  }
  return path;
}

async function factsOf(path: string, fs: ReplaceModules['fs']): Promise<FileFacts | undefined> {
  try {
    return await fs.stat(path);
  } catch (error) {
    if (codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR') return undefined;
    throw error;
  }
}

/** Makes an empty file that was not there. False where the folder takes none. */
async function made(path: string, mode: number, fs: ReplaceModules['fs']): Promise<boolean> {
  try {
    await (await fs.open(path, 'wx', mode)).close();
    return true;
  } catch (error) {
    if (NO_ROOM.has(codeOf(error))) throw error;
    return false;
  }
}

/** Has `write` write `path`, and sees that it did. */
async function written(
  path: string,
  size: number,
  write: (staged: string) => unknown,
  fs: ReplaceModules['fs']
): Promise<void> {
  const returned = write(path);
  const answer = await returned;
  const sizeNow = async (): Promise<number> => (await factsOf(path, fs))?.size ?? 0;
  let now = await sizeNow();
  if (returned === answer && now !== size) {
    // It gave no promise to wait for, so it may still be writing: until all of it is there, or, for one that writes
    // something other than what it was given, until the file has held still.
    const began = Date.now();
    for (let still = 0; now !== size && (now === 0 || still < STILL_MS);) {
      if (Date.now() - began > WRITTEN_MS) {
        throw new Error('The file was not written in time: `writeFile` should return the promise of its write.');
      }
      await pause(50);
      const next = await sizeNow();
      still = next === now ? still + 50 : 0;
      now = next;
    }
  }
  if ((now === 0 && size > 0) || (typeof answer === 'number' && answer > now)) {
    throw new Error('The file was not written whole.');
  }
}

/** Has the system put what was written on the disk, where some only then find it full. */
async function flushed(path: string, fs: ReplaceModules['fs'], flags = 'r+'): Promise<void> {
  let file: OpenFile | undefined;
  try {
    file = await fs.open(path, flags);
    await file.sync();
  } catch (error) {
    if (!NO_SYNC.has(codeOf(error))) throw error;
  } finally {
    await file?.close();
  }
}

/** Gives the new file the old one's owner and permissions. False where moving it over the old one would lose something. */
async function matched(staged: string, old: FileFacts | undefined, fs: ReplaceModules['fs']): Promise<boolean> {
  if (old === undefined) return true;
  if (old.nlink > 1) return false;
  const now = await fs.stat(staged);
  try {
    if (now.uid !== old.uid || now.gid !== old.gid) await fs.chown(staged, old.uid, old.gid);
    if ((now.mode & 0o7777) !== (old.mode & 0o7777)) await fs.chmod(staged, old.mode & 0o7777);
    return true;
  } catch {
    return false;
  }
}

/** Moves the new file over the old. False where that is refused and there is an old one to write in place. */
async function moved(staged: string, target: string, replaces: boolean, modules: ReplaceModules): Promise<boolean> {
  for (const wait of [...(modules.platform === 'win32' ? TRIES_MS : []), 0]) {
    try {
      await modules.fs.rename(staged, target);
      return true;
    } catch (error) {
      if (!NOT_MOVED.has(codeOf(error))) throw error;
      if (wait === 0) {
        if (!replaces) throw error;
        return false;
      }
      await pause(wait);
    }
  }
  return false;
}

/** Writes `staged` over `target` in place, with the old file at `copy` until it is done, and puts that back if it is not. */
async function overwritten(
  target: string,
  staged: string,
  copy: string,
  size: number,
  fs: ReplaceModules['fs']
): Promise<void> {
  await fs.copyFile(target, copy);
  await flushed(copy, fs);
  const next = await fs.readFile(staged);
  const file = await fs.open(target, 'r+');
  try {
    try {
      // What makes it longer first: a disk with no room for that says so before any of the old file is written over.
      await put(file, next, Math.min(size, next.length), next.length);
      await put(file, next, 0, Math.min(size, next.length));
      await file.truncate(next.length);
      await file.sync();
    } catch (error) {
      try {
        const old = await fs.readFile(copy);
        await file.truncate(old.length);
        await put(file, old, 0, old.length);
        await file.sync();
      } catch {
        const why = error instanceof Error ? error.message : String(error);
        throw new NotPutBack(`${why} The file as it was is at ${copy}`);
      }
      throw error;
    }
  } finally {
    await file.close();
  }
}

async function put(file: OpenFile, bytes: Uint8Array, from: number, to: number): Promise<void> {
  for (let at = from; at < to;) {
    at += (await file.write(bytes, at, to - at, at)).bytesWritten;
  }
}

function pause(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** `ReplaceModules` from the process this runs in, or null where it has no such modules. */
export function replaceModules(): ReplaceModules | null {
  const { process } = globalThis as {
    process?: { getBuiltinModule?(name: string): unknown; readonly platform?: string };
  };
  const fs = process?.getBuiltinModule?.('node:fs') as { readonly promises?: ReplaceModules['fs'] } | undefined;
  const paths = process?.getBuiltinModule?.('node:path') as ReplaceModules['paths'] | undefined;
  const os = process?.getBuiltinModule?.('node:os') as { tmpdir(): string } | undefined;
  if (fs?.promises === undefined || paths === undefined || os === undefined) {
    return null;
  }
  return { fs: fs.promises, paths, tmpdir: () => os.tmpdir(), platform: process?.platform ?? '' };
}
