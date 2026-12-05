import os
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/topic",wait_until="commit")
 dashboard=page.locator(".project-shell:visible");panel=dashboard.locator(".topic-trends")
 panel.locator("summary").click(timeout=30000);panel.get_by_role("button",name="读取实时热榜",exact=True).click()
 panel.get_by_text("国内样例选题",exact=True).wait_for(timeout=30000)
 panel.get_by_role("button",name="使用此选题",exact=True).first.click()
 expect(dashboard.get_by_label("视频主题",exact=True)).to_have_value("国内样例选题")
 panel.get_by_label("选题榜单",exact=True).select_option("google");panel.get_by_label("选题国家地区",exact=True).fill("JP")
 panel.get_by_role("button",name="读取实时热榜",exact=True).click();panel.get_by_text("Fixture & JP",exact=True).wait_for(timeout=30000)
 panel.get_by_role("button",name="使用此选题",exact=True).click()
 expect(dashboard.get_by_label("视频主题",exact=True)).to_have_value("Fixture & JP")
 expect(dashboard.get_by_label("事实资料与创作要求",exact=True)).to_have_value("Source headline 中")
 assert page.request.get(fixture+"/api/project?lane=topic").json()==[]
 dashboard.get_by_role("button",name="模型生成",exact=False).click()
 dashboard.get_by_role("button",name="进入模型制作 →",exact=True).click(timeout=30000)
 page.wait_for_url("**/production?lane=topic",timeout=30000)
 rows=page.request.get(fixture+"/api/project?lane=topic").json();assert len(rows)==1 and rows[0]["snapshot"]["topic"]["topicTitle"]=="Fixture & JP"
 assert page.request.get(fixture+"/api/ai/tasks?all=1&lane=topic").json()["tasks"]==[]
 assert not errors,errors
 print("PASS domestic and international trend selection creates editable isolated topic without generation")
 browser.close()
