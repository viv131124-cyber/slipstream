// For the tests: stops a program for a while, the way a slow one stands still, and looks at how its windows deal with a point that has to be painted again.
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Diagnostics;
public static class Probe {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct G { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public R rc; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint t, ref G g);
  [DllImport("user32.dll")] static extern bool RedrawWindow(IntPtr h, ref R r, IntPtr g, uint f); [DllImport("user32.dll")] static extern int GetUpdateRgn(IntPtr h, IntPtr g, bool erase); [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int a, int b, int c, int d); [DllImport("gdi32.dll")] static extern bool PtInRegion(IntPtr r, int x, int y);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f); [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int i); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("ntdll.dll")] static extern int NtSuspendProcess(IntPtr p); [DllImport("ntdll.dll")] static extern int NtResumeProcess(IntPtr p); [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint p); [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static IntPtr rg = CreateRectRgn(0, 0, 0, 0); static string Kind(IntPtr h) { var s = new StringBuilder(90); GetClassNameW(h, s, 90); return s.ToString(); }
  static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  static bool Left(IntPtr h, int x, int y) { return GetUpdateRgn(h, rg, false) > 1 && PtInRegion(rg, x, y); }
  static IntPtr Focus() { IntPtr f = GetForegroundWindow(); uint p; uint t = GetWindowThreadProcessId(f, out p); var g = new G(); g.size = Marshal.SizeOf(typeof(G)); return GetGUIThreadInfo(t, ref g) && g.focus != IntPtr.Zero ? g.focus : f; }
  // Stands still for so long, without waiting for the end of it. `h`: a window of the program, 0: the one that has the keyboard.
  public static string Freeze(long h, int wait, int ms) { uint p = Pid(h == 0 ? Focus() : new IntPtr(h)); IntPtr o = OpenProcess(0x0800, false, p); if (o == IntPtr.Zero) return "no"; new Thread(() => { Thread.Sleep(wait); NtSuspendProcess(o); Thread.Sleep(ms); NtResumeProcess(o); CloseHandle(o); }) { IsBackground = true, Priority = ThreadPriority.Highest }.Start(); return "program " + p; }
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint n); static volatile bool on; static Thread th;
  // Lets the program run for only `go` milliseconds after each `stand`, until Free() is called: it gets to everything, but slowly.
  public static string Slow(int stand, int go) { Free(); uint p = Pid(Focus()); IntPtr o = OpenProcess(0x0800, false, p); if (o == IntPtr.Zero) return "no"; on = true; timeBeginPeriod(1); th = new Thread(() => { while (on) { NtSuspendProcess(o); Thread.Sleep(stand); NtResumeProcess(o); Thread.Sleep(go); } CloseHandle(o); }) { IsBackground = true, Priority = ThreadPriority.Highest }; th.Start(); return "program " + p; }
  public static string Free() { on = false; if (th != null) { th.Join(3000); th = null; } return "free"; }
  // Every window from the one with the keyboard up to the outermost: does a point stay marked while the program stands still, and how soon is it painted afterwards?
  public static string Look() {
    var l = new List<string>(); IntPtr f = Focus(); for (IntPtr h = f; h != IntPtr.Zero && l.Count < 9; h = GetAncestor(h, 1)) {
      if (Kind(h) == "#32769") break; R c; GetClientRect(h, out c); uint p = Pid(h); IntPtr o = OpenProcess(0x0800, false, p); string s = Kind(h) + " " + c.r + "x" + c.b + (IsWindowVisible(h) ? "" : " unseen") + ((GetWindowLongW(h, -16) & 0x02000000) != 0 ? " clips" : "") + ((GetWindowLongW(h, -20) & 0x00080000) != 0 ? " layered" : "") + ":";
      foreach (var at in new int[][] { new int[] { 0, 0 }, new int[] { c.r / 2, c.b / 2 }, new int[] { c.r - 1, c.b - 1 } }) {
        if (c.r < 2 || c.b < 2) break; var r = new R { l = at[0], t = at[1], r = at[0] + 1, b = at[1] + 1 }; NtSuspendProcess(o); bool a = RedrawWindow(h, ref r, IntPtr.Zero, 1), held = Left(h, at[0], at[1]); Thread.Sleep(60); bool still = Left(h, at[0], at[1]); NtResumeProcess(o); var w = Stopwatch.StartNew(); while (Left(h, at[0], at[1]) && w.ElapsedMilliseconds < 1500) Thread.Sleep(0); s += " " + (held && still ? w.ElapsedMilliseconds >= 1500 ? "never painted" : "stays, painted after " + w.Elapsed.TotalMilliseconds.ToString("0.0") : a ? "does not stay" : "refused") + ";"; Thread.Sleep(40);
      }
      CloseHandle(o); l.Add(s); if (h == GetAncestor(h, 2)) break;
    } return string.Join(" | ", l.ToArray());
  }
}
