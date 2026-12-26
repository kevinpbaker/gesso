/** What each system's file manager is asked, and what is said when it cannot be. The window itself is `pnpm check:desktop`'s. */
import { describe, expect, it } from 'vitest';

import { showInFolder } from './showInFolder';

function stand(platform: string, answers: (command: readonly string[]) => number | null = () => 0) {
  const shown: string[] = [];
  const commands: (readonly string[])[] = [];
  const show = (path: string, exists = true) =>
    showInFolder(path, {
      Utils: { showItemInFolder: item => shown.push(item) },
      platform,
      exists: () => exists,
      run: async command => {
        commands.push(command);
        const code = answers(command);
        return code === null ? null : { code, out: '' };
      }
    });
  return { show, shown, commands };
}

describe('showInFolder', () => {
  it("goes through Electrobun on macOS and Windows, with Windows' own slashes", async () => {
    const mac = stand('darwin');
    expect(await mac.show('/Users/k/a b.md')).toBeNull();
    expect(mac.shown).toEqual(['/Users/k/a b.md']);
    const windows = stand('win32');
    expect(await windows.show('C:/Users/k/a.md')).toBeNull();
    expect(await windows.show('\\\\server\\share\\a.md')).toBeNull();
    expect(windows.shown).toEqual(['C:\\Users\\k\\a.md', '\\\\server\\share\\a.md']);
  });

  it('says so, and asks nothing, for a path that is not absolute or has nothing at it', async () => {
    for (const platform of ['darwin', 'win32', 'linux']) {
      const { show, shown, commands } = stand(platform);
      expect(await show('a.md')).toContain('Not an absolute path');
      expect(await show(platform === 'win32' ? 'C:\\gone.md' : '/gone.md', false)).toContain('There is nothing at');
      expect([shown, commands]).toEqual([[], []]);
    }
  });

  it('asks the Linux file manager itself, with nothing in the path left to be read as anything else', async () => {
    const { show, shown, commands } = stand('linux');
    expect(await show("/home/k/$(reboot)/it's 100%.md")).toBeNull();
    expect(shown).toEqual([]);
    expect(commands).toHaveLength(1);
    expect(commands[0]!.at(-2)).toBe("['file:///home/k/%24(reboot)/it%27s%20100%25.md']");
    // A folder is shown, not opened.
    expect(await show('/home/k/notes/')).toBeNull();
    expect(commands[1]!.at(-2)).toBe("['file:///home/k/notes']");
  });

  it('opens the folder it is in where no file manager answers, and says when nothing does', async () => {
    const opens = stand('linux', ([command]) => (command === 'xdg-open' ? 0 : 1));
    expect(await opens.show('/home/k/a.md')).toBeNull();
    expect(opens.commands.map(command => command[0])).toEqual(['gdbus', 'busctl', 'xdg-open']);
    expect(opens.commands.at(-1)).toEqual(['xdg-open', 'file:///home/k']);
    const nothing = stand('linux', () => null);
    expect(await nothing.show('/a.md')).toBe('No file manager answered.');
    expect(nothing.commands.at(-1)).toEqual(['xdg-open', 'file:///']);
  });
});
