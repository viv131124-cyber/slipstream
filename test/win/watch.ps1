# Writes down every second what is running while an installer works: which programs, since when, how much of the processor they have used, and how many files are in the folders given.
# Without Windows' management service, because that may be the very thing everybody is waiting for. Run: pwsh test/win/watch.ps1 <file> <folder> [<folder>]
param([string]$to, [string[]]$dirs); $names = 'powershell', 'cmd', 'tasklist', 'taskkill', 'first-uninstaller', 'old-uninstaller', 'Slipstream-Setup', 'Slipstream', 'slipstream-helper', 'WmiPrvSE', 'WmiApSrv', 'MsMpEng', 'TrustedInstaller', 'TiWorker', 'msiexec', 'winmgmt'; $t0 = Get-Date; $before = ''
while (((Get-Date) - $t0).TotalMinutes -lt 14) {
  $l = foreach ($p in Get-Process -Name $names -ErrorAction SilentlyContinue | Sort-Object StartTime) { $age = try { [int]((Get-Date) - $p.StartTime).TotalSeconds } catch { -1 }; $up = try { $p.Parent.Id } catch { 0 }; '{0}#{1}<{2} {3}s cpu {4:n0}' -f $p.ProcessName, $p.Id, $up, $age, $p.CPU }
  $n = foreach ($d in $dirs) { "$(Split-Path $d -Leaf): $(if (Test-Path $d) { @(Get-ChildItem $d -Recurse -File -Force -ErrorAction SilentlyContinue).Count } else { 'none' })" }
  $key = (($l -replace ' \d+s cpu .*$', '') -join ',') + ($n -join ','); if ($key -ne $before -or ((Get-Date).Second % 15) -eq 0) { "$([int]((Get-Date) - $t0).TotalSeconds)s | $($n -join ', ') | $($l -join '; ')" | Add-Content $to; $before = $key }
  Start-Sleep -Milliseconds 900
}
