# Gracefully stops Whalemate Agent HQ (running tasks are interrupted safely and requeued on next start).
param([int]$Port = 4317)
$tokenFile = Join-Path $env:USERPROFILE '.agentcore\whalemate-product-os\data\api-token'
if (-not (Test-Path $tokenFile)) { exit 0 }
$token = (Get-Content $tokenFile -Raw).Trim()
try { Invoke-RestMethod "http://127.0.0.1:$Port/api/shutdown" -Method Post -Headers @{ 'x-agentcore-token' = $token } -ContentType 'application/json' -Body '{}' -TimeoutSec 5 | Out-Null } catch { }
