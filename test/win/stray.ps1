# A window of another program that comes up at the wrong moment: a button all over it, and a box for text that takes the keyboard. Its title says what has happened to it.
param([int]$X = 20, [int]$Y = 10, [int]$W = 900, [int]$H = 760, [switch]$Top, [int]$Hang = -1, [int]$Slow = 0)  # Slow: at the first letter it stands still for so many milliseconds. Hang: a smaller window that reaches down behind the taskbar, with so much of the button to be seen above it
Add-Type -AssemblyName System.Windows.Forms; $script:n = 0
$f = New-Object Windows.Forms.Form; $f.StartPosition = 'Manual'; $work = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea; if ($Hang -ge 0) { $f.SetBounds([int](($work.Width - 320) / 2), 100, 320, 420) } else { $f.SetBounds($X, $Y, $W, $H) }; $f.TopMost = [bool]$Top
$b = New-Object Windows.Forms.Button; $b.Dock = 'Fill'; $b.Text = 'Accept and continue'; $t = New-Object Windows.Forms.TextBox; $t.Dock = 'Top'
$script:slow = $Slow; $t.Add_KeyPress({ if ($script:slow -gt 0) { $ms = $script:slow; $script:slow = 0; [Threading.Thread]::Sleep($ms) } })
$say = { $f.Text = 'stray ' + $script:n + ' [' + $t.Text + ']' }; $b.Add_MouseDown({ $script:n++; & $say }); $t.Add_TextChanged($say); $f.Controls.Add($b); $f.Controls.Add($t); & $say
$f.Add_Shown({ if ($Hang -ge 0) { $f.Top = $work.Bottom - ($b.PointToScreen([Drawing.Point]::Empty).Y - $f.Top) - $Hang }; $f.Activate(); [void]$t.Focus() }); [void]$f.ShowDialog()
