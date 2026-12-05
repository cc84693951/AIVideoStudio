import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"];images=os.environ["STUDIO_IMAGE_FIXTURE"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.on("console",lambda message:errors.append(message.text) if "Encountered two children" in message.text else None)
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.route("http://127.0.0.1:4310/**",lambda route:route.continue_(url=images+route.request.url.split(":4310",1)[1]))
 assert page.request.get(fixture+"/api/project").json()==[]
 page.goto("http://127.0.0.1:1447/settings",wait_until="commit")
 settings=page.locator(".library-workspace")
 settings.get_by_role("heading",name="设置",exact=True).wait_for(timeout=30000)
 editor=settings.locator(".media-connections")
 editor.get_by_label("媒体连接名称",exact=True).fill("人物生图夹具")
 editor.get_by_label("媒体连接地址",exact=True).fill(images+"/v1")
 editor.get_by_label("媒体连接API Key",exact=True).fill("ui-character-key")
 editor.get_by_role("button",name="保存媒体平台连接",exact=True).click()
 editor.get_by_text("媒体平台连接已加密保存",exact=True).wait_for(timeout=30000)
 expect(editor.get_by_label("媒体连接API Key",exact=True)).to_have_value("")
 assert page.request.get(fixture+"/api/project").json()==[]
 page.goto("http://127.0.0.1:1447/presenters?lane=commerce",wait_until="commit")
 manager=page.locator(".library-workspace .presenter-manager");expect(manager).to_have_count(1)
 manager.get_by_label("人物名称",exact=True).fill("角色UI")
 manager.get_by_label("人物简介",exact=True).fill("独立人物库验收")
 manager.get_by_label("外貌与服装描述",exact=True).fill("A fictional adult presenter with short hair and a blue shirt.")
 manager.get_by_label("人物口播语速",exact=True).fill("1.2")
 manager.get_by_label("设为默认出镜人物",exact=True).check()
 manager.get_by_label("上传人物参考图",exact=True).set_input_files(str(Path("packages/desktop-app/src/media/pocket.png").resolve()))
 expect(manager.get_by_role("img",name="人物参考图 1",exact=True)).to_be_visible(timeout=30000)
 manager.get_by_role("button",name="保存为自定义人物",exact=True).click()
 manager.get_by_text("已保存并选用人物",exact=True).wait_for(timeout=30000)
 actor=page.request.get(fixture+"/api/characters").json()["characters"][0];assert actor["isDefault"] and len(actor["referenceImages"])==1
 assert actor["voiceProfile"]["speed"]==1.2
 assert page.request.get(fixture+"/api/project").json()==[]
 project=page.request.post(fixture+"/api/project",data={"productName":"默认人物绑定","videoMode":"live_presenter"}).json()
 assert project["snapshot"]["direction"]["presenter"]["id"]==actor["id"]
 assert project["snapshot"]["style"]["voiceRate"]==1.2
 maker=manager.locator(".character-sheet-maker")
 maker.get_by_role("button",name="读取人物生图目录",exact=True).click()
 maker.get_by_label("人物生图目录",exact=True).select_option("gpt-image-2.6-flare")
 maker.get_by_role("button",name="新生成一次人物设定图",exact=True).click()
 maker.get_by_role("button",name="加入当前人物参考",exact=True).wait_for(timeout=30000)
 expect(maker.get_by_role("img",name="新人物四视图设定图",exact=True)).to_be_visible()
 maker.get_by_role("button",name="加入当前人物参考",exact=True).click()
 expect(manager.get_by_role("img",name="人物参考图 2",exact=True)).to_be_visible()
 manager.get_by_role("button",name="保存人物修改",exact=True).click()
 manager.get_by_text("已保存并选用人物",exact=True).wait_for()
 page.reload(wait_until="commit");manager=page.locator(".library-workspace .presenter-manager")
 manager.get_by_label("人物条目 角色UI",exact=True).get_by_role("button",name="编辑人物",exact=True).click()
 expect(manager.get_by_label("人物口播语速",exact=True)).to_have_value("1.2")
 expect(manager.get_by_role("img",name="人物参考图 2",exact=True)).to_be_visible()
 manager.get_by_label("人物名称",exact=True).fill("角色UI改名")
 manager.get_by_role("button",name="保存人物修改",exact=True).click()
 manager.get_by_label("人物条目 角色UI改名",exact=True).wait_for(timeout=30000)
 async_connection=page.request.post(fixture+"/api/ai/settings",data={"name":"异步设定图夹具","provider":"replicate","baseUrl":images+"/rep","apiKey":"ui-async-key"}).json()
 maker=manager.locator(".character-sheet-maker")
 maker.get_by_role("button",name="刷新人物设定图任务",exact=True).click()
 maker.get_by_label("人物生图连接",exact=True).select_option(async_connection["id"])
 maker.get_by_label("人物生图模型ID",exact=True).fill("owner/sheet")
 maker.get_by_role("button",name="新生成一次人物设定图",exact=True).click()
 maker.get_by_role("button",name="恢复此设定图原任务",exact=True).wait_for(timeout=30000)
 expect(maker.get_by_role("button",name="新生成一次人物设定图",exact=True)).to_be_disabled()
 page.reload(wait_until="commit")
 manager=page.locator(".library-workspace .presenter-manager");maker=manager.locator(".character-sheet-maker")
 maker.get_by_role("button",name="恢复此设定图原任务",exact=True).click(timeout=30000)
 maker.get_by_role("button",name="加入当前人物参考",exact=True).wait_for(timeout=30000)
 expect(maker.get_by_role("img",name="新人物四视图设定图",exact=True)).to_be_visible()
 assert json.loads(Path(os.environ["STUDIO_FIXTURE_STATS"]).read_text("utf8"))["generations"]==2
 page.screenshot(path=str(out/"独立人物库与设定图界面.png"),full_page=True)
 page.on("dialog",lambda dialog:dialog.accept())
 manager.get_by_label("人物条目 角色UI改名",exact=True).get_by_role("button",name="删除人物",exact=True).click()
 manager.get_by_text("已从人物库删除，已有工程保留人物资料",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/api/characters").json()["characters"]==[]
 snapshot=page.request.get(fixture+"/api/project/"+project["id"]).json()["snapshot"]
 assert snapshot["direction"]["presenter"]["name"]=="角色UI"
 page.locator(".library-workspace").get_by_label("人物库所属管线",exact=True).select_option("topic")
 expect(page.locator(".library-workspace .presenter-manager")).to_have_count(1)
 assert page.request.get(fixture+"/api/characters?lane=topic").json()["characters"]==[]
 assert json.loads(Path(os.environ["STUDIO_FIXTURE_STATS"]).read_text("utf8"))=={"generations":2,"starts":1}
 assert not errors,errors
 (out/"独立人物库与设定图界面验收.json").write_text(json.dumps({"passed":True,"actorId":actor["id"],"model":"local protocol fixture; no real image generation","checks":["global settings and characters work without a project","Windows encrypted connection UI","real PNG reference upload","default character and speech speed bound to new project","one 2x2 image submission","preview and explicit reference adoption","save and reload two reference images","rename same actor","delete library preserves project snapshot","physical lane isolation","no duplicate React key","pending sheet blocks repeat submission","reload recovers async original task with one POST"]},ensure_ascii=False,indent=2),"utf8")
 print("PASS independent presenter library, encrypted setup, sheet adoption, defaults and immutable project snapshot")
 browser.close()

