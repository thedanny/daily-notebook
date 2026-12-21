# Creates a browser app-window shortcut on the current Windows desktop.
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$destination = Join-Path $desktop 'Daybook.lnk'
$localData = [Environment]::GetFolderPath('LocalApplicationData')
$iconDir = Join-Path $localData 'Daybook'
$icon = Join-Path $iconDir 'daybook.ico'
$source = Join-Path $PSScriptRoot '..\public\daybook.ico'
if (Test-Path -LiteralPath $destination) { throw 'Daybook.lnk already exists. No changes made.' }
if (-not (Test-Path -LiteralPath $source)) { throw 'Run node build.mjs to create the app icon first.' }
$x86 = [Environment]::GetFolderPath('ProgramFilesX86')
$browser = @(
    "$x86\Microsoft\Edge\Application\msedge.exe"
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    "$localData\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $browser) { throw 'No supported browser found. Open the local Daybook URL in a browser.' }
if (-not (Test-Path -LiteralPath $iconDir)) { New-Item -ItemType Directory -Path $iconDir | Out-Null }
if (Test-Path -LiteralPath $icon) {
    if ((Get-FileHash -LiteralPath $icon).Hash -ne (Get-FileHash -LiteralPath $source).Hash) {
        throw 'The icon destination already contains a different file.'
    }
} else {
    Copy-Item -LiteralPath $source -Destination $icon
}
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($destination)
$shortcut.TargetPath = $browser
$shortcut.Arguments = '--app=http://127.0.0.1:4317/'
$shortcut.WorkingDirectory = Split-Path -Parent $browser
$shortcut.Description = 'Open Daybook daily notebook'
$shortcut.IconLocation = "$icon,0"
$shortcut.Save()
$check = $shell.CreateShortcut($destination)
if ($check.TargetPath -ne $browser -or $check.Arguments -ne $shortcut.Arguments -or
    -not (Test-Path -LiteralPath $destination) -or -not (Test-Path -LiteralPath $icon)) {
    throw 'Shortcut verification failed.'
}
Write-Output 'Daybook desktop shortcut created and verified.'
