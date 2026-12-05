import json,uuid,os
from urllib.parse import quote
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
base=os.environ['STUDIO_FIXTURE_BASE'];model=os.environ['STUDIO_MODEL_FIXTURE']
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1500,"height":1000})
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.route('http://127.0.0.1:4310/**',lambda route:route.continue_(url=model+route.request.url.split(':4310',1)[1]))
 errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
 project=page.request.post(base+"/api/project",data={"productName":"音频界面-"+uuid.uuid4().hex[:6]}).json()
 url=base+"/api/project/"+project["id"]
 assert page.request.post(url+"/import-script",data={"script":"展示商品细节。查看详情。","title":"音频界面"}).ok
 page.goto("http://127.0.0.1:1447/project/"+project["id"]+"/assets?lane=commerce",wait_until="commit")
 studio=page.locator(".studio:visible")
 expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 studio.get_by_label("画面标题",exact=True).fill("上传前的编辑")
 music=studio.locator(".bgm-upload")
 music.get_by_label("上传背景音乐文件",exact=True).set_input_files(os.environ['STUDIO_AUDIO_FIXTURE'])
 music.get_by_text("已采用背景音乐：fixture-voice.wav",exact=True).wait_for(timeout=30000)
 stored=page.request.get(url).json()["snapshot"]
 assert stored["stems"]["bgmFilePath"].endswith(".wav")
 assert any(edit.get("headline")=="上传前的编辑" for edit in stored["edits"].values())
 page.goto('http://127.0.0.1:1447/project/'+project['id']+'?lane=commerce&panel='+quote('脚本工具'),wait_until='commit')
 dubbed=studio.locator(".dub-script")
 dubbed.get_by_label("翻译目标语言",exact=True).select_option("en")
 dubbed.get_by_role("button",name="保存并建立翻译版本",exact=True).click()
 dubbed.get_by_text("已建立翻译版本",exact=False).wait_for(timeout=30000)
 stored=page.request.get(url).json()["snapshot"]
 assert stored["style"]["voice"]=="en-US-JennyNeural"
 assert stored["timelineOverride"]["shots"][0]["narration"]=="Show product details."
 assert stored["timelineOverride"]["shots"][0]["headline"]=="上传前的编辑"
 # The refreshed version anchor must allow saving the new language version.
 with page.expect_response(lambda r:r.request.method=="POST" and "/v1/storage/project" in r.url):
  studio.get_by_role("button",name="保存项目",exact=True).click()
 for attempt in range(100):
  saved=page.request.get(url).json()
  if saved['snapshot']['timelineOverride']['shots'][0]['narration']=='Show product details.':break
  page.wait_for_timeout(100)
 assert saved['snapshot']['timelineOverride']['shots'][0]['narration']=='Show product details.'
 page.reload(wait_until="commit")
 expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled()
 expect(studio.get_by_label("本镜口播音色",exact=True)).to_have_value("en-US-JennyNeural")
 page.goto('http://127.0.0.1:1447/project/'+project['id']+'?lane=commerce&panel='+quote('导出记录'),wait_until='commit')
 expect(studio.get_by_label("口播音色",exact=True)).to_have_value("en-US-JennyNeural")
 assert not errors,errors
 page.screenshot(path=str(out/"音乐上传与翻译版本界面.png"),full_page=True)
 (out/"音乐上传与翻译版本界面验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"llm":"controlled translation fixture","bgmUpload":True,"priorUnsavedEditsPreserved":True,"translatedVersionLoaded":True,"versionAnchorRefreshed":True,"saveAndReload":True,"EnglishVoiceSelected":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS UI background music, preserved edits, translated version and English voice reload")
 browser.close()

