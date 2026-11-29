# Creates "Agent HQ" and "Cerrar Agent HQ" shortcuts on the Desktop and in the Start menu.
param([string]$Workspace = 'E:\Whalemate\Producto\product-os')
$here = $PSScriptRoot
$icon = Join-Path $here 'agent-hq.ico'
$shell = New-Object -ComObject WScript.Shell
$targets = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'Whalemate'))
foreach ($dir in $targets) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  foreach ($s in @(
    @{ Name = 'Agent HQ'; Script = 'start-agent-hq.ps1'; Args = "-Workspace `"$Workspace`""; Desc = 'Abrir Whalemate Agent HQ' },
    @{ Name = 'Cerrar Agent HQ'; Script = 'stop-agent-hq.ps1'; Args = ''; Desc = 'Cerrar Whalemate Agent HQ de forma segura' })) {
    $lnk = $shell.CreateShortcut((Join-Path $dir "$($s.Name).lnk"))
    $lnk.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $here $s.Script)`" $($s.Args)"
    $lnk.WorkingDirectory = $here
    $lnk.Description = $s.Desc
    if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
    $lnk.WindowStyle = 7
    $lnk.Save()
  }
}
Write-Output "Accesos directos creados en: $($targets -join ', ')"
