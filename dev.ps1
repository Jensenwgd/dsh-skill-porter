# dev.ps1 — local plugin rebuild + reinstall (Windows / PowerShell)
#
# Equivalent of dev.sh. Put in the plugin root.
#
#   .\dev.ps1              # build, reinstall into dsh-tui, run checks
#   .\dev.ps1 -Profile x   # target a different profile

param(
    [string]$ProfileName = 'dsh-tui',
    [string]$PluginName = 'dsh-tui-skill-porter'
)

$ErrorActionPreference = 'Stop'

Write-Host "==> build" -ForegroundColor Cyan
pnpm build

Write-Host "==> reinstall into profile '$ProfileName'" -ForegroundColor Cyan
# 'remove' is expected to fail when the plugin is not installed yet. Run it with
# ErrorActionPreference lowered so its native stderr does not abort the script:
# under 'Stop' a bare `2>$null` can surface native stderr as an ErrorRecord and
# kill the whole dev.ps1. Lower to 'Continue' for the call, then restore.
$ErrorActionPreference = 'Continue'
dsh plugin --profile $ProfileName remove $PluginName 2>$null
$ErrorActionPreference = 'Stop'
dsh plugin --profile $ProfileName add "file:$PWD"

Write-Host "==> verify" -ForegroundColor Cyan
node scripts/doctor.mjs

Write-Host ""
Write-Host "Restart the TUI to load the plugin: dsh --profile $ProfileName" -ForegroundColor Green
