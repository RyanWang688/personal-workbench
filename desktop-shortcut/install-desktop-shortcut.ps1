param(
  [string]$Url = 'https://ryanwang688.github.io/personal-workbench/?mode=quicknote#qn=new',
  [string]$ShortcutName = "$([char]0x65B9)$([char]0x5BF8) $([char]0x00B7) $([char]0x5FEB)$([char]0x901F)$([char]0x7B14)$([char]0x8BB0).lnk"
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir
$icoPath = Join-Path $repoRoot 'brand\fangcun.ico'

$candidates = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$browser = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) {
  throw 'Browser executable (Chrome/Edge) not found.'
}

$desktop = [Environment]::GetFolderPath('Desktop')
if (-not (Test-Path $desktop)) {
  throw "Desktop path not found: $desktop"
}

$tmpLnk = Join-Path $env:TEMP "fangcun_shortcut_$([Guid]::NewGuid().ToString('N').Substring(0,8)).lnk"
$lnkPath = Join-Path $desktop $ShortcutName
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($tmpLnk)
$sc.TargetPath = $browser
$sc.Arguments = "--app=`"$Url`" --window-size=560,720"
$sc.WorkingDirectory = $repoRoot
$sc.Description = 'Fangcun Quick Note Launcher'
if (Test-Path $icoPath) {
  $sc.IconLocation = "$icoPath,0"
}
$sc.Save()

Move-Item -LiteralPath $tmpLnk -Destination $lnkPath -Force
Write-Output "CREATED_SHORTCUT: $lnkPath -> $browser ($Url)"
