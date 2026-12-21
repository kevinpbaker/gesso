import { describe, expect, it } from 'vitest';

import { readSystemColorScheme, systemColorScheme } from './systemAppearance';

/** Answers commands by their words; anything unlisted is not installed. */
function commands(answers: Record<string, string | null>) {
  const asked: string[] = [];
  const run = (command: readonly string[]): string | null => {
    const line = command.join(' ');
    asked.push(line);
    for (const [words, answer] of Object.entries(answers)) {
      if (line.includes(words)) return answer;
    }
    return null;
  };
  return { run, asked };
}

function fakeTimers() {
  const ticks: (() => void)[] = [];
  return {
    ticks,
    timers: {
      setInterval: ((fn: () => void) => (ticks.push(fn), ticks.length)) as unknown as typeof setInterval,
      clearInterval: ((id: number) => (ticks[id - 1] = () => {})) as unknown as typeof clearInterval
    }
  };
}

describe('readSystemColorScheme on Linux', () => {
  it("reads the portal's color-scheme, as gdbus prints it", () => {
    expect(
      readSystemColorScheme({ platform: 'linux', run: commands({ 'Settings.ReadOne': '(<uint32 1>,)\n' }).run })
    ).toBe('dark');
    expect(
      readSystemColorScheme({ platform: 'linux', run: commands({ 'Settings.ReadOne': '(<uint32 2>,)\n' }).run })
    ).toBe('light');
  });

  it('falls back to the older Read method, and to busctl without gdbus', () => {
    expect(
      readSystemColorScheme({ platform: 'linux', run: commands({ 'Settings.Read ': '(<<uint32 1>>,)' }).run })
    ).toBe('dark');
    expect(readSystemColorScheme({ platform: 'linux', run: commands({ busctl: 'v u 1\n' }).run })).toBe('dark');
  });

  it("asks GNOME's setting when the portal has no preference or is absent", () => {
    const noPreference = commands({ 'Settings.ReadOne': '(<uint32 0>,)', 'color-scheme': "'prefer-dark'\n" });
    expect(readSystemColorScheme({ platform: 'linux', run: noPreference.run })).toBe('dark');
    expect(
      readSystemColorScheme({ platform: 'linux', run: commands({ 'interface color-scheme': "'prefer-dark'" }).run })
    ).toBe('dark');
  });

  it("reads a dark GTK theme's name when nothing else says", () => {
    const theme = commands({ 'interface color-scheme': "'default'", 'gtk-theme': "'Adwaita-dark'\n" });
    expect(readSystemColorScheme({ platform: 'linux', run: theme.run })).toBe('dark');
    const light = commands({ 'interface color-scheme': "'default'", 'gtk-theme': "'Adwaita'\n" });
    expect(readSystemColorScheme({ platform: 'linux', run: light.run })).toBe('light');
  });

  it('says nothing when no source answers', () => {
    expect(readSystemColorScheme({ platform: 'linux', run: commands({}).run })).toBeNull();
  });
});

describe('readSystemColorScheme elsewhere', () => {
  it('reads macOS, where light makes the command fail', () => {
    expect(readSystemColorScheme({ platform: 'darwin', run: commands({ AppleInterfaceStyle: 'Dark\n' }).run })).toBe(
      'dark'
    );
    expect(readSystemColorScheme({ platform: 'darwin', run: commands({}).run })).toBe('light');
  });

  it("reads Windows' AppsUseLightTheme", () => {
    const out = (value: string) =>
      `\r\nHKEY_CURRENT_USER\\...\\Personalize\r\n    AppsUseLightTheme    REG_DWORD    ${value}\r\n`;
    expect(readSystemColorScheme({ platform: 'win32', run: commands({ AppsUseLightTheme: out('0x0') }).run })).toBe(
      'dark'
    );
    expect(readSystemColorScheme({ platform: 'win32', run: commands({ AppsUseLightTheme: out('0x1') }).run })).toBe(
      'light'
    );
    expect(readSystemColorScheme({ platform: 'win32', run: commands({}).run })).toBeNull();
  });
});

describe('systemColorScheme', () => {
  it("follows the portal's announcements on Linux, once per change", () => {
    let scheme = 1;
    const run = (command: readonly string[]) =>
      command.join(' ').includes('Settings.ReadOne') ? `(<uint32 ${scheme}>,)` : null;
    let hear: ((line: string) => void) | null = null;
    let stopped = false;
    const watched: string[] = [];
    const seen: string[] = [];
    const subscription = systemColorScheme({
      platform: 'linux',
      run,
      watch: (command, onLine) => {
        watched.push(command.join(' '));
        hear = onLine;
        return () => (stopped = true);
      }
    }).subscribe(value => seen.push(value));
    expect(seen).toEqual(['dark']);
    expect(watched[0]).toContain('gdbus monitor');

    scheme = 2;
    hear!(
      "/org/freedesktop/portal/desktop: org.freedesktop.portal.Settings.SettingChanged ('org.freedesktop.appearance', 'color-scheme', <uint32 2>)"
    );
    hear!(
      "/org/freedesktop/portal/desktop: org.freedesktop.portal.Settings.SettingChanged ('org.gnome.desktop.interface', 'font-name', <'Cantarell 11'>)"
    );
    expect(seen).toEqual(['dark', 'light']);

    subscription.unsubscribe();
    expect(stopped).toBe(true);
  });

  it('reads again on a timer where nothing announces a change', () => {
    let style: string | null = null;
    const { ticks, timers } = fakeTimers();
    const seen: string[] = [];
    const subscription = systemColorScheme({ platform: 'darwin', run: () => style, timers, pollMs: 1000 }).subscribe(
      value => seen.push(value)
    );
    expect(seen).toEqual(['light']);
    ticks[0]!();
    style = 'Dark';
    ticks[0]!();
    ticks[0]!();
    expect(seen).toEqual(['light', 'dark']);
    subscription.unsubscribe();
  });

  it('polls on Linux when there is no portal to watch', () => {
    let theme = "'Adwaita'";
    const { ticks, timers } = fakeTimers();
    const seen: string[] = [];
    let watched = false;
    systemColorScheme({
      platform: 'linux',
      run: command => (command.join(' ').includes('gtk-theme') ? theme : null),
      watch: () => ((watched = true), () => {}),
      timers
    }).subscribe(value => seen.push(value));
    expect(watched).toBe(false);
    theme = "'Adwaita-dark'";
    ticks[0]!();
    expect(seen).toEqual(['light', 'dark']);
  });
});
