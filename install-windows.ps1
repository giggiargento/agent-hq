# Instala Whalemate Agent HQ en Windows. Se puede volver a ejecutar para actualizar (no pisa workspace ni datos).
param(
  [string]$AppDir = (Join-Path $env:LOCALAPPDATA 'WhalemateAgentHQ\app'),
  [string]$WorkspaceDir = (Join-Path $env:USERPROFILE 'WhalemateAgentHQ\workspace'),
  [switch]$NoShortcuts,
  [switch]$NoLogin
)
$ErrorActionPreference = 'Stop'
$src = Join-Path $PSScriptRoot 'app'
function Stop-Install($m) { Write-Host "`n$m`n" -ForegroundColor Red; exit 1 }

# 1. Node >= 24
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Stop-Install "Falta Node.js. Instala Node 24 o superior desde https://nodejs.org y volve a ejecutar este instalador." }
$major = [int](& node -p "process.versions.node.split('.')[0]")
if ($major -lt 24) { Stop-Install "Tenes Node $major y hace falta Node 24 o superior. Actualizalo desde https://nodejs.org y volve a ejecutar este instalador." }

# 2. Claude Code
$cfg = Join-Path $env:USERPROFILE '.agentcore\whalemate-product-os\claude'
$claudeBin = & node (Join-Path $src 'scripts\check-claude.mjs') $cfg
$code = $LASTEXITCODE
if ($code -eq 3) { Stop-Install "No encontre Claude Code. Instala la app Claude (claude.ai/download) o Claude Code (https://claude.com/claude-code), inicia sesion con tu cuenta del equipo y volve a ejecutar este instalador." }
$claudeBin = ($claudeBin | Select-Object -First 1)

# 3. App (se reemplaza siempre)
if (Test-Path $AppDir) { Remove-Item -Recurse -Force $AppDir }
New-Item -ItemType Directory -Force $AppDir | Out-Null
Copy-Item -Recurse -Force (Join-Path $src '*') $AppDir
Write-Host "App instalada en $AppDir"

# 4. Workspace (nunca se pisa)
$wsCfg = Join-Path $WorkspaceDir '.agentcore'
if (Test-Path (Join-Path $wsCfg 'workspace.yaml')) { Write-Host "Workspace existente, se conserva: $WorkspaceDir" }
else {
  New-Item -ItemType Directory -Force $WorkspaceDir | Out-Null
  Copy-Item -Recurse -Force (Join-Path $PSScriptRoot 'workspace\.agentcore') $WorkspaceDir
  Write-Host "Workspace creado en $WorkspaceDir"
}

# 5. Accesos directos
if (-not $NoShortcuts) { & (Join-Path $AppDir 'scripts\windows\install-shortcuts.ps1') -Workspace $WorkspaceDir }

# 6. Login (una sola vez)
if ($code -eq 4 -and -not $NoLogin) {
  $cmd = "`$env:CLAUDE_CONFIG_DIR='$cfg'; Remove-Item Env:ANTHROPIC_API_KEY -ErrorAction SilentlyContinue; Write-Host 'Inicia sesion con tu cuenta Claude Team en el navegador. Al terminar, cerra esta ventana y abri Agent HQ.'; & '$claudeBin' auth login"
  Start-Process powershell -ArgumentList '-NoExit', '-NoProfile', '-Command', $cmd
  Write-Host "Se abrio una ventana para iniciar sesion en Claude (solo la primera vez)."
}
Write-Host "`nListo. Abri 'Agent HQ' desde el escritorio o el menu Inicio." -ForegroundColor Green
