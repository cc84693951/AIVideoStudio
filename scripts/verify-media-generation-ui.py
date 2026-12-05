import os,json,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
fixture=os.environ["STUDIO_FIXTURE_BASE"];sidecar=os.environ["STUDIO_SIDECAR_FIXTURE_BASE"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1550,"height":1100})
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=sidecar+route.request.url.split(":4320",1)[1]))
 errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 project=page.request.post(sidecar+"/api/project",data={"productName":"模型界面-"+uuid.uuid4().hex[:6]}).json()
 route=sidecar+"/api/project/"+project["id"]
 assert page.request.post(route+"/import-script",data={"script":"展示商品细节。查看详情。","title":"模型界面"}).ok
 url="http://127.0.0.1:1447/project/"+project["id"]+"/assets?lane=commerce"
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.goto(url,wait_until="commit")
 studio=page.locator(".studio:visible");expect(studio.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 studio.get_by_label("画面标题",exact=True).fill("生成前保留的编辑")
 panel=studio.locator(".media-generation")
 panel.get_by_text("管理媒体平台密钥",exact=True).click()
 panel.get_by_label("媒体平台配置名称",exact=True).fill("UI图片夹具")
 panel.get_by_label("媒体平台类型",exact=True).select_option("openai")
 panel.get_by_label("媒体平台服务地址",exact=True).fill(fixture+"/v1")
 panel.get_by_label("媒体平台API Key",exact=True).fill("ui-fixture-key")
 panel.get_by_role("button",name="加密保存平台配置",exact=True).click()
 panel.get_by_text("平台配置已用Windows当前账户加密保存",exact=True).wait_for(timeout=30000)
 expect(panel.get_by_label("媒体平台API Key",exact=True)).to_have_value("")
 panel.get_by_role("button",name="读取实时模型目录",exact=True).click()
 panel.get_by_label("媒体目录模型",exact=True).select_option("gpt-image-2.6-flare")
 panel.get_by_label("媒体平台Input参数",exact=True).fill('{"size":"1024x1536"}')
 panel.get_by_role("button",name="核对生成参数",exact=True).click()
 panel.get_by_role("button",name="确认生成图片",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/stats").json()["image"]==0
 assert any(edit.get("headline")=="生成前保留的编辑" for edit in page.request.get(route).json()["snapshot"]["edits"].values())
 panel.get_by_role("button",name="确认生成图片",exact=True).click()
 panel.get_by_role("button",name="保存为当前镜头候选",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/stats").json()["image"]==1
 panel.get_by_role("button",name="保存为当前镜头候选",exact=True).click()
 panel.get_by_text("已保存为镜头候选；保存项目可保留此次选择",exact=True).wait_for(timeout=30000)
 expect(studio.get_by_role("img",name="镜头候选",exact=True)).to_be_visible()
 studio.get_by_role("button",name="保存项目",exact=True).click()
 studio.get_by_text("项目已保存在本机，下次打开会恢复",exact=True).wait_for()
 snapshot=page.request.get(route).json()["snapshot"]
 assert any(edit.get("visualAssetPath","").endswith(".png") for edit in snapshot["edits"].values())
 page.reload(wait_until="commit")
 panel=page.locator(".studio:visible .media-generation")
 panel.get_by_role("button",name="保存为当前镜头候选",exact=True).wait_for(timeout=30000)
 panel.get_by_text("管理媒体平台密钥",exact=True).click()
 panel.get_by_label("编辑媒体平台配置",exact=True).select_option("")
 panel.get_by_label("媒体平台配置名称",exact=True).fill("UI视频夹具")
 panel.get_by_label("媒体平台类型",exact=True).select_option("replicate")
 panel.get_by_label("媒体平台服务地址",exact=True).fill(fixture+"/rep")
 panel.get_by_label("媒体平台API Key",exact=True).fill("ui-fixture-video-key")
 panel.get_by_role("button",name="加密保存平台配置",exact=True).click()
 panel.get_by_text("平台配置已用Windows当前账户加密保存",exact=True).wait_for(timeout=30000)
 panel.get_by_label("媒体生成模型ID",exact=True).fill("owner/video")
 panel.get_by_label("媒体生成类型",exact=True).select_option("video")
 panel.get_by_label("媒体平台Input参数",exact=True).fill('{"duration":5}')
 panel.get_by_role("button",name="核对生成参数",exact=True).click()
 panel.get_by_role("button",name="确认生成视频",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/stats").json()["video"]==0
 panel.get_by_role("button",name="确认生成视频",exact=True).click()
 panel.get_by_role("button",name="查询原任务",exact=True).wait_for(timeout=30000)
 page.reload(wait_until="commit")
 panel=page.locator(".studio:visible .media-generation")
 panel.get_by_role("button",name="查询原任务",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/stats").json()["video"]==1
 panel.get_by_role("button",name="查询原任务",exact=True).click()
 panel.get_by_text("任务状态：已完成",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/stats").json()=={"image":1,"video":1,"polls":1}
 assert len(page.request.get(route+"/assets").json())==1
 assert not errors,errors
 page.screenshot(path=str(out/"AI任务恢复与候选界面.png"),full_page=True)
 (out/"AI任务恢复与候选界面验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"providers":"local protocol fixtures","checks":["actual Windows encrypted settings UI","key input cleared","catalog model selection","preflight performs no generation","unsaved headline saved before submit","one image submission","actual PNG candidate import and save","reload persisted task and configuration","one video submission","reload then poll same task","no browser errors"]},ensure_ascii=False,indent=2),"utf8")
 print("PASS UI encrypted settings, explicit generation, candidate save and original task recovery")
 browser.close()

