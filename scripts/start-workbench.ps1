$ErrorActionPreference = 'Stop'
$studioRoot = Split-Path -Parent $PSScriptRoot
$studioExe = Join-Path $studioRoot 'packages\desktop-app\src-tauri\target\release\ai-video-studio-shell.exe'
if (-not (Test-Path -LiteralPath $studioExe -PathType Leaf)) { throw '找不到工作台程序，请先完成桌面构建或运行安装包。' }
$studioPython = Join-Path $studioRoot '.local-tts\Scripts\python.exe'
$studioBundledPython=Join-Path (Split-Path -Parent $studioExe) 'sidecar\runtime\python\python.exe'
if (-not $env:STUDIO_TTS_PYTHON -and -not (Test-Path -LiteralPath $studioBundledPython) -and (Test-Path -LiteralPath $studioPython)) { $env:STUDIO_TTS_PYTHON = $studioPython }
$env:NODE_TLS_REJECT_UNAUTHORIZED = '1'
$env:NODE_USE_SYSTEM_CA = '1'
$studioRunning = Get-Process -Name 'ai-video-studio-shell' -ErrorAction SilentlyContinue | Where-Object Path -EQ $studioExe | Select-Object -First 1
if ($studioRunning) {
    (New-Object -ComObject WScript.Shell).AppActivate($studioRunning.Id) | Out-Null
} else {
    # This script is the user's interactive desktop entry point.
    $studioRunning = Start-Process -FilePath $studioExe -WorkingDirectory $studioRoot -PassThru
}
$studioRunning.WaitForExit()
