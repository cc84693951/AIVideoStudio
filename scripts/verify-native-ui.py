from pathlib import Path
from urllib.parse import quote
import json,time,uuid,urllib.request,wave,re,os,subprocess,hashlib
from playwright.sync_api import sync_playwright,expect
from mcp_package_probe import probe_package_mcp
out=Path("实片验收/功能对齐验收")
manifest=json.loads((out/"native-run.json").read_text("utf-8-sig"))
reportdir=Path(manifest["root"])
for attempt in range(40):
 try:
  urllib.request.urlopen("http://127.0.0.1:"+str(manifest["debugPort"])+"/json/version",timeout=1).close()
  break
 except Exception:time.sleep(0.25)
with sync_playwright() as runtime:
 browser=runtime.chromium.connect_over_cdp("http://127.0.0.1:"+str(manifest["debugPort"]),timeout=30000)
 for attempt in range(300):
  pages=[page for context in browser.contexts for page in context.pages]
  found=[page for page in pages if "tauri.localhost" in page.url or page.url.startswith("tauri:")]
  if found:break
  if pages:pages[0].wait_for_timeout(100)
  else:time.sleep(0.1)
 assert found,[page.url for page in pages]
 page=found[0]
 page.goto("http://tauri.localhost/",wait_until="domcontentloaded")
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.on("dialog",lambda d:d.accept())
 setup=page.get_by_role("dialog",name="首次配置",exact=True)
 if not setup.is_visible():page.evaluate("window.dispatchEvent(new Event('studio:open-setup'))")
 expect(setup).to_be_visible(timeout=30000)
 expect(setup.get_by_role("button",name="完成配置并进入工作台",exact=True)).to_be_enabled(timeout=90000)
 setup.get_by_role("button",name="完成配置并进入工作台",exact=True).click()
 home=page.locator(".project-shell:visible").filter(has=page.locator(".project-content"))
 expect(home.get_by_role("heading",name="工作台",exact=True)).to_be_visible(timeout=30000)
 context=page.evaluate("()=>window.__TAURI_INTERNALS__.invoke('get_runtime_context')")
 assert len(context["device_fingerprint"])>=16
 assert context["device_fingerprint"]==page.evaluate("()=>window.__TAURI_INTERNALS__.invoke('get_runtime_context')")["device_fingerprint"]
 sidecar=context['sidecar_url'];gateway=context['gateway_url']
 assert sidecar!='http://127.0.0.1:4320' and gateway!='http://127.0.0.1:4310'
 assert sidecar!=gateway
 bundled_setup=page.request.get(sidecar+'/v1/setup/status').json()
 assert bundled_setup['coreReady'] and all(tool['ready'] for tool in bundled_setup['runtime']['tools']),bundled_setup
 assert str(Path(manifest['exe']).parent/'sidecar'/'runtime'/'asr').replace('\\','/') in next(tool['detail'] for tool in bundled_setup['runtime']['tools'] if tool['id']=='asr-model').replace('\\','/')
 own_health=page.request.get(sidecar+'/health').json()
 health=page.request.get(gateway+'/health').json()
 assert own_health['instanceId']==context['instance_id']==health['instanceId']
 assert own_health['pid']==health['pid']
 fixed=[]
 page.on('request',lambda request:fixed.append(request.url) if request.url.startswith(('http://127.0.0.1:4320/','http://127.0.0.1:4310/')) else None)

 assert health["status"]=="ok"
 home.get_by_role("button",name="新建项目",exact=True).first.click()
 home.locator('input[type="file"]').set_input_files(str(Path("packages/desktop-app/src/media/pocket.png").resolve()))
 expect(home.locator(".home-images img")).to_have_count(1,timeout=30000)
 title="Windows原生验收-"+uuid.uuid4().hex[:6]
 home.get_by_label("商品名称",exact=True).fill(title)
 home.get_by_role("button",name="创建并编辑",exact=True).click()
 studio=page.locator(".ai-film-workspace:visible")
 expect(studio.get_by_role("heading",name=re.compile("^"+re.escape(title)+"(?:_9x16)?$"))).to_be_visible(timeout=30000)
 page.reload(wait_until="domcontentloaded")
 expect(studio.get_by_role("heading",name=re.compile("^"+re.escape(title)+"(?:_9x16)?$"))).to_be_visible(timeout=30000)
 page.screenshot(path=str(reportdir/"native-project.png"))
 created_project=page.url.split('/project/',1)[1].split('/',1)[0].split('?',1)[0]
 studio.get_by_role("button",name="工作台",exact=True).click()
 expect(home.get_by_role("heading",name="工作台",exact=True)).to_be_visible()
 page.screenshot(path=str(reportdir/"native-home.png"),full_page=True)
 page.evaluate("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.goto('http://tauri.localhost/project/'+created_project+'?lane=commerce&panel='+quote('素材与音轨'),wait_until='domcontentloaded')
 native_stock=page.locator('.director-workspace:visible').get_by_label('来源',exact=True)
 expect(native_stock).to_have_value('all',timeout=30000)
 assert native_stock.locator('option').count()==8
 page.screenshot(path=str(reportdir/'native-stock.png'))
 page.goto('http://tauri.localhost/project/'+created_project+'?lane=commerce&panel='+quote('生产工具'),wait_until='domcontentloaded')
 native_motion=page.locator('.director-workspace:visible').get_by_role('region',name='动效元素',exact=True)
 expect(native_motion).to_be_visible(timeout=30000)
 native_motion.get_by_label('动效文字',exact=True).fill('原生动效验收')
 native_motion.get_by_label('动效时长（秒）',exact=True).fill('0.5')
 native_motion.get_by_role('button',name='生成动效元素',exact=True).click()
 expect(native_motion.get_by_text('动效元素已生成，可预览或用于当前镜头',exact=True)).to_be_visible(timeout=90000)
 native_download=native_motion.get_by_role('link',name='下载动效视频',exact=True).get_attribute('href')
 assert native_download.startswith(sidecar+'/api/files/') and native_download.endswith('?download=1')
 native_media=page.request.get(native_download)
 assert native_media.ok and native_media.headers.get('content-disposition','').startswith('attachment;') and len(native_media.body())>1000
 native_download_dir=reportdir/'webview-downloads';native_download_dir.mkdir()
 native_cdp=page.context.new_cdp_session(page);native_cdp.send('Page.setDownloadBehavior',{'behavior':'allow','downloadPath':str(native_download_dir.resolve())})
 native_motion.get_by_role('link',name='下载动效视频',exact=True).click(no_wait_after=True)
 native_saved=None
 for attempt in range(150):
  completed=[file for file in native_download_dir.iterdir() if file.is_file() and not file.name.endswith('.crdownload')]
  if completed:
   native_saved=completed[0];break
  time.sleep(.2)
 assert native_saved is not None,'Native WebView must save the actual clicked MP4'
 assert hashlib.sha256(native_saved.read_bytes()).hexdigest()==hashlib.sha256(native_media.body()).hexdigest()
 native_cdp.send('Page.setDownloadBehavior',{'behavior':'default'})
 page.screenshot(path=str(reportdir/'native-motion.png'))
 page.goto('http://tauri.localhost/settings',wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='全部数据备份与恢复',exact=True)).to_be_visible(timeout=30000)
 assert len(page.request.get(sidecar+'/api/ad-template/catalog').json()['templates'])==391
 expect(page.get_by_role('region',name='设备登录会话',exact=True)).to_contain_text('无需设备激活',timeout=30000)
 expect(page.get_by_label('快速脚本模型',exact=True)).to_be_visible(timeout=30000)
 presets=page.get_by_label('服务预设',exact=True)
 assert presets.locator('option').count()==12
 assert presets.locator('option[value=\"Pollinations\"]').count()==1
 session=page.get_by_role('region',name='设备登录会话',exact=True)
 session.get_by_role('button',name='启用本机设备鉴权',exact=True).click()
 expect(session).to_contain_text('acc_demo_001',timeout=30000)
 assert page.request.get(gateway+'/v1/settings/models').status==401
 signed=page.request.get(sidecar+'/v1/auth/session?deviceFingerprint='+context['device_fingerprint'],headers={'X-Studio-Local-Auth':context['local_auth_capability']}).json()['session']
 assert signed['deviceFingerprint']==context['device_fingerprint']
 assert page.request.get(gateway+'/v1/settings/models',headers={'Authorization':'Bearer '+signed['token']}).ok
 policy=page.get_by_role('region',name='正式生成与积分上限',exact=True)
 expect(policy.get_by_role('checkbox',name='允许NeoWoW正式扣费生成',exact=True)).not_to_be_checked(timeout=30000)
 session.get_by_role('button',name='退出本机会话',exact=True).click()
 session.get_by_role('button',name='恢复本机设备登录',exact=True).click()
 expect(session).to_contain_text('acc_demo_001',timeout=30000)
 assert not Path(manifest['cliMarker']).exists()
 assert not errors,errors
 assert not fixed,fixed
 payload=Path(manifest['exe']).parent/'sidecar'
 cli_env={**os.environ,'STUDIO_STATE_ROOT':str(reportdir/'state'),'STUDIO_BUNDLED_RUNTIME':str(payload/'runtime'),'STUDIO_MEDIA_MODULES':str(payload/'python'),'PATH':os.environ['SystemRoot']+';'+os.environ['SystemRoot']+'/System32;'+os.environ['SystemRoot']+'/System32/WindowsPowerShell/v1.0','NODE_TLS_REJECT_UNAUTHORIZED':'1','NODE_USE_SYSTEM_CA':'1'}
 for key in ['STUDIO_SIDECAR_URL','STUDIO_LOCAL_AUTH_CAPABILITY']:cli_env.pop(key,None)
 listed=subprocess.run([str(payload/'node.exe'),'--preserve-symlinks-main',str(payload/'cli.mjs'),'list','--json'],env=cli_env,capture_output=True,text=True,encoding='utf8',timeout=90000,creationflags=subprocess.CREATE_NO_WINDOW)
 assert listed.returncode==0,listed.stderr
 assert any(item.get('name')==title or title in str(item) for item in json.loads(listed.stdout)),listed.stdout
 assert context['local_auth_capability'] not in listed.stdout
 packaged_mcp=probe_package_mcp(payload,cli_env,title)
 voice=reportdir/'cleanup-voice.wav'
 with wave.open(str(voice),'wb') as wav:
  wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(16000);wav.writeframes(bytes(16000*2*300))

 request={"requestId":str(uuid.uuid4()),"items":[{"timeline":{"projectId":"native-cleanup-"+uuid.uuid4().hex,"title":"原生退出清理验收","scenario":"commerce","aspectRatio":"9:16","fps":60,"totalDurationSec":300,"bgmMood":"none","bgmVolume":0,"voiceStemPath":str(voice.resolve()),"shots":[{"shotId":"long","role":"scene","headline":"","narration":"退出清理验收。","startSec":0,"durationSec":300,"visualAssetPath":str(Path("packages/desktop-app/src/media/pocket.png").resolve()),"motionPreset":"hero_float","preserveOriginalPixels":True}]}}]}
 response=page.request.post(sidecar+"/v1/batch",data=request,headers={"X-Studio-Local-Auth":context["local_auth_capability"]})
 assert response.ok,response.text()
 job=next(item for item in response.json() if item["batchId"]==request["requestId"])
 assert len(context.pop("local_auth_capability"))==64
 result={"passed":True,"nativeBridge":True,"bundledRuntimeAllReady":True,"packagedCliAutoConnection":True,"systemPathStripped":True,"gatewayAutomatic":True,"upload":True,"projectCreation":True,"deepReload":True,"jobId":job["id"],"batchId":request["requestId"],"cleanupPending":True,"runtimeContext":context,"sidecarHealth":own_health,"gatewayHealth":health,"fixedPortRequests":fixed,"modelPresetCount":11,"firstSetup":True,"sharedSession":True,"localAuthentication":True,"paidDispatchRemainedOff":True,"cliInvoked":False}
 result['nativeMotionElement']=True
 result['packagedMcp']=packaged_mcp
 result['nativeActualFileDownload']=str(native_saved)
 result['fullRecipeCount']=391
 result['dataBackupToolIncluded']=all((payload/name).is_file() for name in ['studio-data-backup.py','studio-data-backup.cmd','DATA-BACKUP.md'])
 assert result['dataBackupToolIncluded']
 result['nativeAggregateStock']=True
 (reportdir/"native-ui.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),"utf8")
 (out/"native-ui-report-path.txt").write_text(str(reportdir/"native-ui.json"),"utf8")
 print("PASS native WebView bridge, embedded gateway, upload, create, deep reload; long job queued for exit cleanup",flush=True)

