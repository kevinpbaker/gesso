param([int]$x, [int]$y, [int]$w, [int]$h)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'; $form.StartPosition = 'Manual'; $form.TopMost = $true
$form.Location = New-Object System.Drawing.Point $x, $y
$form.Size = New-Object System.Drawing.Size $w, $h
$form.AllowDrop = $true
function Say($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 5)); [Console]::Out.Flush() }
$form.Add_DragEnter({ $_.Effect = $_.AllowedEffect -band [System.Windows.Forms.DragDropEffects]::Copy; if ($_.Effect -eq 'None') { $_.Effect = $_.AllowedEffect } })
$form.Add_DragDrop({
  $got = @{}
  foreach ($f in $_.Data.GetFormats($false)) {
    try {
      $d = $_.Data.GetData($f, $false)
      if ($f -eq 'FileDrop') { $got[$f] = @($d | Where-Object { $_ } | ForEach-Object { "$_ (" + $(if (Test-Path -LiteralPath $_) { (Get-Item -LiteralPath $_).Length } else { 'absent' }) + ')' }) }
      elseif ($d -is [System.IO.Stream]) { $b = New-Object byte[] 200; $n = $d.Read($b, 0, 200); $got[$f] = "stream $($d.Length): " + ([Text.Encoding]::UTF8.GetString($b, 0, $n) -replace '[^ -~]', '.') }
      elseif ($null -eq $d) { $got[$f] = 'null' }
      else { $s = "$d"; $got[$f] = $s.Substring(0, [Math]::Min(160, $s.Length)) }
    } catch { $got[$f] = "error $($_.Exception.Message)" }
  }
  Say @{ dropped = $got }
})
$form.Add_Shown({ Say 'ready' })
[System.Windows.Forms.Application]::Run($form)
