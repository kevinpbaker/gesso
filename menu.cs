using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public static class T {
  public struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern IntPtr CreatePopupMenu();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool AppendMenuW(IntPtr m, uint f, UIntPtr id, string s);
  [DllImport("user32.dll")] static extern bool GetMenuInfo(IntPtr m, int[] i);
  [DllImport("user32.dll", SetLastError = true)] static extern bool SetMenuInfo(IntPtr m, int[] i);
  [DllImport("user32.dll")] static extern bool IsMenu(IntPtr m);
  [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuStringW(IntPtr m, uint i, StringBuilder s, int n, uint f);
  [DllImport("user32.dll")] static extern int TrackPopupMenu(IntPtr m, uint f, int x, int y, int r, IntPtr w, IntPtr rc);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowExW(uint ex, string c, string t, uint s, int x, int y, int w, int h, IntPtr p, IntPtr m, IntPtr i, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string k, string t);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern IntPtr SendMessageW(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern bool GetMenuItemRect(IntPtr w, IntPtr m, uint i, out Rect r);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] static extern bool EndMenu();
  static IntPtr Make(bool byPos) {
    var m = CreatePopupMenu();
    for (int i = 0; i < 4; i++) AppendMenuW(m, 0, (UIntPtr)(uint)(2024 + i), "Item " + i);
    if (byPos) { var a = new int[10]; a[0] = 40; a[1] = 0x10; a[2] = 0x08000000; Console.WriteLine("set style " + SetMenuInfo(m, a)); }
    return m;
  }
  static int Style(IntPtr m) { var a = new int[10]; a[0] = 40; a[1] = 0x10; return GetMenuInfo(m, a) ? a[2] : -1; }
  static int Choose(IntPtr m, uint item, uint flags) {
    int got = -99;
    var t = new Thread(() => {
      var w = CreateWindowExW(0, "STATIC", "owner", 0, 0, 0, 0, 0, (IntPtr)(-3), IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
      SetForegroundWindow(w);
      got = TrackPopupMenu(m, flags, 500, 500, 0, w, IntPtr.Zero);
    });
    t.SetApartmentState(ApartmentState.STA); t.Start();
    IntPtr p = IntPtr.Zero;
    for (int i = 0; i < 50; i++) { Thread.Sleep(100); p = FindWindowExW(IntPtr.Zero, IntPtr.Zero, "#32768", null); if (p != IntPtr.Zero && IsWindowVisible(p)) break; }
    Thread.Sleep(300);
    var h = SendMessageW(p, 0x1E1, IntPtr.Zero, IntPtr.Zero);
    Rect r; bool ok = GetMenuItemRect(IntPtr.Zero, h, item, out r);
    SetCursorPos((r.L + r.R) / 2, (r.T + r.B) / 2); Thread.Sleep(300);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(50); mouse_event(4, 0, 0, 0, UIntPtr.Zero);
    if (!t.Join(3000)) Console.WriteLine("  still open; rect " + ok);
    return got;
  }
  public static void Main() {
    uint ret = 0x100 | 0x80 | 0x2 | 0x20;
    foreach (bool by in new[] { false, true }) {
      var m = Make(by);
      Console.WriteLine("menu 0x" + m.ToInt64().ToString("X") + " byPosition=" + by + " style=" + Style(m).ToString("X"));
      foreach (uint item in new uint[] { 0, 2 }) Console.WriteLine("  chose item " + item + ": TrackPopupMenu returned " + Choose(m, item, ret));
      var low = (IntPtr)(m.ToInt64() & 0xffff);
      Console.WriteLine("  by its low half: IsMenu " + IsMenu(low) + ", count " + GetMenuItemCount(low) + ", style " + Style(low).ToString("X"));
      var high = (IntPtr)((m.ToInt64() & 0xffff) | 0xffff0000L);
      Console.WriteLine("  with FFFF on top: IsMenu " + IsMenu(high) + ", count " + GetMenuItemCount(high));
      var a = new int[10]; a[0] = 40; a[1] = unchecked((int)0x80000010);
      Console.WriteLine("  cleared with FFFF on top: " + SetMenuInfo(high, a) + " error " + Marshal.GetLastWin32Error() + ", style now " + Style(m).ToString("X"));
      var watch = Stopwatch.StartNew(); int n = 0; for (int i = 1; i < 0xffff; i++) if (IsMenu((IntPtr)(i | 0xffff0000L))) n++;
      Console.WriteLine("  scan with FFFF on top: " + n + " menus in " + watch.ElapsedMilliseconds + " ms");
      Console.WriteLine("  chose item 2 again: " + Choose(m, 2, ret));
      watch = Stopwatch.StartNew(); n = 0; string where = ""; for (long u = 0; u < 256; u++) for (long i = 1; i < 0xffff; i++) if (IsMenu((IntPtr)(i | (u << 16)))) { n++; if (n < 8) where += " " + (i | (u << 16)).ToString("X"); }
      Console.WriteLine("  scan with 256 tops: " + n + " menus in " + watch.ElapsedMilliseconds + " ms:" + where);
    }
    for (int i = 0; i < 6; i++) Console.WriteLine("made one after another: 0x" + CreatePopupMenu().ToInt64().ToString("X"));
  }
}
