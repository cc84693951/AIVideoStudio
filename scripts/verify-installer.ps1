param([string]$ResumeDirectory)
$ErrorActionPreference='Stop'
$studioProject=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$studioEvidence=Join-Path $studioProject '实片验收/功能对齐验收'
$studioBundle=Get-Content -LiteralPath (Join-Path $studioEvidence 'native-bundle-build.json') -Raw | ConvertFrom-Json
$studioRun=Join-Path $studioEvidence ('installer-'+[Guid]::NewGuid().ToString('N'))
if($ResumeDirectory){$studioRun=[IO.Path]::GetFullPath($ResumeDirectory)}
$studioInstall=Join-Path $studioRun 'installed'
$studioRetained=Join-Path $studioRun 'installed-payload'
foreach($studioTarget in @($studioRun,$studioInstall,$studioRetained)){if(-not [IO.Path]::GetFullPath($studioTarget).StartsWith($studioEvidence+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw '安装验收目录越界'}}
if((Get-FileHash -LiteralPath $studioBundle.installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne $studioBundle.sha256){throw '安装包SHA不匹配'}
$studioNsi=Join-Path $studioBundle.targetDir 'release/nsis/x64/installer.nsi'
$studioReinstall=Get-Content -LiteralPath (Join-Path $studioBundle.targetDir 'release/nsis/x64/pages/reinstall.nsh') -Raw
if($studioReinstall -notmatch 'In update mode, always proceeds without uninstalling'){throw '未确认安装器的UPDATE语义'}
$studioInstallerText=Get-Content -LiteralPath $studioNsi -Raw
if($studioInstallerText -notmatch '/DELETEAPPDATA' -or $studioInstallerText -notmatch 'Install dir passed with `/D=` takes precedence'){throw '未确认数据保留与独立安装目录语义'}
$studioExpectedExe=Join-Path $studioBundle.targetDir 'release/ai-video-studio-shell.exe'
$studioExpectedBytes=[IO.File]::ReadAllBytes($studioExpectedExe)
$studioMarker=[Text.Encoding]::ASCII.GetBytes('__TAURI_BUNDLE_TYPE_VAR_UNK')
$studioByteText=[Text.Encoding]::Latin1.GetString($studioExpectedBytes)
$studioMarkerText=[Text.Encoding]::Latin1.GetString($studioMarker)
$studioMarkerOffset=$studioByteText.IndexOf($studioMarkerText,[StringComparison]::Ordinal)
if($studioMarkerOffset -lt 0 -or $studioByteText.IndexOf($studioMarkerText,$studioMarkerOffset+1,[StringComparison]::Ordinal) -ge 0){throw 'Tauri原始bundle标记不唯一'}
# Tauri restores the source EXE to UNK after packaging; NSIS stores its NSS marker.
$studioExpectedBytes[$studioMarkerOffset+$studioMarker.Length-3]=[byte][char]'N';$studioExpectedBytes[$studioMarkerOffset+$studioMarker.Length-2]=[byte][char]'S';$studioExpectedBytes[$studioMarkerOffset+$studioMarker.Length-1]=[byte][char]'S'
$studioExpectedSha=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($studioExpectedBytes)).ToLowerInvariant()
$studioOldRoot='E:\AIVideoStudio'
function Get-StudioTreeHash([string]$Root){
 if(-not (Test-Path -LiteralPath $Root)){return 'absent'}
 $studioRows=@(Get-ChildItem -LiteralPath $Root -Recurse -File | Sort-Object FullName | ForEach-Object {@{path=[IO.Path]::GetRelativePath($Root,$_.FullName);sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}})
 $studioData=[Text.Encoding]::UTF8.GetBytes(($studioRows | ConvertTo-Json -Depth 4 -Compress));return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($studioData)).ToLowerInvariant()
}
function Get-StudioRegistryState([string]$Key){
 if(-not (Test-Path -LiteralPath $Key)){return 'absent'}
 $studioValues=@();foreach($studioItem in @((Get-Item -LiteralPath $Key))+@(Get-ChildItem -LiteralPath $Key -Recurse)){
  foreach($studioName in @($studioItem.GetValueNames() | Sort-Object)){$studioValues+=@{key=$studioItem.Name;name=$studioName;kind=$studioItem.GetValueKind($studioName).ToString();value=$studioItem.GetValue($studioName,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)}}
 }
 return ($studioValues | Sort-Object { $_.key+':'+$_.name } | ConvertTo-Json -Depth 10 -Compress)
}
New-Item -ItemType Directory -Path $studioRun -Force | Out-Null
$studioOldHash=Get-StudioTreeHash $studioOldRoot
$studioOldHash | Set-Content -LiteralPath (Join-Path $studioRun 'old-installation.sha256') -Encoding utf8NoBOM
$studioKeys=@(@{path='HKCU:\Software\studioplatform\AIVideoStudio';native='HKCU\Software\studioplatform\AIVideoStudio'},@{path='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AIVideoStudio';native='HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\AIVideoStudio'})
foreach($studioKey in $studioKeys){$studioKey.before=Get-StudioRegistryState $studioKey.path;$studioKey.file=Join-Path $studioRun ('registry-'+[Guid]::NewGuid().ToString('N')+'.reg');if($studioKey.before -ne 'absent'){& "$env:SystemRoot/System32/reg.exe" export $studioKey.native $studioKey.file /y | Out-Null;if($LASTEXITCODE -ne 0){throw '原安装登记备份失败'}}}
$studioKeys | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $studioRun 'registry-backups.json') -Encoding utf8NoBOM
$studioInstalled=$false;$studioUninstalled=$false
try{
 if(-not $ResumeDirectory){
  $studioInstaller=Start-Process -FilePath $studioBundle.installer -ArgumentList ('/S /UPDATE /NS /D='+$studioInstall) -WindowStyle Hidden -PassThru
  while(-not $studioInstaller.WaitForExit(10000)){Write-Output '正在独立目录安装验收'}
  if($studioInstaller.ExitCode -ne 0){throw ('安装器退出码：'+$studioInstaller.ExitCode)}
 }
 $studioInstalled=$true
 $studioExe=Join-Path $studioInstall 'ai-video-studio-shell.exe'
 if((Get-FileHash -LiteralPath $studioExe -Algorithm SHA256).Hash.ToLowerInvariant() -ne $studioExpectedSha){throw '安装所得EXE与NSIS实际载荷不一致'}
 if((Get-FileHash -LiteralPath (Join-Path $studioInstall 'sidecar/sidecar.mjs') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $studioBundle.sidecarSha256){throw '安装所得sidecar不是最新版'}
 $studioRuntime=Join-Path $studioInstall 'sidecar/runtime'
 $studioRuntimeManifest=Get-Content -LiteralPath (Join-Path $studioRuntime 'runtime-manifest.json') -Raw | ConvertFrom-Json
 foreach($studioEntry in $studioRuntimeManifest.files){$studioFile=[IO.Path]::GetFullPath((Join-Path $studioRuntime $studioEntry.path));if(-not $studioFile.StartsWith($studioRuntime+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw '运行组件清单路径越界'};if((Get-FileHash -LiteralPath $studioFile -Algorithm SHA256).Hash.ToLowerInvariant() -ne $studioEntry.sha256){throw ('安装组件校验失败：'+$studioEntry.path)}}
 Copy-Item -LiteralPath $studioInstall -Destination $studioRetained -Recurse
 $studioUninstaller=Start-Process -FilePath (Join-Path $studioInstall 'uninstall.exe') -ArgumentList ('/S /UPDATE _?='+$studioInstall) -WindowStyle Hidden -PassThru
 while(-not $studioUninstaller.WaitForExit(10000)){Write-Output '正在卸载隔离验收目录'}
 if($studioUninstaller.ExitCode -ne 0){throw ('卸载器退出码：'+$studioUninstaller.ExitCode)}
 if(Test-Path -LiteralPath $studioExe){throw '验收目录中的主程序未卸载'}
 $studioUninstalled=$true
 Remove-Item -LiteralPath (Join-Path $studioRetained 'uninstall.exe') -Force
}finally{
 foreach($studioKey in $studioKeys){
  if($studioKey.path -notin @('HKCU:\Software\studioplatform\AIVideoStudio','HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AIVideoStudio')){throw '安装登记恢复目标无效'}
  if(Test-Path -LiteralPath $studioKey.path){Remove-Item -LiteralPath $studioKey.path -Recurse -Force}
  if($studioKey.before -ne 'absent'){& "$env:SystemRoot/System32/reg.exe" import $studioKey.file | Out-Null;if($LASTEXITCODE -ne 0){throw ('请使用已保留的登记备份恢复：'+$studioKey.file)}}
 }
}
foreach($studioKey in $studioKeys){if((Get-StudioRegistryState $studioKey.path) -ne $studioKey.before){throw '原安装登记未完全恢复'}}
if((Get-StudioTreeHash $studioOldRoot) -ne $studioOldHash){throw '原0.1安装目录发生变化'}
$studioReport=@{passed=$true;directory=$studioRun;installer=$studioBundle.installer;installerSha256=$studioBundle.sha256;installedExe=(Join-Path $studioRetained 'ai-video-studio-shell.exe');installedExeSha256=$studioExpectedSha;runtimeFileCount=$studioRuntimeManifest.files.Count;silentInstallSucceeded=$studioInstalled;uninstallSucceeded=$studioUninstalled;oldInstallationFilesUnchanged=$true;oldRegistryRestored=$true;firstRunPending=$true}
$studioReport | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $studioEvidence '实际安装卸载与旧版本保留验收.json') -Encoding utf8NoBOM
Write-Output ('PASS 实际NSIS安装与卸载，已还原旧版登记，原0.1文件未改动：'+$studioRun)
