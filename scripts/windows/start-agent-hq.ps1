# Starts Whalemate Agent HQ (agent-core server, hidden) and opens the app window. Safe to run twice.
param(
  [string]$Workspace = 'E:\Whalemate\Producto\product-os',
  [int]$Port = 4317,
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$url = "http://127.0.0.1:$Port"
$dataDir = Join-Path $env:USERPROFILE '.agentcore\whalemate-product-os\data'
$logDir = Join-Path $dataDir 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null

function Test-Up { try { Invoke-RestMethod "$url/api/mode" -TimeoutSec 2 | Out-Null; return $true } catch { return $false } }

if (-not (Test-Up)) {
  $node = (Get-Command node -ErrorAction Stop).Source
  $dist = Join-Path $root 'apps\hq\dist\index.html'
  if (-not (Test-Path $dist)) {
    Push-Location (Join-Path $root 'apps\hq'); try { & npm run build | Out-File (Join-Path $logDir 'build.log') } finally { Pop-Location }
  }
  $env:ANTHROPIC_API_KEY = $null
  Start-Process -FilePath $node -ArgumentList @("`"$root\packages\cli\src\acore.mjs`"", '--workspace', "`"$Workspace`"", 'serve', '--port', $Port) `
    -WorkingDirectory $root -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logDir 'server.log') -RedirectStandardError (Join-Path $logDir 'server.err.log')
  for ($i = 0; $i -lt 40 -and -not (Test-Up); $i++) { Start-Sleep -Milliseconds 250 }
  if (-not (Test-Up)) { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show("Agent HQ no pudo iniciar. Revisá $logDir\server.err.log", 'Agent HQ') | Out-Null; exit 1 }
}

if ($NoBrowser) { exit 0 }
# Prefer an app-like window (Edge --app); fall back to the default browser.
# Chrome first: links from the app (Linear, GitHub) then open in Giggi's Chrome, where she is signed in.
$browser = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($browser) { Start-Process $browser -ArgumentList "--app=$url", '--window-size=1600,960' } else { Start-Process $url }
