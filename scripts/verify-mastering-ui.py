import os
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];project=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+project+"/export?lane=commerce",wait_until="commit")
 panel=page.locator(".studio:visible .mastering-panel").first
 panel.locator("summary").first.click(timeout=30000)
 panel.get_by_role("button",name="只分析母版",exact=True).click()
 panel.get_by_text("分析完成，未生成处理副本",exact=True).wait_for(timeout=30000)
 panel.get_by_label("母版名称",exact=True).fill("界面母版")
 panel.get_by_role("button",name="应用并另存母版",exact=True).click()
 panel.get_by_role("link",name="下载新母版",exact=True).wait_for(timeout=30000)
 expect(panel.locator("video")).to_be_visible()
 assert not errors,errors
 print("PASS mastering GUI read-only analysis and explicit saved copy")
 browser.close()
