$ErrorActionPreference = "Stop"

# Installs Cairn for the current user, no administrator rights required.
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$target = Join-Path $env:LOCALAPPDATA "Programs\Cairn"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item (Join-Path $dir "cairn.exe") (Join-Path $target "cairn.exe") -Force
if (Test-Path (Join-Path $dir "cairn.ico")) {
  Copy-Item (Join-Path $dir "cairn.ico") (Join-Path $target "cairn.ico") -Force
}

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($null -eq $userPath) { $userPath = "" }
if ($userPath -notlike "*$target*") {
  $newPath = if ($userPath.TrimEnd(";")) { "$($userPath.TrimEnd(';'));$target" } else { $target }
  [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
  Write-Host "Added $target to your user PATH (open a new terminal to use it)."
}

Write-Host "Cairn installed: $target\cairn.exe"
Write-Host ""
Write-Host "Next steps:"
Write-Host "  cairn app"
Write-Host "  cd <your-repo>; cairn install --harness all"
Write-Host "  cairn check --path `"$PWD`" --agent claude"
