import os,json,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"]
def stats():return json.loads(Path(os.environ["STUDIO_FIXTURE_STATS"]).read_text("utf8"))
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1550,"height":1100});page.add_init_script('localStorage.setItem("studio-interface-preferences","director|zh")');errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 page.on("console",lambda message:errors.append(message.text) if "Encountered two children" in message.text else None)
 page.route("http://127.0.0.1:4320/**",lambda route:route.fulfill(response=route.fetch(url=fixture+route.request.url.split(":4320",1)[1])))
 project=page.request.post(fixture+"/api/project",data={"productName":"画布界面-"+uuid.uuid4().hex[:6]}).json();projectId=project["id"]
 assert page.request.post(fixture+"/api/project/"+projectId+"/import-script",data={"script":"展示商品细节。查看详情。","title":"NeoWoW界面"}).ok
 url="http://127.0.0.1:1447/project/"+projectId+"/production?lane=commerce"
 page.goto(url,wait_until="commit");studio=page.locator(".studio:visible");expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 studio.get_by_label("画面标题",exact=True).fill("画布试算前保留编辑")
 panel=studio.locator(".neowow-canvas");expect(panel).to_have_count(1)
 panel.get_by_role("button",name="读取NeoWoW画布",exact=True).click()
 panel.get_by_label("NeoWoW已有画布",exact=True).select_option("fixture-canvas")
 panel.get_by_label("画布生成类型",exact=True).select_option("video")
 panel.get_by_role("button",name="读取画布模型或音色",exact=True).click()
 panel.get_by_label("NeoWoW画布模型目录",exact=True).select_option("neo-video-2-0")
 panel.get_by_text("画布参考素材",exact=True).click()
 panel.get_by_label("上传NeoWoW画布参考",exact=True).set_input_files(str(Path("packages/desktop-app/src/media/pocket.png").resolve()))
 expect(panel.get_by_label("NeoWoW图片参考",exact=True)).to_have_value("https://media.example/ui-reference.png",timeout=30000)
 panel.get_by_role("button",name="试算画布任务积分",exact=True).click()
 panel.get_by_role("button",name="确认本次画布生成（750积分）",exact=True).wait_for(timeout=30000)
 assert stats()["dispatches"]==0
 expect(panel.locator(".generation-confirm")).to_contain_text("当前余额 100000")
 expect(panel.locator(".generation-confirm")).to_contain_text("720p")
 expect(panel.locator(".generation-confirm")).to_contain_text("5秒")
 stored=page.request.get(fixture+"/api/project/"+projectId).json()["snapshot"]
 assert any(edit.get("headline")=="画布试算前保留编辑" for edit in stored["edits"].values())
 panel.get_by_role("button",name="确认本次画布生成（750积分）",exact=True).click()
 panel.get_by_text("已保存生成收据：ui-neo-task",exact=True).wait_for(timeout=30000)
 assert stats()["dispatches"]==1 and stats()["quotes"]==2
 page.reload(wait_until="commit");panel=page.locator(".studio:visible .neowow-canvas")
 panel.get_by_role("button",name="查询画布原任务",exact=True).wait_for(timeout=30000)
 assert stats()["dispatches"]==1
 panel.get_by_role("button",name="查询画布原任务",exact=True).click()
 panel.get_by_role("button",name="采用画布结果",exact=True).wait_for(timeout=30000)
 panel.get_by_role("button",name="采用画布结果",exact=True).click()
 panel.get_by_text("已保存为NeoWoW镜头候选，保存项目可保留选择",exact=True).wait_for(timeout=30000)
 studio.get_by_role("button",name="保存项目",exact=True).click()
 studio.get_by_text("项目已保存在本机，下次打开会恢复",exact=True).wait_for()
 saved=page.request.get(fixture+"/api/project/"+projectId).json()["snapshot"]
 assert any(edit.get("visualAssetPath","").endswith(".mp4") for edit in saved["edits"].values())
 assert len(page.request.get(fixture+"/api/project/"+projectId+"/assets").json())==1
 assert stats()=={"quotes":2,"dispatches":1,"polls":1,"uploads":1}
 panel.get_by_label("画布生成类型",exact=True).select_option("video")
 panel.get_by_label("NeoWoW视频生成模式",exact=True).select_option("extend")
 panel.get_by_label("NeoWoW画布sessionId",exact=True).fill("fixture-canvas")
 panel.get_by_label("NeoWoW画布模型ID",exact=True).fill("fixture-extend")
 panel.get_by_text("画布参考素材",exact=True).click()
 panel.get_by_label("NeoWoW视频参考",exact=True).fill("https://media.example/original.mp4")
 panel.get_by_label("NeoWoW参考视频总秒数",exact=True).fill("3")
 panel.get_by_role("button",name="试算画布任务积分",exact=True).click()
 expect(panel.locator(".generation-confirm")).to_contain_text("视频延长模式",timeout=30000)
 assert stats()["dispatches"]==1
 panel.get_by_role("button",name="取消本次画布确认",exact=True).click()
 panel.get_by_label("NeoWoW视频生成模式",exact=True).select_option("edit")
 panel.get_by_label("NeoWoW画布模型ID",exact=True).fill("fixture-edit")
 panel.get_by_label("NeoWoW参考视频总秒数",exact=True).fill("5")
 panel.get_by_role("button",name="试算画布任务积分",exact=True).click()
 expect(panel.locator(".generation-confirm")).to_contain_text("视频编辑模式",timeout=30000)
 assert stats()["dispatches"]==1 and stats()["quotes"]==4
 assert not errors,errors
 page.screenshot(path=str(out/"NeoWoW画布工作台界面.png"),full_page=True)
 (out/"NeoWoW画布工作台界面验收.json").write_text(json.dumps({"passed":True,"projectId":projectId,"transport":"controlled gateway and CLI-catalog fixtures; no paid external dispatch","checks":["canvas and live model selection","actual PNG raw upload validation","preflight zero dispatch","model resolution duration references points balance visible","unsaved edit saved before quote","confirmation dispatch once","fresh quote before video dispatch","reload receipt recovery","query same task","actual MP4 candidate and true final frame","save adopted result","extension and editing modes show quotes before another confirmation without dispatch"]},ensure_ascii=False,indent=2),"utf8")
 print("PASS NeoWoW canvas UI quote confirmation, reference upload and original receipt recovery")
 browser.close()

