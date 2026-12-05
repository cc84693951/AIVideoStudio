import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"];receipt=os.environ["STUDIO_FIXTURE_RECEIPT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+identity+"/production?lane=commerce",wait_until="commit")
 panel=page.locator(".neowow-canvas");expect(panel).to_be_visible(timeout=30000)
 field=panel.get_by_label("原平台任务号 "+receipt,exact=True);expect(field).to_be_visible();field.fill("neo-original-gif")
 field.locator("xpath=..").locator("xpath=..").get_by_role("button",name="绑定并查询原任务",exact=True).click();panel.get_by_text("已找回原任务 neo-original-gif，可继续查询结果",exact=True).wait_for(timeout=30000)
 row=panel.locator(".delivery").filter(has_text="neo-original-gif");row.get_by_role("button",name="查询画布原任务",exact=True).click();expect(row.get_by_role("link",name="下载原始文件",exact=True)).to_be_visible(timeout=30000)
 page.screenshot(path=str(Path("实片验收/功能对齐验收/NeoWoW原任务恢复与格式下载界面.png")),full_page=True)
 assert not errors,errors;browser.close();print("PASS original NeoWoW task recovery and original GIF download UI")
