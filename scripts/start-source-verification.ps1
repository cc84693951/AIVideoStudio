$ErrorActionPreference='Stop'
$studioProject=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$studioEvidence=Join-Path $studioProject '实片验收/功能对齐验收'
$studioRuntime=Join-Path $studioProject 'packages/desktop-app/src-tauri/resources/sidecar/runtime'
$studioNode=(Get-Command node.exe -ErrorAction Stop).Source
foreach($studioRequired in @($studioNode,(Join-Path $studioRuntime 'ffmpeg/bin/ffmpeg.exe'),(Join-Path $studioRuntime 'python/python.exe'))){if(-not (Test-Path -LiteralPath $studioRequired -PathType Leaf)){throw '缺少开发验收运行组件，请先准备随包组件'}}
$env:STUDIO_STATE_ROOT=Join-Path $studioEvidence 'ui-completion-state'
$env:STUDIO_EXPORT_ROOT=Join-Path $studioEvidence 'ui-completion-outputs'
$env:STUDIO_AUTO_GATEWAY='1'
$env:FFMPEG_BIN=Join-Path $studioRuntime 'ffmpeg/bin/ffmpeg.exe'
$env:FFPROBE_BIN=Join-Path $studioRuntime 'ffmpeg/bin/ffprobe.exe'
$env:STUDIO_TTS_PYTHON=Join-Path $studioRuntime 'python/python.exe'
$env:STUDIO_ASR_PYTHON=$env:STUDIO_TTS_PYTHON
$env:STUDIO_MEDIA_PYTHON=$env:STUDIO_TTS_PYTHON
$env:STUDIO_ASR_MODEL=Join-Path $studioRuntime 'asr/model.int8.onnx'
$env:STUDIO_ASR_TOKENS=Join-Path $studioRuntime 'asr/tokens.txt'
$env:STUDIO_MEDIA_MODULES=Join-Path $studioProject 'packages/desktop-app/src-tauri/resources/sidecar/python'
$env:STUDIO_YTDLP_PYTHON_PATH=$null
# Source mode preserves the project's configured local model service.
$env:STUDIO_BUNDLED_RUNTIME=$null
$env:PYTHONUTF8='1'
$env:NODE_TLS_REJECT_UNAUTHORIZED='1'
$env:NODE_USE_SYSTEM_CA='1'
$env:NEOWOW_ALLOW_PAID_DISPATCH='0'
Push-Location $studioProject
try{& $studioNode --import tsx packages/agent-interface/src/sidecar-server.ts;exit $LASTEXITCODE}finally{Pop-Location}
