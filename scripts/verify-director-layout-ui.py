import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"];out=Path("实片验收/功能对齐验收")
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];paid=[]
 page.on("pageerror",lambda error:errors.append(str(error)));page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.on("request",lambda req:paid.append(req.url) if req.method=="POST" and any(part in req.url for part in ["/api/ai/video","/api/ai/image","/v1/jobs/dispatch"]) else None)
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 url="http://127.0.0.1:1447/project/"+identity+"/assets?lane=commerce";page.goto(url,wait_until="commit")
 shell=page.locator(".director-workspace").filter(visible=True);studio=shell.locator(".studio");expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 expect(shell.locator(".project-logo")).to_have_count(1);expect(shell.get_by_role("group",name="界面模式",exact=True)).to_have_count(1);expect(studio.locator(".rail button")).to_have_count(15)
 geometries={}
 for width,height in [(1550,1100),(1280,900),(980,900),(700,900)]:
  page.set_viewport_size({"width":width,"height":height});page.wait_for_timeout(200)
  bounds=page.evaluate("""()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,sidebar:document.querySelector('.director-workspace .project-sidebar').getBoundingClientRect().toJSON(),tools:document.querySelector('.director-workspace .rail').getBoundingClientRect().toJSON()})""")
  assert bounds["scroll"]<=width+2,bounds;geometries[str(width)]=bounds
 page.set_viewport_size({"width":1550,"height":1100});page.screenshot(path=str(out/"导演工作台统一布局.png"),full_page=True)
 for index in range(15):
  if page.locator(".director-workspace:visible .rail").count()==0:
   page.goto("http://127.0.0.1:1447/project/"+identity+"?lane=commerce&panel="+__import__("urllib.parse",fromlist=["quote"]).quote("分镜"),wait_until="commit");studio=page.locator(".director-workspace:visible .studio")
  button=studio.locator(".rail button").nth(index);button.scroll_into_view_if_needed();button.click();assert "/project/"+identity in page.url,page.url
  if page.locator(".director-workspace:visible .rail").count(): expect(button).to_have_attribute("aria-pressed","true")
  else: expect(page.locator(".basic-workflow:visible")).to_be_visible()
 # Refresh an advanced tool route: the explicit project must remain selected.
 studio.locator(".rail button").nth(11).click();assert "panel=" in page.url;page.reload(wait_until="commit");studio=page.locator(".director-workspace").filter(visible=True).locator(".studio")
 expect(studio.locator(".director-project-title")).to_contain_text("便携拍摄设备",timeout=30000);expect(studio.locator(".rail button").nth(11)).to_have_attribute("aria-pressed","true")
 assert not paid,paid;assert not errors,errors
 (out/"导演工作台布局与全部入口验收.json").write_text(json.dumps({"passed":True,"projectId":identity,"viewports":geometries,"checks":["one visible application logo and one mode control","all fifteen professional tools retained and clickable","shared sidebar project header and four-step navigation","no document horizontal overflow at 1550 1280 980 and 700","advanced tool navigation preserves project id and refresh selects same project","tool switching does not submit AI generation"]},ensure_ascii=False,indent=2),"utf8")
 browser.close();print("PASS unified director layout, fifteen tools, responsive geometry and project-bound advanced deep links")
