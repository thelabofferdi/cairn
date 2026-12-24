$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$version = (Select-String -Path "Cargo.toml" -Pattern '^version = "(.*)"').Matches[0].Groups[1].Value
$bin = "target\release\cairn.exe"
if (-not (Test-Path $bin)) {
  throw "Release binary not found: $bin (run cargo build --release first)"
}

$dist = "dist"
$name = "cairn-$version-windows-x86_64"
$stage = Join-Path $dist $name
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force -Path $stage | Out-Null

Copy-Item $bin (Join-Path $stage "cairn.exe")
Copy-Item "packaging\install.ps1" (Join-Path $stage "install.ps1")
Copy-Item "packaging\README.md" (Join-Path $stage "README.md")
Copy-Item "icons\icon.ico" (Join-Path $stage "cairn.ico")
if (Test-Path "landing") {
  Copy-Item -Recurse "landing" (Join-Path $stage "landing")
}

$zip = Join-Path $dist "$name.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip
Remove-Item -Recurse -Force $stage

$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
"$hash  $name.zip" | Set-Content (Join-Path $dist "SHA256SUMS-windows.txt")
Write-Host "Archive: $zip"
Get-ChildItem $dist | Format-Table Name, Length
