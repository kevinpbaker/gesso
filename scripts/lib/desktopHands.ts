/**
 * What a person's hands and eyes do in the desktop check, from outside the
 * application: the real pointer pressed and dragged on the screen, and what
 * the Dock, the taskbar and the file manager then show.
 *
 * Linux has none of the last two on Xvfb. There `lib/trayHost.py` stands in
 * for the panel and the file manager, and says what it was told, and
 * `lib/dropTarget.py` for a folder that files are dropped in.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Runs a command, and says what it said. */
export function say(command: string, args: readonly string[]): string {
  try {
    return execFileSync(command, args, { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    const { stderr, message } = error as { stderr?: string; message: string };
    return `${command}: ${stderr?.trim() || message}`;
  }
}

const powershell = (script: string): string => say('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);

/** Moves the pointer to `at` and leaves it there. */
export function restPointer(at: Point): string {
  if (process.platform === 'darwin') {
    const script = `
      ObjC.import('CoreGraphics');
      for (const x of [${at.x - 4}, ${at.x}]) {
        $.CGEventPost(0, $.CGEventCreateMouseEvent($(), 5, $.CGPointMake(x, ${at.y}), 0));
        delay(0.05);
      }
      'done'`;
    return say('osascript', ['-l', 'JavaScript', '-e', script]);
  }
  if (process.platform === 'win32') {
    return powershell(`
      Add-Type -Namespace Gesso -Name Rest -MemberDefinition @'
        [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, uint data, UIntPtr extra);
'@
      [void][Gesso.Rest]::SetCursorPos(${at.x - 4}, ${at.y})
      [Gesso.Rest]::mouse_event(1, 4, 0, 0, [UIntPtr]::Zero)
      'done'`);
  }
  return (
    say('xdotool', ['mousemove', String(at.x - 4), String(at.y), 'mousemove', String(at.x), String(at.y)]) || 'done'
  );
}

/** Where files can be dropped: a folder open in the file manager, or on Linux a window that stands in for one. */
export interface DropPlace {
  readonly at: Point;
  /** The files dropped so far, by name, with what is in them. */
  dropped(): Record<string, string>;
  close(): void;
}

/** Opens somewhere to drop files, in the part of the screen to the right of `left`. */
export async function openDropPlace(left: number): Promise<DropPlace> {
  if (process.platform === 'linux') {
    const box = { x: left, y: 260, width: 220, height: 200 };
    const place = spawn('python3', [join(import.meta.dirname, 'dropTarget.py'), ...Object.values(box).map(String)], {
      stdio: ['ignore', 'pipe', 'inherit']
    });
    let files: Record<string, string> = {};
    await new Promise<void>((resolve, reject) => {
      place.on('exit', () => reject(new Error('The window to drop files on did not open.')));
      createInterface(place.stdout).on('line', line => {
        const said = JSON.parse(line) as 'ready' | { files?: Record<string, string> };
        if (said === 'ready') resolve();
        else if (said.files) files = { ...files, ...said.files };
        else console.log(`  the window to drop files on was offered ${line}`);
      });
    });
    return { at: { x: left + 110, y: 360 }, dropped: () => files, close: () => void place.kill() };
  }
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'gesso-dropped-')));
  const at = { x: left + 130, y: 400 };
  let close: () => string;
  if (process.platform === 'darwin') {
    const said = say('osascript', [
      ...['-e', 'tell application "Finder"', '-e', 'activate'],
      ...['-e', `set shown to make new Finder window to (POSIX file "${folder}" as alias)`],
      ...['-e', 'set current view of shown to icon view', '-e', 'set toolbar visible of shown to false'],
      ...[
        '-e',
        `set bounds of shown to {${left}, 200, ${left + 260}, 560}`,
        '-e',
        'get bounds of shown',
        '-e',
        'end tell'
      ]
    ]);
    console.log(`  a folder to drop files in is open in Finder: ${said}`);
    close = () =>
      say('osascript', ['-e', `tell application "Finder" to close (every window whose name is "${basename(folder)}")`]);
  } else {
    // In front of everything: what opens a window from a script may not put it there.
    const windows = `(New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.LocationURL -like '*${basename(folder)}*' }`;
    const said = powershell(`
      Add-Type -Namespace Gesso -Name Place -MemberDefinition @'
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
'@
      Start-Process explorer.exe '"${folder}"'
      for ($wait = 0; $wait -lt 40; $wait++) {
        Start-Sleep -Milliseconds 500
        $open = @(${windows})
        if ($open.Count -gt 0) { break }
      }
      Start-Sleep -Milliseconds 1000
      foreach ($one in $open) { [void][Gesso.Place]::SetWindowPos([IntPtr]$one.HWND, [IntPtr](-1), ${left - 240}, 200, 520, 440, 0x40) }
      "$($open.Count) open"`);
    console.log(`  a folder to drop files in is open in File Explorer: ${said}`);
    close = () => powershell(`foreach ($one in @(${windows})) { $one.Quit() }`);
  }
  return {
    at,
    // Not the ones a file manager keeps for itself.
    dropped: () =>
      Object.fromEntries(
        readdirSync(folder)
          .filter(name => !name.startsWith('.') && name !== 'desktop.ini')
          .map(name => [name.normalize('NFC'), readFileSync(join(folder, name), 'utf8')])
      ),
    close: () => void close()
  };
}

const STEPS = 12;

/**
 * Presses the pointer at `from`, moves it to `to` if it is given one, and
 * lets go. In steps with a rest between them, as a hand moves: a window
 * manager follows the moves it sees. `rest` is that rest, and `hold` how
 * long it stays at `to` before it lets go, both in ms.
 */
export function usePointer(from: Point, to: Point = from, { rest = 40, hold = 200 } = {}): string {
  const path = Array.from({ length: to === from ? 0 : STEPS }, (_, i) => ({
    x: Math.round(from.x + ((to.x - from.x) * (i + 1)) / STEPS),
    y: Math.round(from.y + ((to.y - from.y) * (i + 1)) / STEPS)
  }));
  if (process.platform === 'darwin') {
    // The events of a mouse, by number: moved 5, down 1, dragged 6, up 2.
    const script = `
      ObjC.import('CoreGraphics');
      const post = (kind, x, y) => {
        const event = $.CGEventCreateMouseEvent($(), kind, $.CGPointMake(x, y), 0);
        $.CGEventSetIntegerValueField(event, 1, 1);
        $.CGEventPost(0, event);
        delay(${rest / 1000});
      };
      post(5, ${from.x}, ${from.y}); delay(0.3);
      post(1, ${from.x}, ${from.y}); delay(0.2);
      for (const { x, y } of ${JSON.stringify(path)}) post(6, x, y);
      delay(${hold / 1000});
      post(2, ${to.x}, ${to.y});
      'done'`;
    return say('osascript', ['-l', 'JavaScript', '-e', script]);
  }
  if (process.platform === 'win32') {
    return powershell(`
      Add-Type -Namespace Gesso -Name Pointer -MemberDefinition @'
        [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, uint data, UIntPtr extra);
'@
      $none = [UIntPtr]::Zero
      [void][Gesso.Pointer]::SetCursorPos(${from.x - 3}, ${from.y})
      [Gesso.Pointer]::mouse_event(1, 3, 0, 0, $none)
      Start-Sleep -Milliseconds 300
      [void][Gesso.Pointer]::SetCursorPos(${from.x}, ${from.y})
      [Gesso.Pointer]::mouse_event(2, 0, 0, 0, $none)
      Start-Sleep -Milliseconds 200
      foreach ($at in ${path.length === 0 ? '@()' : path.map(({ x, y }) => `,@(${x}, ${y})`).join(' + ')}) {
        [void][Gesso.Pointer]::SetCursorPos($at[0], $at[1])
        [Gesso.Pointer]::mouse_event(1, 0, 0, 0, $none)
        Start-Sleep -Milliseconds ${rest}
      }
      Start-Sleep -Milliseconds ${hold}
      [Gesso.Pointer]::mouse_event(4, 0, 0, 0, $none)
      'done'`);
  }
  const move = ({ x, y }: Point) => ['mousemove', String(x), String(y), 'sleep', String(rest / 1000)];
  return (
    say('xdotool', [
      ...[...move(from), 'sleep', '0.3', 'mousedown', '1', 'sleep', '0.2'],
      ...path.flatMap(move),
      ...['sleep', String(hold / 1000), 'mouseup', '1']
    ]) || 'done'
  );
}

/** How many pixels of the taskbar are the badge's red, on Windows. */
export function redInTaskbar(): string {
  return powershell(`
      Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      Add-Type -Namespace Gesso -Name Bar -MemberDefinition @'
        public struct Rect { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string kind, string title);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
'@
      $bar = [Gesso.Bar]::FindWindowW('Shell_TrayWnd', $null)
      if ($bar -eq [IntPtr]::Zero) { 'there is no taskbar'; exit }
      $rect = New-Object Gesso.Bar+Rect
      [void][Gesso.Bar]::GetWindowRect($bar, [ref]$rect)
      $picture = New-Object System.Drawing.Bitmap ($rect.Right - $rect.Left), ($rect.Bottom - $rect.Top)
      [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($rect.Left, $rect.Top, 0, 0, $picture.Size)
      $red = 0
      for ($y = 0; $y -lt $picture.Height; $y++) { for ($x = 0; $x -lt [Math]::Min($picture.Width, 1200); $x++) {
        $c = $picture.GetPixel($x, $y)
        if ([Math]::Abs($c.R - 196) -lt 12 -and [Math]::Abs($c.G - 43) -lt 12 -and [Math]::Abs($c.B - 28) -lt 12) { $red++ }
      } }
      $red`);
}

/** What the Dock says an application's badge is, on macOS. */
export function dockBadge(application: string): string {
  return say('osascript', [
    ...['-e', 'tell application "System Events" to tell process "Dock"'],
    ...['-e', `get value of attribute "AXStatusLabel" of (first UI element of list 1 whose name is "${application}")`],
    ...['-e', 'end tell']
  ]);
}

/** The folders the file manager has open, by name on macOS and by address on Windows, and what is chosen in them there. */
export function shownByFileManager(): string {
  if (process.platform === 'darwin') {
    return say('osascript', ['-e', 'tell application "System Events" to get name of windows of process "Finder"']);
  }
  return powershell(`
      [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
      $windows = (New-Object -ComObject Shell.Application).Windows()
      for ($i = 0; $i -lt $windows.Count; $i++) {
        $window = $windows.Item($i)
        $view = $window.Document
        "$($window.LocationURL), $($view.Folder.Items().Count) item(s), $($view.SelectedItems().Count) chosen, focus on '$($view.FocusedItem.Name)'"
      }`);
}
