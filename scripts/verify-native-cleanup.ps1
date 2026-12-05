$ErrorActionPreference='Stop'
$studioManifest=Get-Content -Raw -LiteralPath '实片验收\功能对齐验收\native-run.json' | ConvertFrom-Json
$studioAppProc=Get-Process -Id $studioManifest.pid
if($studioAppProc.Path -ne $studioManifest.exe){throw '验收进程身份不匹配'}
$studioNodes=@(Get-CimInstance Win32_Process -Filter ('ParentProcessId='+$studioAppProc.Id) | Where-Object Name -eq 'node.exe')
if($studioNodes.Count -ne 1){throw '没有找到唯一的验收服务进程'}
$studioNodeId=$studioNodes[0].ProcessId
$studioFfmpeg=@()
for($studioAttempt=0;$studioAttempt -lt 30;$studioAttempt++){
 $studioFfmpeg=@(Get-CimInstance Win32_Process -Filter ('ParentProcessId='+$studioNodeId) | Where-Object Name -match 'ffmpeg')
 if($studioFfmpeg.Count){break}
 Start-Sleep -Milliseconds 150
}
$studioCloseSent=$studioAppProc.CloseMainWindow()
$studioExited=$studioAppProc.WaitForExit(10000)
Start-Sleep -Milliseconds 500
$studioNodeAlive=[bool](Get-Process -Id $studioNodeId -ErrorAction SilentlyContinue)
$studioFfmpegAlive=@($studioFfmpeg | Where-Object {Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue})
$studioCleanup=@{closeSent=$studioCloseSent;applicationExited=$studioExited;sidecarExited=(-not $studioNodeAlive);activeFfmpegObserved=($studioFfmpeg.Count -gt 0);ffmpegExited=($studioFfmpegAlive.Count -eq 0)}
$studioUiPath=Join-Path $studioManifest.root 'native-ui.json'
$studioUiReport=Get-Content -Raw -LiteralPath $studioUiPath | ConvertFrom-Json
$studioUiReport | Add-Member -NotePropertyName cleanup -NotePropertyValue $studioCleanup -Force
$studioUiReport.cleanupPending=$false
$studioUiReport | Add-Member -NotePropertyName cleanupPassed -NotePropertyValue ($studioExited -and (-not $studioNodeAlive) -and ($studioFfmpegAlive.Count -eq 0) -and ($studioFfmpeg.Count -gt 0)) -Force
$studioUiReport | ConvertTo-Json -Depth 15 | Set-Content -LiteralPath $studioUiPath -Encoding utf8NoBOM
$studioCleanup | ConvertTo-Json
if(-not $studioUiReport.cleanupPassed){throw '退出清理尚未全部通过'}

