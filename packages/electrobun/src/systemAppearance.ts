import { Observable } from 'rxjs';

/**
 * The operating system's own light or dark setting, read from the main
 * process, for `createDesktopApp({ colorScheme })`.
 *
 * A window cannot be trusted to know. WebKitGTK answers
 * `prefers-color-scheme` from the GTK theme, which only GNOME's own
 * settings keep in step with the desktop: on Hyprland, Sway, KDE or any
 * desktop where dark is chosen through the freedesktop portal or
 * `gsettings`, a dark desktop showed a page that said light. Checked
 * against WebKitGTK 2.52.6, the engine Electrobun's Linux windows run:
 * the media query turned dark only when GTK's
 * `gtk-application-prefer-dark-theme` did, and the portal's setting
 * changed nothing.
 *
 * So the main process asks the desktop itself, through the commands
 * every desktop of its kind has:
 *
 *   - **Linux**: the portal's `org.freedesktop.appearance color-scheme`
 *     (through `gdbus`, then `busctl`), which GNOME, KDE, Hyprland's
 *     portal and the others answer; then GNOME's `color-scheme` setting;
 *     then whether the GTK theme's name ends in `-dark`. A change is
 *     heard as the portal announces it (`gdbus monitor`).
 *   - **macOS**: `defaults read -g AppleInterfaceStyle`, which says
 *     `Dark` in dark mode and fails in light.
 *   - **Windows**: `AppsUseLightTheme` under the user's
 *     `Themes\Personalize` key, 0 for dark.
 *
 * Where nothing announces a change, the setting is read again every
 * `pollMs`. A command that is missing or fails counts as no answer, and
 * the next source is tried; with no answer at all the observable says
 * nothing, and the page keeps what its own webview reports.
 *
 *   createDesktopApp({ colorScheme: systemColorScheme(), … });
 */
export function systemColorScheme(options: SystemColorSchemeOptions = {}): Observable<'light' | 'dark'> {
  const platform = options.platform ?? currentPlatform();
  const run = options.run ?? defaultRun();
  const watch = options.watch === undefined ? defaultWatch() : options.watch;
  const pollMs = options.pollMs ?? 5000;
  const timers = options.timers ?? { setInterval, clearInterval };
  return new Observable<'light' | 'dark'>(subscriber => {
    let last: 'light' | 'dark' | null = null;
    const check = (): void => {
      const scheme = readSystemColorScheme({ platform, run });
      if (scheme !== null && scheme !== last) {
        last = scheme;
        subscriber.next(scheme);
      }
    };
    check();
    let stop: (() => void) | null = null;
    // Only the portal announces a change; a desktop without one is read again on a timer.
    if (platform === 'linux' && watch !== null && readPortal(run) !== null) {
      // The portal says which setting changed; any appearance change is
      // answered by reading the whole answer again, so the order of the
      // sources above is the one place that decides.
      stop = watch(
        [
          'gdbus',
          'monitor',
          '--session',
          '--dest',
          'org.freedesktop.portal.Desktop',
          '--object-path',
          '/org/freedesktop/portal/desktop'
        ],
        line => {
          if (line.includes('SettingChanged') && /color-scheme|gtk-theme/.test(line)) {
            check();
          }
        }
      );
    }
    if (stop === null && pollMs > 0) {
      const timer = timers.setInterval(check, pollMs);
      stop = () => timers.clearInterval(timer);
    }
    return () => stop?.();
  });
}

/**
 * The desktop's setting as it is now, or null when nothing would say.
 * `systemColorScheme` is this, kept current.
 */
export function readSystemColorScheme(
  options: Pick<SystemColorSchemeOptions, 'platform' | 'run'> = {}
): 'light' | 'dark' | null {
  const platform = options.platform ?? currentPlatform();
  const run = options.run ?? defaultRun();
  if (platform === 'linux') {
    return readLinux(run);
  }
  if (platform === 'darwin') {
    // Fails, rather than saying Light, when the Mac is light.
    const style = run(['defaults', 'read', '-g', 'AppleInterfaceStyle']);
    return style !== null && /dark/i.test(style) ? 'dark' : 'light';
  }
  if (platform === 'win32') {
    const out = run([
      'reg',
      'query',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize',
      '/v',
      'AppsUseLightTheme'
    ]);
    const match = out === null ? null : /AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(out);
    return match === null ? null : Number.parseInt(match[1]!, 16) === 0 ? 'dark' : 'light';
  }
  return null;
}

export interface SystemColorSchemeOptions {
  /** `process.platform`, unless a test says otherwise. */
  platform?: string;
  /**
   * Runs a command to completion: its standard output, or null when it
   * could not be run or exited with a failure. Defaults to `Bun.spawnSync`,
   * or Node's `execFileSync` where there is no Bun.
   */
  run?: (command: readonly string[]) => string | null;
  /**
   * Starts a long-running command and hands each line it prints to
   * `onLine`: a function that stops it, or null when it could not be
   * started, which falls back to polling. null turns watching off.
   */
  watch?: ((command: readonly string[], onLine: (line: string) => void) => (() => void) | null) | null;
  /** How often to read again where nothing announces a change (default 5000 ms; 0 never). */
  pollMs?: number;
  /** For tests. */
  timers?: { setInterval: typeof setInterval; clearInterval: typeof clearInterval };
}

/** The portal's answer, then GNOME's setting, then the GTK theme's name. */
function readLinux(run: (command: readonly string[]) => string | null): 'light' | 'dark' | null {
  const portal = readPortal(run);
  if (portal === 'light' || portal === 'dark') {
    return portal;
  }
  const scheme = run(['gsettings', 'get', 'org.gnome.desktop.interface', 'color-scheme']);
  if (scheme !== null && scheme.includes('prefer-dark')) {
    return 'dark';
  }
  if (scheme !== null && scheme.includes('prefer-light')) {
    return 'light';
  }
  const theme = run(['gsettings', 'get', 'org.gnome.desktop.interface', 'gtk-theme']);
  if (theme !== null && theme.trim().length > 0) {
    return /-dark'?\s*$/i.test(theme.trim()) ? 'dark' : 'light';
  }
  return scheme === null ? null : 'light';
}

/**
 * `org.freedesktop.appearance color-scheme`: 1 prefers dark, 2 prefers
 * light, 0 has no preference (`none`), which is left to the settings
 * after it. null when no portal answered at all.
 *
 * `ReadOne` is the current method and `Read` the one older portals
 * have; `gdbus` prints `(<uint32 1>,)` for one and `(<<uint32 1>>,)` for
 * the other, `busctl` prints `v u 1`.
 */
function readPortal(run: (command: readonly string[]) => string | null): 'light' | 'dark' | 'none' | null {
  const address = ['org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop'];
  const asks: readonly (readonly string[])[] = [
    [
      'gdbus',
      'call',
      '--session',
      '--dest',
      address[0]!,
      '--object-path',
      address[1]!,
      '--method',
      'org.freedesktop.portal.Settings.ReadOne',
      'org.freedesktop.appearance',
      'color-scheme'
    ],
    [
      'gdbus',
      'call',
      '--session',
      '--dest',
      address[0]!,
      '--object-path',
      address[1]!,
      '--method',
      'org.freedesktop.portal.Settings.Read',
      'org.freedesktop.appearance',
      'color-scheme'
    ],
    [
      'busctl',
      '--user',
      'call',
      address[0]!,
      address[1]!,
      'org.freedesktop.portal.Settings',
      'ReadOne',
      'ss',
      'org.freedesktop.appearance',
      'color-scheme'
    ]
  ];
  for (const ask of asks) {
    const out = run(ask);
    const match = out === null ? null : /uint32 (\d+)|\bv u (\d+)/.exec(out);
    if (match !== null) {
      const value = Number(match[1] ?? match[2]);
      return value === 1 ? 'dark' : value === 2 ? 'light' : 'none';
    }
  }
  return null;
}

function currentPlatform(): string {
  return (globalThis as { process?: { platform?: string } }).process?.platform ?? '';
}

interface BunSpawn {
  spawnSync?: (
    command: string[],
    options: { stdout: 'pipe'; stderr: 'ignore' }
  ) => { success: boolean; stdout?: Uint8Array };
  spawn?: (
    command: string[],
    options: { stdout: 'pipe'; stderr: 'ignore' }
  ) => { stdout: ReadableStream<Uint8Array>; kill(): void };
}

interface NodeChildProcess {
  execFileSync(file: string, args: readonly string[], options: object): string;
  spawn(
    file: string,
    args: readonly string[],
    options: object
  ): {
    stdout: { setEncoding(encoding: string): void; on(event: 'data', listener: (chunk: string) => void): void } | null;
    on(event: 'error', listener: () => void): void;
    kill(): void;
  };
}

function bun(): BunSpawn | undefined {
  return (globalThis as { Bun?: BunSpawn }).Bun;
}

function nodeChildProcess(): NodeChildProcess | undefined {
  const process = (globalThis as { process?: { getBuiltinModule?: (name: string) => unknown } }).process;
  return process?.getBuiltinModule?.('node:child_process') as NodeChildProcess | undefined;
}

/** Runs a command to completion with whatever this runtime has: its output, or null when it failed. */
export function defaultRun(): (command: readonly string[]) => string | null {
  return command => {
    try {
      const spawnSync = bun()?.spawnSync;
      if (spawnSync !== undefined) {
        const result = spawnSync([...command], { stdout: 'pipe', stderr: 'ignore' });
        return result.success && result.stdout !== undefined ? new TextDecoder().decode(result.stdout) : null;
      }
      const child = nodeChildProcess();
      if (child === undefined) {
        return null;
      }
      return child.execFileSync(command[0]!, command.slice(1), {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000
      });
    } catch {
      // Not installed, or it failed: no answer from this source.
      return null;
    }
  };
}

function defaultWatch(): (command: readonly string[], onLine: (line: string) => void) => (() => void) | null {
  return (command, onLine) => {
    let buffered = '';
    const take = (text: string): void => {
      buffered += text;
      let end = buffered.indexOf('\n');
      while (end >= 0) {
        onLine(buffered.slice(0, end));
        buffered = buffered.slice(end + 1);
        end = buffered.indexOf('\n');
      }
    };
    try {
      const spawn = bun()?.spawn;
      if (spawn !== undefined) {
        const process = spawn([...command], { stdout: 'pipe', stderr: 'ignore' });
        const reader = process.stdout.getReader();
        const decoder = new TextDecoder();
        let stopped = false;
        const pump = (): void => {
          reader.read().then(
            ({ done, value }) => {
              if (stopped || done) {
                return;
              }
              take(decoder.decode(value, { stream: true }));
              pump();
            },
            () => {}
          );
        };
        pump();
        return () => {
          stopped = true;
          process.kill();
        };
      }
      const child = nodeChildProcess();
      if (child === undefined) {
        return null;
      }
      const process = child.spawn(command[0]!, command.slice(1), { stdio: ['ignore', 'pipe', 'ignore'] });
      process.on('error', () => {});
      process.stdout?.setEncoding('utf8');
      process.stdout?.on('data', take);
      return () => process.kill();
    } catch {
      return null;
    }
  };
}
