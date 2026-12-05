import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1440,"height":1000});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/examples/showcase",wait_until="commit")
 library=page.get_by_label("制作示例库",exact=True);expect(library.locator(".example-card")).to_have_count(4,timeout=30000)
 library.get_by_label("示例制作类型",exact=True).select_option("topic");expect(library.locator(".example-card")).to_have_count(2)
 library.get_by_label("示例画面风格",exact=True).select_option("scenario");expect(library.locator(".example-card")).to_have_count(1)
 library.get_by_label("搜索示例",exact=True).fill("不存在");expect(library.locator(".example-card")).to_have_count(0)
 library.get_by_label("搜索示例",exact=True).fill("");library.get_by_label("示例画面风格",exact=True).select_option("all");library.get_by_label("示例制作类型",exact=True).select_option("all")
 card=library.get_by_label("示例 便携拍摄设备 · 外观细节",exact=True);card.get_by_role("button",name="预览示例",exact=True).click()
 dialog=page.get_by_role("dialog",name="示例预览",exact=True);expect(dialog).to_be_visible();video=dialog.locator("video");video.evaluate("video=>video.play()")
 page.wait_for_function("document.querySelector('.example-preview video').currentTime > .1");assert video.evaluate("video=>video.duration")==3
 dialog.get_by_role("button",name="关闭示例预览",exact=True).click();expect(dialog).to_have_count(0)
 page.screenshot(path=str(out/"制作示例库界面.png"),full_page=True)
 card.get_by_role("button",name="使用此示例",exact=True).click();page.wait_for_url("**/script?lane=commerce",timeout=30000)
 project_id=page.url.split("/project/",1)[1].split("/",1)[0];project=page.request.get(fixture+"/api/project/"+project_id).json();original=project["snapshot"]["timelineOverride"]["shots"][0]["narration"]
 # Import a changed copy using the real editor persistence route.
 response=page.request.post(fixture+"/api/project/"+project_id+"/import-script",data={"script":"复制后的独立口播。\n继续核对商品资料。","title":"独立修改"});assert response.ok,response.text()
 assert page.request.get(fixture+"/api/project/"+project_id).json()["snapshot"]["timelineOverride"]["shots"][0]["narration"]=="复制后的独立口播。"
 page.goto("http://127.0.0.1:1447/examples/showcase",wait_until="commit");library=page.get_by_label("制作示例库",exact=True)
 card=library.get_by_label("示例 便携拍摄设备 · 外观细节",exact=True);card.get_by_role("button",name="预览示例",exact=True).click();expect(page.get_by_role("dialog",name="示例预览")).to_contain_text(original)
 page.get_by_role("dialog",name="示例预览").get_by_role("button",name="使用此示例",exact=True).click();page.wait_for_url("**/script?lane=commerce",timeout=30000)
 new_id=page.url.split("/project/",1)[1].split("/",1)[0];assert new_id!=project_id;assert page.request.get(fixture+"/api/project/"+new_id).json()["snapshot"]["timelineOverride"]["shots"][0]["narration"]==original
 assert not errors,errors
 browser.close();print("PASS showcase filters, actual video playback, use example and independent edit")
