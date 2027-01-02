param([string]$Class = 'Notepad')
# A window that calls itself Notepad (or anything else) and never gets a box for text: the real one is like that for some seconds when it is started for the very first time on a PC. Told to (message 0x8000), it brings another window to the front; Windows allows that only to the program that is in front.
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Blank {
  public delegate IntPtr Proc(IntPtr h, uint m, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct C { public uint style; public Proc proc; public int a, b; public IntPtr inst, icon, cursor, brush; public string menu, name; }
  [StructLayout(LayoutKind.Sequential)] public struct M { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassW(ref C c);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowExW(uint ex, string c, string t, uint s, int x, int y, int w, int h, IntPtr p, IntPtr m, IntPtr i, IntPtr q);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProcW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMessageW(out M m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern bool TranslateMessage(ref M m);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessageW(ref M m);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  static IntPtr Said(IntPtr h, uint m, IntPtr w, IntPtr l) { if (m == 0x8000) { SetForegroundWindow(w); return IntPtr.Zero; } return DefWindowProcW(h, m, w, l); }
  static Proc p = Said;
  public static void Run(string n) { var c = new C { proc = p, brush = (IntPtr)6, name = n }; RegisterClassW(ref c); var h = CreateWindowExW(0, n, "blank " + n.ToLower(), 0x10CF0000, 260, 160, 700, 500, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero); SetForegroundWindow(h); M m; while (GetMessageW(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessageW(ref m); } }
}
'@
[Blank]::Run($Class)
