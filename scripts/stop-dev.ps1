$ErrorActionPreference = "SilentlyContinue"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$port = if ($env:DEV_PORT) { [int]$env:DEV_PORT } else { 5282 }

Get-CimInstance Win32_Process |
  Where-Object {
    $_.Name -match '^(node|electron)\.exe$' -and
    $_.CommandLine -and (
      $_.CommandLine.Contains($root) -or
      $_.CommandLine -like '*ImagePromptStudio*' -or
      $_.CommandLine -like '*image-prompt-studio*'
    )
  } |
  ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force
  }

Get-NetTCPConnection -LocalPort $port -State Listen |
  ForEach-Object {
    if ($_.OwningProcess -gt 0) {
      Stop-Process -Id $_.OwningProcess -Force
    }
  }

Start-Sleep -Seconds 1
