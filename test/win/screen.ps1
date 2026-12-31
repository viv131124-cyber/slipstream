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
  [DllImport("user32.dll", SetLastError = true)] static extern bool SystemParametersInfoW(uint what, int n, IntPtr p, uint how);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(long p, uint how);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int kind, out uint x, out uint y);
  // The size of everything on the screen, as in Settings > Display > Scale: 100, 125, 150 or 175 percent.
  public static string Scale(int percent) { bool ok = SystemParametersInfoW(0x9F, (percent - 100) / 25, IntPtr.Zero, 1); System.Threading.Thread.Sleep(1500); SetThreadDpiAwarenessContext((IntPtr)(-4)); uint x, y; GetDpiForMonitor(MonitorFromPoint(0, 1), 0, out x, out y); return "scale: asked for " + percent + "%, answer " + ok + ", now " + x * 100 / 96 + "%"; }
  public static string Now() { var m = Blank(); return EnumDisplaySettingsW(null, -1, ref m) ? m.w + "x" + m.h + " " + m.hz + " Hz" : "unknown"; }
  public static string Set(int w, int h) {
    var best = Blank(); bool any = false; var m = Blank(); for (int i = 0; EnumDisplaySettingsW(null, i, ref m); i++) { if (m.bits >= 32 && m.w <= w && m.h <= h && (!any || (long)m.w * m.h > (long)best.w * best.h || (m.w == best.w && m.h == best.h && m.hz > best.hz))) { best = m; any = true; } m = Blank(); }
    if (!any) return "no sizes to choose from"; return "asked for " + best.w + "x" + best.h + ", answer " + ChangeDisplaySettingsW(ref best, 0); }
}
'@
# A Windows 11 machine for tests starts with the "Choose privacy settings" page of a new PC in front of everything. Nobody is there to go through it.
New-Item -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\OOBE' -Force -ErrorAction SilentlyContinue | Out-Null; Set-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\OOBE' -Name DisablePrivacyExperience -Value 1 -Type DWord -ErrorAction SilentlyContinue
# The same for the browser that the tests use: no welcome page, no questions, nothing that opens by itself.
$edge = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge'; New-Item -Path $edge -Force -ErrorAction SilentlyContinue | Out-Null
foreach ($v in @{ HideFirstRunExperience = 1; DefaultBrowserSettingEnabled = 0; DefaultBrowserSettingsCampaignEnabled = 0; StartupBoostEnabled = 0; BackgroundModeEnabled = 0; ShowRecommendationsEnabled = 0; SpotlightExperiencesAndRecommendationsEnabled = 0; BrowserSignin = 0; SyncDisabled = 1; PromotionalTabsEnabled = 0; AutoImportAtFirstRun = 4 }.GetEnumerator()) { Set-ItemProperty -Path $edge -Name $v.Key -Value $v.Value -Type DWord -ErrorAction SilentlyContinue }
# A few minutes after the start, something on these machines wants to use Linux, and a black window asking to install it comes to the front in the middle of a test. This notes who it was and shows nothing instead.
$vbs = 'C:\wsl-asked.vbs'; Set-Content -Path $vbs -Encoding ASCII -Value @'
On Error Resume Next
Dim svc, f, p, q, x, pid, k, a, line : Set svc = GetObject("winmgmts:\\.\root\cimv2") : Set f = CreateObject("Scripting.FileSystemObject").OpenTextFile("C:\wsl-asked.txt", 8, True)
For Each a In WScript.Arguments : line = line & " " & a : Next
f.WriteLine Now & line
For Each p In svc.ExecQuery("Select * from Win32_Process where Name='wscript.exe'")
  pid = p.ParentProcessId
  For k = 1 To 5
    Set q = Nothing : For Each x In svc.ExecQuery("Select * from Win32_Process where ProcessId=" & pid) : Set q = x : Next
    If q Is Nothing Then Exit For
    f.WriteLine "   started by " & q.Name & " | " & q.CommandLine : pid = q.ParentProcessId
  Next
Next
'@
$ifeo = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\wsl.exe'; New-Item -Path $ifeo -Force -ErrorAction SilentlyContinue | Out-Null; Set-ItemProperty -Path $ifeo -Name Debugger -Value "wscript.exe //B $vbs" -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 6; $i++) { $p = Get-Process WWAHost -ErrorAction SilentlyContinue; if (-not $p) { break }; "closing the first-run page of a new PC"; $p | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2 }
# A new PC may also say that its paging file is not set up yet. That message would come up in front of whatever is being tested.
Get-Process SystemPropertiesPerformance, SystemPropertiesAdvanced -ErrorAction SilentlyContinue | ForEach-Object { "closing a message about the paging file"; $_ | Stop-Process -Force -ErrorAction SilentlyContinue }
"before: $([Disp]::Now())"
[Disp]::Set($W, $H)
if ([Disp]::Now() -notmatch "^${W}x${H}" -and (Get-Command Set-DisplayResolution -ErrorAction SilentlyContinue)) { try { Set-DisplayResolution -Width $W -Height $H -Force -ErrorAction Stop | Out-Null } catch { "Set-DisplayResolution: $_" } }
Start-Sleep -Milliseconds 800
"now: $([Disp]::Now())"
if ($env:GRID -match '@([\d.]+)$') { [Disp]::Scale([int](100 * [double]$Matches[1])) }  # GRID=20@1.5: the way most laptops are set
Get-CimInstance Win32_VideoController | ForEach-Object { "display: $($_.Name), driver $($_.DriverVersion)" }
exit 0
