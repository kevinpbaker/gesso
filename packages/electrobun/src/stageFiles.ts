/** Node's modules, as far as this uses them. */
export interface StageModules {
  readonly fs: {
    mkdtempSync(prefix: string): string;
    mkdirSync(path: string): unknown;
    writeFileSync(path: string, bytes: Uint8Array): void;
    rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  };
  readonly folder: string;
  onExit(run: () => void): void;
}

/** One file of a `stageFiles` request. */
export interface StagedFile {
  readonly name: string;
  readonly bytes?: Uint8Array;
  readonly path?: string;
}

/** How long a file stays after it was last offered: an application may read what was dropped on it in its own time. */
const KEEP_MS = 10 * 60_000;
/** What no name may have in it on one system or another, and a dot or a space at its end, which Windows drops. */
// eslint-disable-next-line no-control-regex
const REFUSED = /[\u0000-\u001f\\/:*?"<>|]/g;

/**
 * Puts files on disk for a drag to carry out of the application, since a
 * folder and most applications take a file by its path and no other way.
 *
 * Each lot has a folder of its own, so that every file keeps its name.
 * They are in the system's folder for temporary files; the old ones are
 * taken away as new ones come, and the rest as the application ends.
 *
 * A file given by its path is the application's own, and is left alone.
 */
export function fileStage(modules: () => StageModules): (files: readonly StagedFile[]) => string[] {
  let root: string | null = null;
  let next = 1;
  const lots: { readonly folder: string; readonly at: number }[] = [];
  return files => {
    if (files.every(file => file.bytes === undefined)) {
      return files.flatMap(file => file.path ?? []);
    }
    const { fs, folder, onExit } = modules();
    if (root === null) {
      const made = fs.mkdtempSync(`${folder}/gesso-drag-`);
      root = made;
      onExit(() => fs.rmSync(made, { recursive: true, force: true }));
    }
    const now = Date.now();
    while (lots.length > 0 && now - lots[0]!.at > KEEP_MS) {
      fs.rmSync(lots.shift()!.folder, { recursive: true, force: true });
    }
    const lot = `${root}/${next++}`;
    fs.mkdirSync(lot);
    lots.push({ folder: lot, at: now });
    const taken = new Set<string>();
    return files.flatMap(({ name, bytes, path }) => {
      if (bytes === undefined) {
        return path ?? [];
      }
      const at = `${lot}/${unused(safeName(name), taken)}`;
      fs.writeFileSync(at, bytes);
      return at;
    });
  };
}

function safeName(name: string): string {
  const safe = name.replace(REFUSED, '-').replace(/[. ]+$/, '');
  return safe === '' ? 'file' : safe;
}

/** `name`, numbered as a file manager would when another file of the lot has it. */
function unused(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.');
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let free = name;
  // As macOS and Windows compare names.
  for (let n = 2; taken.has(free.toLowerCase()); n++) {
    free = `${stem} ${n}${extension}`;
  }
  taken.add(free.toLowerCase());
  return free;
}

/** `StageModules` from the process this runs in. */
export function stageModules(): StageModules {
  const { process } = globalThis as {
    process?: { getBuiltinModule?(name: string): unknown; on?(event: 'exit', run: () => void): void };
  };
  const fs = process?.getBuiltinModule?.('node:fs') as StageModules['fs'] | undefined;
  const os = process?.getBuiltinModule?.('node:os') as { tmpdir(): string } | undefined;
  if (fs === undefined || os === undefined) {
    throw new Error('This process cannot write files.');
  }
  return { fs, folder: os.tmpdir(), onExit: run => void process!.on?.('exit', run) };
}
