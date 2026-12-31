# Gives a test machine an ordinary screen size (they start very small), as far as its display can show it. Only for throwaway machines.
param([int]$W = 1920, [int]$H = 1080)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Disp {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Mode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; public short spec, drv, size, extra; public int fields, x, y, turn, fixedOut; public short color, duplex, yres, tt, collate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form; public short dpi; public int bits, w, h, flags, hz, icm, intent, media, dither, r1, r2, pw, ph; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string dev, int mode, ref Mode m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsW(ref Mode m, int flags);
  static Mode Blank() { var m = new Mode(); m.size = (short)Marshal.SizeOf(typeof(Mode)); return m; }
  public static string Now() { var m = Blank(); return EnumDisplaySettingsW(null, -1, ref m) ? m.w + "x" + m.h + " " + m.hz + " Hz" : "unknown"; }
  public static string Set(int w, int h) {
    var best = Blank(); bool any = false; var m = Blank(); for (int i = 0; EnumDisplaySettingsW(null, i, ref m); i++) { if (m.bits >= 32 && m.w <= w && m.h <= h && (!any || (long)m.w * m.h > (long)best.w * best.h || (m.w == best.w && m.h == best.h && m.hz > best.hz))) { best = m; any = true; } m = Blank(); }
    if (!any) return "no sizes to choose from"; return "asked for " + best.w + "x" + best.h + ", answer " + ChangeDisplaySettingsW(ref best, 0); }
}
'@
"before: $([Disp]::Now())"
[Disp]::Set($W, $H)
if ([Disp]::Now() -notmatch "^${W}x${H}" -and (Get-Command Set-DisplayResolution -ErrorAction SilentlyContinue)) { try { Set-DisplayResolution -Width $W -Height $H -Force -ErrorAction Stop | Out-Null } catch { "Set-DisplayResolution: $_" } }
Start-Sleep -Milliseconds 800
"now: $([Disp]::Now())"
Get-CimInstance Win32_VideoController | ForEach-Object { "display: $($_.Name), driver $($_.DriverVersion)" }
exit 0
