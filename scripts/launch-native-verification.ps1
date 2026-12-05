param([string]$ExecutablePath)
$ErrorActionPreference='Stop'
$studioRoot=(Get-Location).Path
$studioRelease=[IO.Path]::GetFullPath((Join-Path $studioRoot 'packages\desktop-app\src-tauri\target\release'))
if($ExecutablePath){$studioExeOverride=[IO.Path]::GetFullPath($ExecutablePath);if(-not $studioExeOverride.StartsWith($studioRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $studioExeOverride -PathType Leaf)){throw '安装验收可执行文件不在当前工程内'};$studioRelease=Split-Path -LiteralPath $studioExeOverride}
if(-not $studioRelease.StartsWith($studioRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw '原生构建目录不在工程内'}
$studioPayload=Join-Path $studioRoot 'packages\desktop-app\src-tauri\resources\sidecar'
if($ExecutablePath){$studioPayload=Join-Path $studioRelease 'sidecar'}
Write-Output '正在准备原生验收资源'
$studioTargetPayload=Join-Path $studioRelease 'sidecar'
$studioSourceVersion=Join-Path $studioPayload 'python\yt_dlp\version.py'
$studioTargetVersion=Join-Path $studioTargetPayload 'python\yt_dlp\version.py'
$studioSamePython=(Test-Path -LiteralPath $studioTargetVersion) -and ((Get-FileHash -LiteralPath $studioSourceVersion).Hash -eq (Get-FileHash -LiteralPath $studioTargetVersion).Hash)
$studioSourceRuntime=Join-Path $studioPayload 'runtime/runtime-manifest.json'
$studioTargetRuntime=Join-Path $studioTargetPayload 'runtime/runtime-manifest.json'
$studioSameRuntime=(Test-Path -LiteralPath $studioTargetRuntime) -and ((Get-FileHash -LiteralPath $studioSourceRuntime).Hash -eq (Get-FileHash -LiteralPath $studioTargetRuntime).Hash) -and (Test-Path -LiteralPath (Join-Path $studioTargetPayload 'runtime/asr/model.int8.onnx')) -and (Test-Path -LiteralPath (Join-Path $studioTargetPayload 'runtime/python/python.exe'))
New-Item -ItemType Directory -Path $studioTargetPayload -Force | Out-Null
if($studioPayload -ne $studioTargetPayload){foreach($studioResource in Get-ChildItem -LiteralPath $studioPayload){
 if($studioResource.Name -eq 'python' -and $studioSamePython){continue}
 if($studioResource.Name -eq 'runtime' -and $studioSameRuntime){continue}
 Copy-Item -LiteralPath $studioResource.FullName -Destination $studioTargetPayload -Recurse -Force
}}
$studioRun=Join-Path $studioRoot ('实片验收\功能对齐验收\native-'+[Guid]::NewGuid().ToString('N'))
$studioProfile=Join-Path $env:TEMP ('studio-native-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $studioRun,$studioProfile -Force | Out-Null
$studioDebugger=Get-NetTCPConnection -State Listen -LocalPort 9237 -ErrorAction SilentlyContinue
if($studioDebugger){throw '验收调试端口已占用，未启动应用'}
$env:WEBVIEW2_USER_DATA_FOLDER=$studioProfile
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9237 --remote-debugging-address=127.0.0.1'
$env:STUDIO_STATE_ROOT=Join-Path $studioRun 'state'
$env:STUDIO_EXPORT_ROOT=Join-Path $studioRun 'outputs'
$env:STUDIO_GATEWAY_STATE_ROOT=Join-Path $studioRun 'gateway'
$env:NEOWOW_ALLOW_PAID_DISPATCH='0'
$studioCliMarker=Join-Path $studioRun 'unexpected-cli-call'
$studioCliSentinel=Join-Path $studioRun 'never-call-cli.mjs'
$studioMarkerJson=ConvertTo-Json -InputObject $studioCliMarker -Compress
Set-Content -LiteralPath $studioCliSentinel -Value ('import fs from "node:fs";fs.writeFileSync('+$studioMarkerJson+',"called");process.exit(99);') -Encoding utf8NoBOM
$env:NEOWOW_CLI_MJS=$studioCliSentinel
foreach($studioRuntimeVar in 'STUDIO_TTS_PYTHON','STUDIO_ASR_PYTHON','STUDIO_MEDIA_PYTHON','FFMPEG_BIN','FFPROBE_BIN','STUDIO_ASR_MODEL','STUDIO_ASR_TOKENS'){[Environment]::SetEnvironmentVariable($studioRuntimeVar,$null,'Process')}
$env:NODE_TLS_REJECT_UNAUTHORIZED='1'
$env:NODE_USE_SYSTEM_CA='1'
$studioExe=Join-Path $studioRelease 'ai-video-studio-shell.exe'
$env:PATH=$env:SystemRoot+';'+$env:SystemRoot+'\System32;'+$env:SystemRoot+'\System32\WindowsPowerShell\v1.0'
$studioApp=Start-Process -FilePath $studioExe -WorkingDirectory $studioRelease -WindowStyle Hidden -PassThru
$studioListeners=@(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -in 4310,4320 | Select-Object LocalPort,OwningProcess)
$studioManifest=@{cliMarker=$studioCliMarker;baselineListeners=$studioListeners;pid=$studioApp.Id;exe=$studioExe;start=$studioApp.StartTime.ToUniversalTime().ToString('o');root=$studioRun;profile=$studioProfile;debugPort=9237}
$studioManifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $studioRoot '实片验收\功能对齐验收\native-run.json') -Encoding utf8NoBOM
Write-Output ('原生验收应用已启动，PID '+$studioApp.Id)

