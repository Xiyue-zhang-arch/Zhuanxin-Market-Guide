$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$addresses = @(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | ForEach-Object { $_.IPv4Address.IPAddress } | Where-Object { $_ -match '^(192\.168\.|172\.(1[6-9]|2\d|3[01])\.|10\.)' })
if ($addresses.Count -ne 1) { throw 'Connect only to your own phone hotspot, then retry.' }
$ip = $addresses[0]
$interface = (Get-NetIPAddress -IPAddress $ip -AddressFamily IPv4).InterfaceIndex
$profile = Get-NetConnectionProfile -InterfaceIndex $interface
if (!$profile.Name -or $profile.Name -match '^YNU(?:\s|$)') { throw 'Campus or unknown network. Connect your personal hotspot first.' }
Write-Host "Check personal hotspot name: $($profile.Name)"
if ((Read-Host "Trusted personal hotspot only. Type YES to serve demo guide on $ip port 38621") -cne 'YES') { return }
$backend = $null
try {
  if (-not (Get-NetTCPConnection -State Listen -LocalPort 38620 -ErrorAction SilentlyContinue)) {
    $backend = Start-Process node -ArgumentList 'server/start-market.js' -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 3
  }
  $catalog = Invoke-RestMethod 'http://127.0.0.1:38620/api/market/catalog' -TimeoutSec 6
  if ($catalog.shops.Count -ne 20) { throw 'Check demo backend first.' }
  node server/phone-lan.js $ip
} finally {
  node server/phone-lan.js off
  if ($backend -and !$backend.HasExited) { $backend.Kill() }
}
