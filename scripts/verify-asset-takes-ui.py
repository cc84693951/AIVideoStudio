import json,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1500,"height":1000})
 errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
 response=page.request.post("http://127.0.0.1:4320/api/project",data={"productName":"候选界面-"+uuid.uuid4().hex[:6]})
 project=response.json();url="http://127.0.0.1:1447/project/"+project["id"]+"/assets?lane=commerce"
 page.goto(url,wait_until="commit");studio=page.locator(".studio:visible")
 expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 studio.get_by_label("画面标题",exact=True).fill("未保存的标题必须保留")
 panel=studio.locator("section").filter(has=page.get_by_role("heading",name="镜头素材候选",exact=True))
 panel.get_by_label("候选素材路径",exact=True).fill(str(Path("packages/desktop-app/src/media/pocket.png").resolve()))
 panel.get_by_role("button",name="保存为镜头候选",exact=True).click()
 expect(panel.get_by_alt_text("镜头候选")).to_have_count(1,timeout=30000)
 studio.get_by_role("button",name="保存项目",exact=True).click()
 studio.get_by_text("项目已保存在本机，下次打开会恢复",exact=True).wait_for()
 saved=page.request.get("http://127.0.0.1:4320/api/project/"+project["id"]).json()["snapshot"]
 assert any(e.get("headline")=="未保存的标题必须保留" for e in saved["edits"].values())
 first=next(e["visualAssetPath"] for e in saved["edits"].values() if e.get("visualAssetPath"))
 panel.get_by_label("候选素材路径",exact=True).fill(str(Path("packages/desktop-app/src/media/studio.jpg").resolve()))
 panel.get_by_role("button",name="保存为镜头候选",exact=True).click()
 expect(panel.get_by_alt_text("镜头候选")).to_have_count(2,timeout=30000)
 expect(panel.get_by_role("button",name="使用此候选",exact=True)).to_have_count(1)
 panel.get_by_role("button",name="使用此候选",exact=True).click()
 with page.expect_response(lambda r:r.request.method=="POST" and "/v1/storage/project" in r.url):
  studio.get_by_role("button",name="保存项目",exact=True).click()
 saved=page.request.get("http://127.0.0.1:4320/api/project/"+project["id"]).json()["snapshot"]
 assert any(e.get("visualAssetPath")==first for e in saved["edits"].values())
 studio.get_by_role("button",name="生产工具",exact=True).click()
 studio.get_by_role("button",name="生成小红书图文卡片",exact=True).click()
 expect(studio.locator(".carousel-results img")).to_have_count(4,timeout=30000)
 for card in studio.locator(".carousel-results img").all():expect(card).to_have_js_property("naturalWidth",1080)
 page.screenshot(path=str(out/"图文卡片与候选界面.png"),full_page=True)
 assert not errors,errors
 (out/"图文卡片与候选界面验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"candidateCreation":True,"unsavedEditsPreserved":True,"candidateSwitchSaved":True,"carouselPngCards":4},ensure_ascii=False,indent=2),"utf8")
 print("PASS UI asset takes, preserved unsaved edits, explicit reselect and carousel PNG cards")
 browser.close()

