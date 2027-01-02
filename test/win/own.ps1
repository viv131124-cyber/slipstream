# The screen as Windows itself copies it, to compare our pictures with. For every line "x y w h nx ny" it answers with the colours on a grid, as hex.
Add-Type -AssemblyName System.Drawing
[Console]::Out.WriteLine('ready')
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $v = $l.Split(' ') | ForEach-Object { [int]$_ }; $b = New-Object Drawing.Bitmap $v[2], $v[3]; $g = [Drawing.Graphics]::FromImage($b); $s = New-Object Text.StringBuilder
  try { $g.CopyFromScreen($v[0], $v[1], 0, 0, $b.Size); for ($y = 0; $y -lt $v[5]; $y++) { for ($x = 0; $x -lt $v[4]; $x++) { $c = $b.GetPixel([int][Math]::Floor(($x + .5) * $v[2] / $v[4]), [int][Math]::Floor(($y + .5) * $v[3] / $v[5])); [void]$s.AppendFormat('{0:x2}{1:x2}{2:x2}', $c.R, $c.G, $c.B) } } } catch { [void]$s.Append('no') }
  [Console]::Out.WriteLine($s.ToString()); $g.Dispose(); $b.Dispose()
}
