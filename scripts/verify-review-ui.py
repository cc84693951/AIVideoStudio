from pathlib import Path
import json,uuid
from playwright.sync_api import sync_playwright,expect
root=Path("实片验收/功能对齐验收")
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1500,"height":1000})
 errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
 project=page.request.post("http://127.0.0.1:4320/api/project",data={"productName":"评审界面-"+uuid.uuid4().hex[:6]}).json()
 url="http://127.0.0.1:4320/api/project/"+project["id"]
 assert page.request.post(url+"/import-script",data={"script":"看看原始商品图。展示真实细节。","title":"评审界面"}).ok
 take=page.request.post(url+"/assets",data={"shotId":1,"sourceUrl":str(Path("packages/desktop-app/src/media/pocket.png").resolve()),"type":"ai_generated","model":"fixture-image"}).json()
 page.goto("http://127.0.0.1:1447/project/"+project["id"]+"/script?lane=commerce",wait_until="commit")
 studio=page.locator(".studio:visible")
 panel=studio.locator(".script-review")
 expect(panel.get_by_role("heading",name="脚本评审",exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role("button",name="保存并评审脚本",exact=True).click()
 panel.get_by_text("评审完成，请选择需要采用的建议",exact=True).wait_for(timeout=30000)
 before=page.request.get(url).json()["snapshot"]
 assert not any(edit.get("narration")=="看看商品原图。" for edit in before["edits"].values())
 panel.get_by_label("采用口播建议 1",exact=True).check()
 panel.get_by_role("button",name="采用选中的建议",exact=True).click()
 with page.expect_response(lambda r:r.request.method=="POST" and "/v1/storage/project" in r.url):
  studio.get_by_role("button",name="保存项目",exact=True).click()
 after=page.request.get(url).json()["snapshot"]
 assert any(edit.get("narration")=="看看商品原图。" for edit in after["edits"].values())
 studio.get_by_role("button",name="素材",exact=True).click()
 reviews=studio.locator(".asset-review")
 reviews.get_by_role("button",name="评估此候选",exact=True).click()
 expect(reviews.locator(".recipe-card strong")).to_contain_text("需要人工复核",timeout=30000)
 reviews.get_by_role("button",name="人工通过",exact=True).click()
 expect(reviews.locator(".recipe-card strong")).to_contain_text("人工通过")
 assert page.request.get(url+"/quality").json()["candidates"][0]["latestReview"]["humanDecision"]=="accepted"
 reviews.get_by_role("button",name="人工拒绝",exact=True).click()
 expect(reviews.locator(".recipe-card strong")).to_contain_text("人工拒绝")
 page.screenshot(path=str(root/"素材质量与脚本评审界面.png"),full_page=True)
 assert not errors,errors
 (root/"素材质量与脚本评审界面验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"model":"controlled fixture only","judgeReadOnlyUntilChosen":True,"explicitRewriteSaved":True,"actualImageReviewRequest":True,"manualAcceptAndReject":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS UI read-only script judge, explicit rewrite adoption and manual asset decisions")
 browser.close()

