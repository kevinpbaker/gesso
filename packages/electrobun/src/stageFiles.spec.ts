import { afterEach, describe, expect, it, vi } from 'vitest';

import { fileStage } from './stageFiles';

function disk() {
  const files = new Map<string, string>();
  const removed: string[] = [];
  let exit = () => {};
  let made = 0;
  const stage = fileStage(() => ({
    folder: '/tmp',
    fs: {
      mkdtempSync: prefix => `${prefix}${++made}`,
      mkdirSync: () => {},
      writeFileSync: (path, bytes) => void files.set(path, new TextDecoder().decode(bytes)),
      rmSync: path => void removed.push(path)
    },
    onExit: run => (exit = run)
  }));
  return { stage, files, removed, exit: () => exit(), made: () => made };
}
const file = (name: string, text = 'x') => ({ name, bytes: new TextEncoder().encode(text) });

describe('fileStage', () => {
  afterEach(() => void vi.useRealTimers());

  it('writes each lot in a folder of its own, by the names they were given', () => {
    const { stage, files, made } = disk();
    expect(stage([file('a é.csv', '1,2')])).toEqual(['/tmp/gesso-drag-1/1/a é.csv']);
    expect(stage([file('a é.csv', '3,4')])).toEqual(['/tmp/gesso-drag-1/2/a é.csv']);
    expect([...files.values()]).toEqual(['1,2', '3,4']);
    expect(made()).toBe(1);
  });

  it('leaves a file that is on disk where it is, and makes no folder for it', () => {
    const { stage, files, made } = disk();
    expect(stage([{ name: 'b.pdf', path: '/data/b.pdf' }])).toEqual(['/data/b.pdf']);
    expect(made()).toBe(0);
    expect(stage([{ name: 'b.pdf', path: '/data/b.pdf' }, file('c.txt')])).toEqual([
      '/data/b.pdf',
      '/tmp/gesso-drag-1/1/c.txt'
    ]);
    expect([...files.keys()]).toEqual(['/tmp/gesso-drag-1/1/c.txt']);
  });

  it('keeps a name inside its folder, one that every system takes, and one for each file', () => {
    const { stage } = disk();
    const names = ['../../etc/passwd', 'a:b?.csv', '..', 'Report.csv', 'report.csv', 'end. '];
    expect(stage(names.map(name => file(name))).map(path => path.replace('/tmp/gesso-drag-1/1/', ''))).toEqual([
      '..-..-etc-passwd',
      'a-b-.csv',
      'file',
      'Report.csv',
      'report 2.csv',
      'end'
    ]);
  });

  it('takes the old ones away as new ones come, and all of them as the application ends', () => {
    vi.useFakeTimers();
    const { stage, removed, exit } = disk();
    stage([file('a')]);
    vi.advanceTimersByTime(9 * 60_000);
    stage([file('b')]);
    expect(removed).toEqual([]);
    vi.advanceTimersByTime(2 * 60_000);
    stage([file('c')]);
    expect(removed).toEqual(['/tmp/gesso-drag-1/1']);
    exit();
    expect(removed.at(-1)).toBe('/tmp/gesso-drag-1');
  });
});
