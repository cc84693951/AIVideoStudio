from pathlib import Path
import json,uuid
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1440,"height":1000})
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.on("dialog",lambda d:d.accept())
 page.goto("http://127.0.0.1:1447",wait_until="domcontentloaded")
 home=page.locator(".project-shell:visible")
 expect(home.get_by_role("heading",name="工作台",exact=True)).to_be_visible()
 page.screenshot(path=str(out/"新版首页对照.png"),full_page=True)
 home.get_by_role("button",name="新建项目",exact=True).first.click()
 expect(home.get_by_role("heading",name="新建带货项目",exact=True)).to_be_visible()
 home.locator('input[type="file"]').set_input_files(["packages/desktop-app/src/media/pocket.png","packages/desktop-app/src/media/studio.jpg"])
 expect(home.locator(".home-images img")).to_have_count(2,timeout=30000)
 name="首页多图验收-"+uuid.uuid4().hex[:6]
 home.get_by_label("商品名称",exact=True).fill(name)
 home.get_by_label("商品卖点",exact=True).fill("商品原图与真实细节。")
 home.get_by_role("button",name="开箱测评",exact=True).click()
 home.get_by_role("button",name="创建并编辑",exact=True).click()
 studio=page.locator(".studio:visible")
 expect(studio.get_by_role("heading",name=name,exact=True)).to_be_visible(timeout=30000)
 assert "/project/" in page.url and "lane=commerce" in page.url
 projectid=page.url.split("/project/")[1].split("/")[0]
 project=page.request.get("http://127.0.0.1:4320/api/project/"+projectid).json()
 assert len(project["snapshot"]["sku"]["images"])==2
 assert project["snapshot"]["direction"]["style"]=="开箱测评"
 assert project["snapshot"]["targetDurationSec"]==30
 studio.get_by_label("画面标题",exact=True).fill("尚未保存的标题")
 studio.get_by_role("button",name="项目首页",exact=True).click()
 home.locator(".home-project-card").filter(has_text=name).click()
 expect(studio.get_by_label("画面标题",exact=True)).to_have_value("尚未保存的标题")
 studio.get_by_role("button",name="保存项目",exact=True).click()
 studio.get_by_text("项目已保存在本机",exact=False).wait_for()
 page.reload(wait_until="commit")
 expect(studio.get_by_label("画面标题",exact=True)).to_have_value("尚未保存的标题")
 studio.get_by_role("button",name="项目首页",exact=True).click()
 home.get_by_role("button",name="新建主题视频",exact=True).count()
 page.goto("http://127.0.0.1:1447/project/topic",wait_until="commit")
 home.get_by_label("视频主题",exact=True).fill("主题入口验收")
 home.get_by_label("事实资料与创作要求",exact=True).fill("只讲述给定材料。")
 home.get_by_role("button",name="知识科普",exact=True).click()
 home.get_by_role("button",name="创建并编辑",exact=True).click()
 expect(studio.get_by_role("heading",name="主题入口验收",exact=True)).to_be_visible()
 assert "lane=topic" in page.url
 page.screenshot(path=str(out/"新版主题入口.png"))
 assert not errors,errors
 (out/"首页多图与路由验收.json").write_text(json.dumps({"passed":True,"home":True,"createCommerce":True,"twoImageGallery":True,"styleAndDuration":True,"routeDeepLink":True,"unsavedPreserved":True,"reload":True,"topicRoute":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS home, multiple image upload, project creation, deep link, unsaved edits and topic routing")
 browser.close()

