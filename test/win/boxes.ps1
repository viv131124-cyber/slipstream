# A window with one box to type into, made with one of the older toolkits that many Windows programs are still made with. Its title says what is in the box.
param([string]$Kind = 'wpf')
if ($Kind -eq 'wpf') {
  Add-Type -AssemblyName PresentationFramework
  $w = New-Object Windows.Window; $w.Width = 700; $w.Height = 300; $w.Left = 60; $w.Top = 60; $t = New-Object Windows.Controls.TextBox; $t.AcceptsReturn = $true; $t.TextWrapping = 'Wrap'; $w.Content = $t; $w.Title = 'box wpf []'
  $t.Add_TextChanged({ $w.Title = 'box wpf [' + $t.Text + ']' }); $w.Add_Loaded({ [void]$t.Focus() }); [void]$w.ShowDialog()
} else {
  Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Application]::EnableVisualStyles()
  $w = New-Object Windows.Forms.Form; $w.Width = 700; $w.Height = 300; $w.StartPosition = 'Manual'; $w.Left = 60; $w.Top = 60; $w.Text = "box $Kind []"
  if ($Kind -eq 'rich') { $t = New-Object Windows.Forms.RichTextBox } else { $t = New-Object Windows.Forms.TextBox; $t.Multiline = $true; $t.ShortcutsEnabled = $true }
  $t.Dock = 'Fill'; $w.Controls.Add($t); $t.Add_TextChanged({ $w.Text = "box $Kind [" + $t.Text + ']' }); $w.Add_Shown({ [void]$t.Focus() }); [void]$w.ShowDialog()
}
