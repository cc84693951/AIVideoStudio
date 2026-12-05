import json,uuid,os
from urllib.parse import quote
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
base=os.environ['STUDIO_FIXTURE_BASE']
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1500,"height":1000})
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
 project=page.request.post(base+"/api/project",data={"productName":"配方界面-"+uuid.uuid4().hex[:6]}).json()
 page.goto("http://127.0.0.1:1447/project/"+project["id"]+"?lane=commerce&panel="+quote('项目资料'),wait_until="commit")
 studio=page.locator(".studio:visible")
 expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 library=studio.locator(".ad-recipe-library")
 expect(library.locator(".builtin-recipes .recipe-card")).to_have_count(24,timeout=30000)
 expect(library.locator(".recommended-recipes .recipe-card")).to_have_count(6)
 catalog=page.request.get(base+"/api/ad-template/catalog").json()["templates"]
 recipe=catalog[1];recipe["name"]={"zh":"界面共享配方","en":"UI shared recipe"}
 file=out/"界面共享配方.json"
 file.write_text(json.dumps({"kind":"clipforge-ad-template","version":1,"template":recipe},ensure_ascii=False),"utf8")
 library.get_by_label("导入共享配方",exact=True).set_input_files(str(file))
 library.get_by_text("已导入 1 个制作配方",exact=True).wait_for()
 card=library.locator(".recipe-card").filter(has_text="界面共享配方")
 card.get_by_role("button",name="套用制作配方",exact=True).click()
 with page.expect_response(lambda r:r.request.method=="POST" and "/v1/storage/project" in r.url):
  studio.get_by_role("button",name="保存项目",exact=True).click()
 saved=page.request.get(base+"/api/project/"+project["id"]).json()["snapshot"]
 assert saved["style"]["look"]=="warm"
 assert saved["direction"]["videoMode"]=="scenario"
 assert any(e.get("camera",{}).get("presets")==["push"] for e in saved["edits"].values())
 with page.expect_download() as download:
  card.get_by_role("button",name="分享配方",exact=True).click()
 exported=download.value
 exported.save_as(str(out/"界面导出制作配方.json"))
 shared=json.loads((out/"界面导出制作配方.json").read_text("utf8"))
 assert shared["kind"]=="clipforge-ad-template" and shared["template"]["name"]["zh"]=="界面共享配方"
 page.on("dialog",lambda d:d.accept("改名后的制作配方") if d.type=="prompt" else d.accept())
 card.get_by_role("button",name="重命名配方",exact=True).click()
 expect(library.locator(".recipe-card").filter(has_text="改名后的制作配方")).to_have_count(1)
 library.locator(".recipe-card").filter(has_text="改名后的制作配方").get_by_role("button",name="删除配方",exact=True).click()
 expect(library.locator(".my-recipes .recipe-card")).to_have_count(0)
 expect(library.locator(".builtin-recipes .recipe-card")).to_have_count(24)
 page.goto("http://127.0.0.1:1447/",wait_until="commit")
 expect(page.locator(".project-shell:visible")).to_be_visible()
 page.screenshot(path=str(out/"样式恢复首页验收.png"),full_page=True)
 assert page.locator(".project-sidebar:visible").bounding_box()["width"]>150
 page.goto("http://127.0.0.1:1447/project/"+project["id"]+"/transcript?lane=commerce",wait_until="commit")
 media=page.locator(".studio:visible .imported-media")
 expect(media.get_by_role("heading",name="按文字剪辑视频",exact=True)).to_be_visible()
 assert media.bounding_box()["width"]>1000
 page.screenshot(path=str(out/"样式恢复转写页验收.png"),full_page=True)
 assert not errors,errors
 (out/"制作配方界面验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"import":True,"applyScriptCameraAndStyle":True,"share":True,"rename":True,"delete":True,"homeAndTranscriptLayoutAfterCssRecovery":True},ensure_ascii=False,indent=2),"utf8")
 if (out/"样式恢复记录.json").exists():
  recovery=json.loads((out/"样式恢复记录.json").read_text("utf8"));recovery["pendingVisualRegression"]=False;recovery["visualRegressionReport"]="制作配方界面验收.json"
  (out/"样式恢复记录.json").write_text(json.dumps(recovery,ensure_ascii=False,indent=2),"utf8")
 print("PASS UI shared recipes, application, sharing, rename/delete and restored layouts")
 browser.close()

