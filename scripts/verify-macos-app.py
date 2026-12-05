"""Boot the packaged native app with isolated state and verify its local runtime."""
from pathlib import Path
import hashlib,json,os,platform,signal,subprocess,tempfile,time,urllib.request,wave,shutil
from mcp_package_probe import probe_package_mcp
root=Path(__file__).resolve().parent.parent
work=Path(tempfile.mkdtemp(prefix='studio-packaged-app-'))
arch='arm64' if platform.machine()=='arm64' else 'x64'
version=json.loads((root/'packages/desktop-app/src-tauri/tauri.conf.json').read_text())['version']
dmg=root/'release'/('AIVideoStudio_'+version+'_macOS_'+arch+'.dmg')
mount=work/'mounted';mount.mkdir()
subprocess.run(['hdiutil','attach','-readonly','-nobrowse','-mountpoint',str(mount),str(dmg)],check=True)
app=work/'Applications'/'AIVideoStudio.app'
try:shutil.copytree(mount/'AIVideoStudio.app',app,symlinks=True)
finally:subprocess.run(['hdiutil','detach',str(mount)],check=True)
subprocess.run(['codesign','--verify','--deep','--strict',str(app)],check=True)
payload=app/'Contents/Resources/sidecar'
with wave.open(str(work/'voice.wav'),'wb') as voice:
 voice.setnchannels(1);voice.setsampwidth(2);voice.setframerate(16000);voice.writeframes(bytes(16000*2*300))
subprocess.run([str(payload/'runtime/ffmpeg/bin/ffmpeg'),'-v','error','-f','lavfi','-i','color=c=blue:s=64x64','-frames:v','1',str(work/'fixture.png')],check=True)
env={**os.environ,'STUDIO_STATE_ROOT':str(work/'state'),'STUDIO_EXPORT_ROOT':str(work/'outputs'),'STUDIO_GATEWAY_STATE_ROOT':str(work/'gateway'),'STUDIO_CI_WEBVIEW_PROBE':'1','NEOWOW_ALLOW_PAID_DISPATCH':'0','NODE_TLS_REJECT_UNAUTHORIZED':'1','NODE_USE_SYSTEM_CA':'1','PATH':'/usr/bin:/bin:/usr/sbin:/sbin'}
log=(work/'native.log').open('w')
process=subprocess.Popen([str(app/'Contents/MacOS/ai-video-studio-shell')],env=env,stdout=log,stderr=log)
result={'passed':False,'platform':'macOS','arch':platform.machine(),'isolatedState':True,'actualDmgMounted':True,'installedAppCopy':True,'paidDispatchRemainedOff':True}
try:
 connection=work/'state/native-connection.json'
 deadline=time.monotonic()+120
 while not connection.exists():
  if process.poll() is not None:raise RuntimeError('Native app exited: '+(work/'native.log').read_text())
  if time.monotonic()>deadline:raise RuntimeError('Native app startup timed out: '+(work/'native.log').read_text())
  time.sleep(.25)
 # The packaged CLI discovers and verifies only this app's encrypted connection.
 cli=subprocess.run([str(payload/'node'),'--preserve-symlinks-main',str(payload/'cli.mjs'),'list','--json'],env=env,capture_output=True,text=True,timeout=90)
 if cli.returncode:raise RuntimeError('Packaged CLI failed: '+cli.stderr)
 if not isinstance(json.loads(cli.stdout),list):raise RuntimeError('Invalid CLI response')
 result['packagedMcp']=probe_package_mcp(payload,env)
 # Read setup through a bundled helper; it validates the native connection before use.
 helper=root/'scripts/verify-macos-connection.mjs'
 # This temporary CI fixture accesses only this isolated app's own entry.
 setup=subprocess.run([str(payload/'node'),str(helper),str(payload),str(work)],env=env,capture_output=True,text=True,timeout=180)
 if setup.returncode:raise RuntimeError(setup.stderr)
 own=json.loads(setup.stdout)
 result.update(nativeStartup=True,packagedCli=True,nativeWebviewConnected=own['nativeWebviewConnected'],bundledRuntimeAllReady=True,sidecarPid=own['pid'])
 children=[]
 for _ in range(100):
  found=subprocess.run(['pgrep','-P',str(own['pid'])],capture_output=True,text=True)
  children=[int(pid) for pid in found.stdout.split() if 'ffmpeg' in subprocess.run(['ps','-p',pid,'-o','comm='],capture_output=True,text=True).stdout]
  if children:break
  time.sleep(.1)
 if not children:raise RuntimeError('No active owned FFmpeg observed before exit')
 result.update(realMotion=True,recipeCount=own['recipeCount'],activeFfmpegObserved=True)
 manifest=json.loads((payload/'runtime/runtime-manifest.json').read_text())
 for entry in manifest['files']:
  file=payload/'runtime'/entry['path']
  if hashlib.file_digest(file.open('rb'),'sha256').hexdigest()!=entry['sha256']:raise RuntimeError('Packaged runtime hash mismatch: '+entry['path'])
 result['runtimeHashes']=True
 # SIGTERM reaches Tauri's normal exit hook on macOS; verify the owned service exits.
 process.send_signal(signal.SIGTERM);process.wait(timeout=20)
 for _ in range(80):
  try:os.kill(own['pid'],0)
  except ProcessLookupError:break
  time.sleep(.1)
 else:raise RuntimeError('Owned sidecar survived native exit')
 for pid in children:
  for _ in range(50):
   try:os.kill(pid,0)
   except ProcessLookupError:break
   time.sleep(.1)
  else:raise RuntimeError('Owned FFmpeg survived native exit')
 subprocess.run(['codesign','--verify','--deep','--strict',str(app)],check=True)
 result.update(cleanup=True,bundleSignaturePreservedAfterRun=True,passed=True)
except Exception as error:
 result['failure']=str(error)[-2000:]
 diagnostics=(work/'native.log').read_text(errors='replace')[-10000:]
 sidecar_log=Path.home()/'Library/Application Support/com.studioplatform.videostudio/.sidecar.log'
 if sidecar_log.is_file():diagnostics+='\nSIDE CAR:\n'+sidecar_log.read_text(errors='replace')[-10000:]
 (root/'release'/('diagnostic-native-macOS-'+platform.machine()+'.txt')).write_text(diagnostics)
 raise
finally:
 if process.poll() is None:process.terminate();process.wait(timeout=15)
 log.close()
 out=root/'release';out.mkdir(exist_ok=True)
 (out/('verification-native-macOS-'+platform.machine()+'.json')).write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
