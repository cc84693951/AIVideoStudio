import json,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1400,"height":1000})
 project=page.request.post("http://127.0.0.1:4320/api/project?lane=topic",data={"lane":"topic","productName":"主题横屏-"+uuid.uuid4().hex[:5]}).json()
 page.goto("http://127.0.0.1:1447/project/"+project["id"]+"/script?lane=topic",wait_until="commit")
 studio=page.locator(".studio:visible")
 expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 ratio=studio.locator(".monitor select")
 ratio.select_option("16:9")
 with page.expect_response(lambda r:r.request.method=="POST" and "/v1/storage/project" in r.url):
  studio.get_by_role("button",name="保存项目",exact=True).click()
 saved=page.request.get("http://127.0.0.1:4320/api/project/"+project["id"]).json()["snapshot"]
 assert saved["aspect"]=="16:9" and saved["topic"]["aspectRatio"]=="16:9"
 page.reload(wait_until="commit")
 expect(studio.locator(".monitor select")).to_have_value("16:9",timeout=30000)
 frame=studio.locator(".frame").bounding_box()
 assert abs(frame["width"]/frame["height"]-16/9)<.02
 (out/"主题横屏保存恢复验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"ratio":"16:9","snapshotAndTopicAgree":True,"reload":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS topic 16:9 selection, canonical save and reload")
 browser.close()

