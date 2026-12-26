$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot\.."
$items=@('deploy/guest.js','deploy/Caddyfile','deploy/market-guest.service','deploy/README.md')
$assets=@('utils/demo.js','utils/facilities.js','utils/sample.js') + @('01','06','07','08','13','14','16').ForEach({ "art/$_.png" })
tar.exe -czf deploy/market-guest.tar.gz -C deploy guest.js Caddyfile market-guest.service README.md -C ../miniprogram @assets
if ($LASTEXITCODE) { throw 'Archive failed' }
tar.exe -tf deploy/market-guest.tar.gz
