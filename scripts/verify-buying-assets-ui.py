import os
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];project=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+project+"/export?lane=commerce",wait_until="commit")
 panel=page.locator(".studio:visible .buying-tools").first;panel.locator("summary").click(timeout=30000)
 panel.get_by_label("二维码目标平台",exact=True).select_option("tiktok");panel.get_by_label("购买二维码边长",exact=True).fill("384")
 panel.get_by_role("button",name="生成购买二维码",exact=True).click();panel.get_by_role("link",name="下载购买二维码",exact=True).wait_for(timeout=30000)
 expect(panel.get_by_role("img",name="购买二维码",exact=True)).to_be_visible()
 panel.get_by_label("二维码目标平台",exact=True).select_option("douyin");expect(panel.get_by_role("button",name="另存带二维码片尾的成片",exact=True)).to_be_disabled()
 panel.get_by_label("确认抖音二维码片尾",exact=True).check();expect(panel.get_by_role("button",name="另存带二维码片尾的成片",exact=True)).to_be_enabled()
 panel.get_by_label("二维码目标平台",exact=True).select_option("tiktok");panel.get_by_label("购买片尾秒数",exact=True).fill("2")
 panel.get_by_role("button",name="另存带二维码片尾的成片",exact=True).click();panel.get_by_role("link",name="下载二维码片尾成片",exact=True).wait_for(timeout=60000)
 assert page.request.get(panel.get_by_role("link",name="下载二维码片尾成片",exact=True).get_attribute("href").replace("http://127.0.0.1:4320",fixture)).ok
 assert not errors,errors
 print("PASS buying UI QR size, explicit platform confirmation, final-seconds copy and downloads")
 browser.close()
