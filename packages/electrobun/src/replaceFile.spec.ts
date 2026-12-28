import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { electrobunNative } from './native';
import { replaceFile, replaceFileWith, replaceModules, type ReplaceModules } from './replaceFile';

/**
 * Files on a real disk, in a folder of their own, with the failures a
 * disk gives now and then put in by hand.
 */

const node = replaceModules()!;
const { fs, paths } = node;
const windows = node.platform === 'win32';
/** Root may write anywhere, so what a person may not do cannot be seen as root. */
const root = (globalThis as { process?: { getuid?(): number } }).process?.getuid?.() === 0;
const more = fs as unknown as {
  symlink(to: string, at: string): Promise<void>;
  link(from: string, to: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  mkdir(path: string): Promise<void>;
  lstat(path: string): Promise<{ isSymbolicLink(): boolean }>;
};

let folder = '';
let file = '';
beforeEach(async () => {
  folder = await fs.mkdtemp(paths.join(node.tmpdir(), 'gesso-replace-'));
  file = paths.join(folder, 'orders.csv');
});
afterEach(async () => {
  await fs.chmod(folder, 0o700);
  await fs.rm(folder, { force: true, recursive: true });
});

const text = async (path = file): Promise<string> => new TextDecoder().decode(await fs.readFile(path));
const names = async (): Promise<string[]> => (await more.readdir(folder)).sort();
const failing = (code: string, message = `${code}: as a disk says it`) => Object.assign(new Error(message), { code });
/** The real modules with some of them changed. */
const having = (changed: Partial<ReplaceModules['fs']>, platform = node.platform): ReplaceModules => ({
  ...node,
  platform,
  fs: Object.assign(Object.create(fs) as ReplaceModules['fs'], changed)
});
const put =
  (contents: string, { fs: disk }: ReplaceModules = node) =>
  (staged: string) =>
    disk.writeFile(staged, contents);

describe('replaceFile', () => {
  it('writes a new file, and one in place of an old one, and leaves nothing beside them', async () => {
    await replaceFile(file, 'a,b');
    expect(await text()).toBe('a,b');
    await replaceFile(file, new TextEncoder().encode('longer, and then'));
    await replaceFile(file, 'é');
    expect(await text()).toBe('é');
    await replaceFile(file, '');
    expect(await text()).toBe('');
    expect(await names()).toEqual(['orders.csv']);
  });

  it('gives its writer a new file of the same kind in the same folder, and moves that into place', async () => {
    await fs.writeFile(file, 'old');
    let staged = '';
    await replaceFileWith(
      file,
      3,
      async path => {
        staged = path;
        expect(await text()).toBe('old');
        await fs.writeFile(path, 'new');
        expect(await text()).toBe('old');
      },
      node
    );
    expect(paths.dirname(staged)).toBe(await fs.realpath(folder));
    expect(paths.extname(staged)).toBe('.csv');
    expect(await text()).toBe('new');
  });

  it.each(['ENOSPC', 'EIO'])('leaves the old file whole when the disk fails part way, with %s', async code => {
    await fs.writeFile(file, 'every row');
    const partly = async (path: string) => {
      await fs.writeFile(path, 'ev');
      throw failing(code);
    };
    await expect(replaceFileWith(file, 9, partly, node)).rejects.toThrow(code);
    expect(await text()).toBe('every row');
    expect(await names()).toEqual(['orders.csv']);
  });

  it('leaves the old file whole when the disk is found full only as the file is put on it, or has no room to begin', async () => {
    await fs.writeFile(file, 'every row');
    const open = async (path: string, flags: string, mode?: number) => {
      const opened = await fs.open(path, flags, mode);
      return flags === 'r+' ? { ...bound(opened), sync: () => Promise.reject(failing('ENOSPC')) } : opened;
    };
    await expect(replaceFileWith(file, 3, put('new'), having({ open }))).rejects.toThrow('ENOSPC');
    const full = having({ open: () => Promise.reject(failing('ENOSPC')) });
    await expect(replaceFileWith(file, 3, () => expect.fail('written'), full)).rejects.toThrow('ENOSPC');
    expect(await text()).toBe('every row');
    expect(await names()).toEqual(['orders.csv']);
  });

  it('puts the file on the disk before it is moved into place', async () => {
    const order: string[] = [];
    const open = async (path: string, flags: string, mode?: number) => {
      const opened = await fs.open(path, flags, mode);
      return { ...bound(opened), sync: async () => void (order.push('sync'), await opened.sync()) };
    };
    const rename = async (from: string, to: string) => void (order.push('move'), await fs.rename(from, to));
    await replaceFileWith(file, 3, put('new'), having({ open, rename }));
    expect(order.slice(0, 2)).toEqual(['sync', 'move']);
  });

  it('takes a file system that cannot put a file on the disk by request', async () => {
    const open = async (path: string, flags: string, mode?: number) => ({
      ...bound(await fs.open(path, flags, mode)),
      sync: () => Promise.reject(failing('EINVAL'))
    });
    await replaceFileWith(file, 3, put('new'), having({ open }));
    expect(await text()).toBe('new');
  });

  it.skipIf(windows)('keeps the permissions, and a link leading to the file', async () => {
    await fs.writeFile(file, 'old');
    await fs.chmod(file, 0o640);
    const link = paths.join(folder, 'latest.csv');
    await more.symlink('orders.csv', link);
    await replaceFile(link, 'new');
    expect(await text()).toBe('new');
    expect((await more.lstat(link)).isSymbolicLink()).toBe(true);
    expect((await fs.stat(file)).mode & 0o777).toBe(0o640);
    expect(await names()).toEqual(['latest.csv', 'orders.csv']);
  });

  it.skipIf(windows)('is no more readable than the old file while it is written', async () => {
    await fs.writeFile(file, 'old');
    await fs.chmod(file, 0o600);
    let mode = 0;
    await replaceFileWith(
      file,
      3,
      async path => {
        await fs.writeFile(path, 'new');
        mode = (await fs.stat(path)).mode & 0o777;
      },
      node
    );
    expect(mode).toBe(0o600);
  });

  it.skipIf(windows)('makes the file a link leads to when it is not there', async () => {
    const link = paths.join(folder, 'latest.csv');
    await more.symlink('orders.csv', link);
    await replaceFile(link, 'new');
    expect(await text()).toBe('new');
    expect((await more.lstat(link)).isSymbolicLink()).toBe(true);
  });

  it('writes a file with two names in place, so both still name it, and puts it back if that fails', async () => {
    await fs.writeFile(file, 'every row');
    const other = paths.join(folder, 'other.csv');
    await more.link(file, other);
    await replaceFile(file, 'short');
    expect([await text(), await text(other)]).toEqual(['short', 'short']);
    await replaceFile(file, 'every row and more');
    expect(await text(other)).toBe('every row and more');

    for (const after of [0, 1]) {
      const disk = having({ open: failingWrites(after) });
      await expect(replaceFileWith(file, 24, put('something else, and longer'), disk)).rejects.toThrow('ENOSPC');
      expect(await text(other), `failing after ${after}`).toBe('every row and more');
    }
    expect(await names()).toEqual(['orders.csv', 'other.csv']);
  });

  it('says where the old file is when it could not be put back', async () => {
    await fs.writeFile(file, 'every row');
    await more.link(file, paths.join(folder, 'other.csv'));
    const disk = having({ open: failingWrites(1, true) });
    const error = (await replaceFileWith(file, 20, put('something else, more'), disk).catch(
      (caught: unknown) => caught
    )) as Error;
    const at = /The file as it was is at (.+)$/.exec(error.message)![1]!;
    expect(await text(at)).toBe('every row');
  });

  it('writes in place where the old file cannot be moved over, once Windows has had time to let go of it', async () => {
    await fs.writeFile(file, 'old');
    let tries = 0;
    const busy = (free: number) => async (from: string, to: string) => {
      if (++tries < free) throw failing('EPERM');
      await fs.rename(from, to);
    };
    await replaceFileWith(file, 3, put('one'), having({ rename: busy(3) }, 'win32'));
    expect([await text(), tries]).toEqual(['one', 3]);
    tries = 0;
    await replaceFileWith(file, 3, put('two'), having({ rename: busy(Infinity) }, 'win32'));
    expect([await text(), tries]).toEqual(['two', 6]);
    tries = 0;
    await replaceFileWith(file, 5, put('three'), having({ rename: busy(Infinity) }, 'linux'));
    expect([await text(), tries]).toEqual(['three', 1]);
    expect(await names()).toEqual(['orders.csv']);
  });

  it('leaves a file another application holds as it is, and says so', async () => {
    await fs.writeFile(file, 'old');
    const target = await fs.realpath(file);
    const disk = having(
      {
        rename: () => Promise.reject(failing('EPERM')),
        open: (path, flags, mode) => (path === target ? Promise.reject(failing('EBUSY')) : fs.open(path, flags, mode))
      },
      'linux'
    );
    await expect(replaceFileWith(file, 3, put('new'), disk)).rejects.toThrow('EBUSY');
    expect(await text()).toBe('old');
    expect(await names()).toEqual(['orders.csv']);
  });

  it('writes in a folder that takes no new file, and leaves the old one whole when that fails', async () => {
    await fs.writeFile(file, 'every row');
    const target = paths.join(await fs.realpath(folder), 'orders.csv');
    const refuses: ReplaceModules['fs']['open'] = (path, flags, mode) =>
      flags === 'wx' && paths.dirname(path) === paths.dirname(target)
        ? Promise.reject(failing('EACCES'))
        : fs.open(path, flags, mode);
    let staged = '';
    const disk = having({ open: refuses });
    await replaceFileWith(file, 3, async path => fs.writeFile((staged = path), 'new'), disk);
    expect(await text()).toBe('new');
    expect(paths.dirname(staged)).not.toBe(paths.dirname(target));
    await expect(fs.stat(paths.dirname(staged))).rejects.toThrow('ENOENT');
    await expect(replaceFileWith(file, 3, () => Promise.reject(failing('ENOSPC')), disk)).rejects.toThrow('ENOSPC');
    expect(await text()).toBe('new');
  });

  it.skipIf(windows || root)('does not replace a file the person may not write', async () => {
    await fs.writeFile(file, 'old');
    await fs.chmod(file, 0o444);
    await expect(replaceFile(file, 'new')).rejects.toThrow('EACCES');
    expect(await text()).toBe('old');
  });

  it('writes in place a file whose owner it cannot give the new one', async () => {
    await fs.writeFile(file, 'old');
    const target = await fs.realpath(file);
    const stat = async (path: string) => {
      const facts = await fs.stat(path);
      return path === target ? Object.assign(Object.create(facts), { uid: facts.uid + 1 }) : facts;
    };
    const rename = vi.fn(fs.rename);
    const disk = having({ stat, rename, chown: () => Promise.reject(failing('EPERM')) });
    await replaceFileWith(file, 3, put('new'), disk);
    expect(rename).not.toHaveBeenCalled();
    expect(await text()).toBe('new');
  });

  it('says why there is nothing to write to, and leaves nothing', async () => {
    await expect(replaceFile(paths.join(folder, 'gone', 'a.csv'), 'new')).rejects.toThrow('ENOENT');
    await more.mkdir(file);
    await expect(replaceFile(file, 'new')).rejects.toThrow(/EISDIR|EPERM|EACCES/);
    expect(await names()).toEqual(['orders.csv']);
  });
});

describe('an application’s own `writeFile`', () => {
  const native = (writeFile: (path: string, bytes: Uint8Array) => unknown) =>
    electrobunNative({
      Utils: {
        openFileDialog: async () => [],
        clipboardWriteText: () => {},
        clipboardReadText: () => null,
        showNotification: () => {}
      },
      platform: 'linux',
      saveDialog: async () => file,
      writeFile
    });
  const save = (writeFile: (path: string, bytes: Uint8Array) => unknown, contents = 'new') =>
    native(writeFile).perform({ op: 'save', name: 'a.csv', accept: [], bytes: new TextEncoder().encode(contents) });

  it.each<[string, (path: string, bytes: Uint8Array) => unknown]>([
    ['that returns its promise', (path, bytes) => fs.writeFile(path, bytes)],
    [
      'that returns nothing while it still writes',
      (path, bytes) => void pauseThen(80, () => fs.writeFile(path, bytes))
    ],
    ['that is this package’s', replaceFile]
  ])('saves whole, with one %s', async (_name, writeFile) => {
    await fs.writeFile(file, 'every row');
    expect(await save(writeFile)).toMatchObject({ outcome: 'ok', files: [{ name: 'orders.csv', path: file }] });
    expect(await text()).toBe('new');
    expect(await names()).toEqual(['orders.csv']);
  });

  it('may write something other than what it was given', async () => {
    await save(path => void fs.writeFile(path, 'new, wrapped'));
    expect(await text()).toBe('new, wrapped');
  });

  it('leaves the old file whole when it fails, or writes less than it says', async () => {
    await fs.writeFile(file, 'every row');
    const partly = async (path: string) => {
      await fs.writeFile(path, 'n');
      throw failing('ENOSPC');
    };
    expect(await save(partly)).toMatchObject({ outcome: 'failed', error: expect.stringContaining('ENOSPC') });
    expect(await save(async path => (await fs.writeFile(path, 'n'), 3))).toMatchObject({ outcome: 'failed' });
    expect(await save(async () => {})).toMatchObject({ outcome: 'failed' });
    expect(await text()).toBe('every row');
    expect(await names()).toEqual(['orders.csv']);
  });
});

type Opened = Awaited<ReturnType<ReplaceModules['fs']['open']>>;

/** An open file as an object of its own, for a test to change one part of. */
function bound(opened: Opened): Opened {
  return {
    write: (...args) => opened.write(...args),
    truncate: length => opened.truncate(length),
    sync: () => opened.sync(),
    close: () => opened.close()
  };
}

/** Opens files whose writes fail after some have gone through: once, or from then on. */
function failingWrites(after: number, always = false): ReplaceModules['fs']['open'] {
  return async (path, flags, mode) => {
    const opened = await fs.open(path, flags, mode);
    let writes = 0;
    let failed = false;
    return {
      ...bound(opened),
      write: (...args) => {
        if (writes++ < after || (failed && !always)) return opened.write(...args);
        failed = true;
        return Promise.reject(failing('ENOSPC'));
      }
    };
  };
}

function pauseThen<T>(ms: number, run: () => Promise<T>): Promise<T> {
  return new Promise(resolve => setTimeout(resolve, ms)).then(run);
}
