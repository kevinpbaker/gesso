/**
 * What a person's hands and eyes do in the desktop check, from outside the
 * application: the real pointer pressed and dragged on the screen, and what
 * the Dock, the taskbar and the file manager then show.
 *
 * Linux has none of the last two on Xvfb. There `lib/trayHost.py` stands in
 * for the panel and the file manager, and says what it was told.
 */
import { execFileSync } from 'node:child_process';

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

const STEPS = 12;

/**
 * Presses the pointer at `from`, moves it to `to` if it is given one, and
 * lets go. In steps with a rest between them, as a hand moves: a window
 * manager follows the moves it sees.
 */
export function usePointer(from: Point, to: Point = from): string {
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
        delay(0.04);
      };
      post(5, ${from.x}, ${from.y}); delay(0.3);
      post(1, ${from.x}, ${from.y}); delay(0.2);
      for (const { x, y } of ${JSON.stringify(path)}) post(6, x, y);
      delay(0.2);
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
        Start-Sleep -Milliseconds 40
      }
      Start-Sleep -Milliseconds 200
      [Gesso.Pointer]::mouse_event(4, 0, 0, 0, $none)
      'done'`);
  }
  const move = ({ x, y }: Point) => ['mousemove', String(x), String(y), 'sleep', '0.04'];
  return (
    say('xdotool', [
      ...[...move(from), 'sleep', '0.3', 'mousedown', '1', 'sleep', '0.2'],
      ...path.flatMap(move),
      ...['sleep', '0.2', 'mouseup', '1']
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

/** What the file manager has chosen, or on macOS the folders it has open. */
export function shownByFileManager(): string {
  if (process.platform === 'darwin') {
    return say('osascript', ['-e', 'tell application "System Events" to get name of windows of process "Finder"']);
  }
  // A window with nothing chosen says where it is, so a failure says what there was to see.
  return powershell(`
      [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
      $windows = (New-Object -ComObject Shell.Application).Windows()
      "$($windows.Count) window(s)"
      for ($i = 0; $i -lt $windows.Count; $i++) {
        $window = $windows.Item($i)
        "$($window.Name) at $($window.LocationURL)"
        foreach ($item in $window.Document.SelectedItems()) { $item.Path }
      }
      Get-Process explorer | ForEach-Object { "explorer $($_.Id), '$($_.MainWindowTitle)'" }`);
}
