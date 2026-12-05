$ErrorActionPreference='Stop'
$studioProject=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$studioRelease=Join-Path $studioProject 'packages/desktop-app/src-tauri/target/release'
$studioExe=Join-Path $studioRelease 'ai-video-studio-shell.exe'
if(-not (Test-Path -LiteralPath $studioExe)){throw '请先完成Tauri release编译与原生验收'}
$studioTarget=Join-Path $env:TEMP ('studio-nsis-'+[Guid]::NewGuid().ToString('N'))
if([IO.DriveInfo]::new([IO.Path]::GetPathRoot($studioTarget)).DriveFormat -ne 'NTFS'){throw 'NSIS临时目录必须在NTFS磁盘'}
$studioTargetRelease=Join-Path $studioTarget 'release'
New-Item -ItemType Directory -Path $studioTargetRelease -Force | Out-Null
Copy-Item -LiteralPath $studioExe -Destination (Join-Path $studioTargetRelease 'ai-video-studio-shell.exe')
# A newly copied EXE may briefly be held by the system scanner. The bundler must
# be able to write its NSIS marker before compression begins.
$studioMarkerWritable=$false
for($studioAttempt=0;$studioAttempt -lt 30;$studioAttempt++){
 try{$studioProbe=[IO.File]::Open((Join-Path $studioTargetRelease 'ai-video-studio-shell.exe'),[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None);$studioProbe.Dispose();$studioMarkerWritable=$true;break}catch{Start-Sleep -Milliseconds 500}
}
if(-not $studioMarkerWritable){throw '临时EXE仍被占用，未开始压缩安装包'}
Start-Sleep -Milliseconds 500
$env:CARGO_TARGET_DIR=$studioTarget
$env:PATH=(Join-Path $studioProject 'packages/desktop-app/src-tauri/resources/sidecar')+';'+(Join-Path $env:USERPROFILE '.cargo/bin')+';'+$env:PATH
$env:NODE_TLS_REJECT_UNAUTHORIZED='1'
$env:NODE_USE_SYSTEM_CA='1'
Push-Location (Join-Path $studioProject 'packages/desktop-app')
try{& ../../node_modules/.bin/tauri.cmd bundle --ci --bundles nsis --no-sign --config src-tauri/native-verification.conf.json;if($LASTEXITCODE -ne 0){throw 'NSIS打包失败'}}finally{Pop-Location}
$studioBuilt=@(Get-ChildItem -LiteralPath (Join-Path $studioTargetRelease 'bundle/nsis') -File -Filter '*-setup.exe')
if($studioBuilt.Count -ne 1){throw '未发现唯一的新安装包'}
$studioBundleDirectory=Join-Path $studioRelease 'bundle/nsis';New-Item -ItemType Directory -Path $studioBundleDirectory -Force | Out-Null
$studioDestination=Join-Path $studioBundleDirectory $studioBuilt[0].Name
$studioSha=(Get-FileHash -LiteralPath $studioBuilt[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if(Test-Path -LiteralPath $studioDestination){
 $studioPreviousSha=(Get-FileHash -LiteralPath $studioDestination -Algorithm SHA256).Hash.ToLowerInvariant()
 if($studioPreviousSha -ne $studioSha){$studioHistory=Join-Path $studioRelease 'bundle/history';New-Item -ItemType Directory -Path $studioHistory -Force | Out-Null;Copy-Item -LiteralPath $studioDestination -Destination (Join-Path $studioHistory ($studioPreviousSha+'.exe')) -Force}
}
Copy-Item -LiteralPath $studioBuilt[0].FullName -Destination $studioDestination -Force
if((Get-FileHash -LiteralPath $studioDestination -Algorithm SHA256).Hash.ToLowerInvariant() -ne $studioSha){throw '安装包复制SHA256核验失败'}
$studioReport=@{passed=$true;createdAt=[DateTime]::UtcNow.ToString('o');targetDir=$studioTarget;installer=$studioDestination;bytes=(Get-Item -LiteralPath $studioDestination).Length;sha256=$studioSha;exeSha256=(Get-FileHash -LiteralPath $studioExe -Algorithm SHA256).Hash.ToLowerInvariant();sidecarSha256=(Get-FileHash -LiteralPath (Join-Path $studioProject 'packages/desktop-app/src-tauri/resources/sidecar/sidecar.mjs') -Algorithm SHA256).Hash.ToLowerInvariant();runtimeManifestSha256=(Get-FileHash -LiteralPath (Join-Path $studioProject 'packages/desktop-app/src-tauri/resources/sidecar/runtime/runtime-manifest.json') -Algorithm SHA256).Hash.ToLowerInvariant();existingInstallationReplaced=$false}
$studioReport | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $studioProject '实片验收/功能对齐验收/native-bundle-build.json') -Encoding utf8NoBOM
$studioReport | ConvertTo-Json -Depth 5
