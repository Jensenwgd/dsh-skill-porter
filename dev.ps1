# dev.ps1 — local plugin rebuild + reinstall (Windows / PowerShell)
#
# Equivalent of dev.sh. Put in the plugin root.
#
#   .\dev.ps1              # build, reinstall into dsh-tui, run checks
#   .\dev.ps1 -Profile x   # target a different profile

param(
    [string]$Profile = 'dsh-tui',
    [string]$PluginName = 'dsh-tui-skill-porter'
)

$ErrorActionPreference = 'Stop'

Write-Host "==> build" -ForegroundColor Cyan
pnpm build

Write-Host "==> reinstall into profile '$Profile'" -ForegroundColor Cyan
dsh plugin --profile $Profile remove $PluginName 2>$null
dsh plugin --profile $Profile add "file:$PWD"

Write-Host "==> verify" -ForegroundColor Cyan
node scripts/doctor.mjs

Write-Host ""
Write-Host "Restart the TUI to load the plugin: dsh --profile $Profile" -ForegroundColor Green
