from pathlib import Path
import json, uuid
from playwright.sync_api import sync_playwright, expect
out=Path("实片验收/功能对齐验收")
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1440,"height":1000})
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 failures={"count":0}
 posts=[]
 def startup(route):
  if route.request.method=="GET" and failures["count"]<4:
   failures["count"]+=1
   route.abort()
  else:
   if route.request.method=="POST":posts.append(route.request.url)
   route.continue_()
 page.route("**/api/project?lane=*",startup)
 page.goto("http://127.0.0.1:1447/project/topic",wait_until="commit")
 home=page.locator(".project-shell:visible")
 expect(home.get_by_role("button",name="创建并编辑",exact=True)).to_be_disabled()
 expect(home.locator(".home-service")).to_have_count(0,timeout=30000)
 assert failures["count"]==4
 name="启动恢复-"+uuid.uuid4().hex[:7]
 home.get_by_label("视频主题",exact=True).fill(name)
 home.get_by_label("事实资料与创作要求",exact=True).fill("来自提供的资料。")
 home.get_by_role("button",name="创建并编辑",exact=True).click()
 studio=page.locator(".studio:visible")
 expect(studio.get_by_role("heading",name=name,exact=True)).to_be_visible(timeout=30000)
 assert len(posts)==1,posts
 projectid=page.url.split("/project/")[1].split("/")[0]
 page.goto("http://127.0.0.1:1447/project/"+projectid+"/script",wait_until="commit")
 expect(studio.get_by_role("heading",name=name,exact=True)).to_be_visible(timeout=30000)
 page.reload(wait_until="commit")
 expect(studio.get_by_role("heading",name=name,exact=True)).to_be_visible(timeout=30000)
 page.goto("http://127.0.0.1:1447/project/missing-"+uuid.uuid4().hex+"/script?lane=topic",wait_until="commit")
 studio.get_by_text("项目不存在或已移除，请返回项目列表",exact=True).wait_for()
 expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_disabled()
 page.goto("http://127.0.0.1:1447/",wait_until="commit")
 page.evaluate('history.pushState({}, "", "/project/%E0%A4%A/script");window.dispatchEvent(new Event("studio:navigation"))')
 expect(page.get_by_role("heading",name="页面未找到",exact=True)).to_be_visible()
 assert not errors,errors
 (out/"启动重连与主题深链.json").write_text(json.dumps({"passed":True,"failedReadsRecovered":4,"projectCreatePosts":len(posts),"topicDeepLinkWithoutLane":True,"missingProjectReadOnly":True,"invalidEncodedRoute":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS startup retry, single create, topic deep link and missing project guard")
 browser.close()

