import os,json,uuid,base64
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"];source=os.environ["STUDIO_REFERENCE_VIDEO"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.on("console",lambda message:errors.append(message.text) if "Encountered two children" in message.text else None)
 page.route("http://127.0.0.1:4320/**",lambda route:route.fulfill(response=route.fetch(url=fixture+route.request.url.split(":4320",1)[1])))
 image=page.request.post(fixture+"/api/upload",data={"name":"product.png","dataUrl":"data:image/png;base64,"+base64.b64encode(Path("packages/desktop-app/src/media/pocket.png").read_bytes()).decode()}).json()
 imageFile=(image.get("images") or image.get("files") or [image])[0]["file"]
 project=page.request.post(fixture+"/api/project",data={"productName":"参考界面-"+uuid.uuid4().hex[:6],"sourceType":"clone","productImages":[imageFile]}).json();projectId=project["id"];route=fixture+"/api/project/"+projectId
 url="http://127.0.0.1:1447/project/"+projectId+"/reference?lane=commerce"
 page.goto(url,wait_until="commit");studio=page.locator(".studio:visible");expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 analysis=studio.locator(".left.pane > .fields").filter(has=page.get_by_role("heading",name="参考视频复刻",exact=True))
 analysis.get_by_role("textbox").first.fill(source);analysis.get_by_role("button",name="分析参考视频",exact=True).click()
 analysis.get_by_text("3 镜头 · 6.0 秒",exact=True).wait_for(timeout=60000)
 editor=studio.locator(".reference-cuts");expect(editor).to_have_count(1)
 editor.get_by_role("button",name="建立参考镜头时间线",exact=True).click()
 first=editor.get_by_label("参考镜头 1",exact=True);first.get_by_label("锁定参考镜头",exact=True).wait_for(timeout=30000)
 A=page.request.get(route+"/reference-cuts").json()["scriptId"]
 first.get_by_label("锁定参考镜头",exact=True).check()
 expect(first.get_by_label("参考镜头描述",exact=True)).to_be_disabled(timeout=30000)
 first.get_by_label("锁定参考镜头",exact=True).uncheck()
 expect(first.get_by_label("参考镜头描述",exact=True)).to_be_enabled(timeout=30000)
 first.get_by_label("参考镜头描述",exact=True).fill("A 的参考画面")
 first.get_by_role("button",name="保存参考镜头描述",exact=True).click()
 editor.get_by_text("已保存参考镜头修改",exact=True).wait_for(timeout=30000)
 editor.get_by_role("button",name="复制参考镜头版本",exact=True).click()
 editor.get_by_text("已复制独立的参考镜头版本",exact=True).wait_for(timeout=30000)
 B=page.request.get(route+"/reference-cuts").json()["scriptId"];assert A!=B
 first.get_by_label("参考镜头描述",exact=True).fill("B 的独立画面")
 first.get_by_role("button",name="保存参考镜头描述",exact=True).click()
 editor.get_by_text("已保存参考镜头修改",exact=True).wait_for(timeout=30000)
 versions=page.request.get(route+"/scripts").json();assert next(v for v in versions if v["id"]==A)["timeline"]["shots"][0]["description"]=="A 的参考画面"
 assert next(v for v in versions if v["id"]==B)["timeline"]["shots"][0]["description"]=="B 的独立画面"
 shot=page.request.get(route+"/reference-cuts").json()["shots"][0]["shotId"]
 take=page.request.post(route+"/assets",data={"shotId":shot,"sourceUrl":source,"type":"user_upload"}).json()
 assert "localFile" in take,take
 page.reload(wait_until="commit");editor=page.locator(".studio:visible .reference-cuts");editor.get_by_label("参考镜头 1",exact=True).wait_for(timeout=30000)
 editor.get_by_text("让一个视频覆盖连续参考镜头",exact=True).click()
 editor.get_by_label("参考覆盖视频素材",exact=True).select_option(take["id"])
 editor.get_by_role("button",name="覆盖所选参考镜头",exact=True).click()
 editor.get_by_text("已按源时间覆盖连续镜头",exact=True).wait_for(timeout=30000)
 stored=page.request.get(route+"/reference-cuts").json();assert [s["referenceCut"]["segment"]["offset"] for s in stored["shots"]]==[0,2,4]
 page.reload(wait_until="commit");editor=page.locator(".studio:visible .reference-cuts")
 expect(editor.get_by_label("参考镜头 1",exact=True).get_by_label("参考镜头描述",exact=True)).to_have_value("B 的独立画面",timeout=30000)
 expect(editor.get_by_label("参考镜头 3",exact=True)).to_contain_text("视频源起点：4.00 秒")
 reference=page.request.get(route+"/reference-cuts").json()["reference"]
 editor.get_by_label("整段复刻视频地址",exact=True).fill(fixture+reference)
 editor.get_by_role("button",name="保存整段复刻成片",exact=True).click()
 editor.get_by_text("复刻成片已保存到交付记录",exact=True).wait_for(timeout=30000)
 compositions=page.request.get(route+"/compositions").json();assert len(compositions)==1 and compositions[0]["aigcBadge"]==False
 assert not errors,errors
 page.screenshot(path=str(out/"参考镜头编辑界面.png"),full_page=True)
 (out/"参考镜头编辑界面验收.json").write_text(json.dumps({"passed":True,"projectId":projectId,"versions":[A,B],"checks":["actual local reference analysis","UI builds server cut timeline","lock/unlock and disabled edit","save description","duplicate independent version","B edit preserves A","adopted actual video spans 3 shots","0/2/4 offsets","reload preserves description and offsets","no duplicate React key"]},ensure_ascii=False,indent=2),"utf8")
 print("PASS reference cut editor lock, independent version, continuous coverage and reload")
 browser.close()

