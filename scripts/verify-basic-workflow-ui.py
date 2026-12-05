import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1440,"height":1000});errors=[];generation=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.on("request",lambda request:generation.append(request.url) if request.method=="POST" and ("/ai/generate" in request.url or "/neowow/confirm" in request.url) else None)
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 url="http://127.0.0.1:1447/project/"+identity+"/script?lane=commerce";page.goto(url,wait_until="commit")
 basic=page.locator(".basic-workflow");narration=basic.get_by_label("分镜口播 1",exact=True);expect(narration).to_have_value("看清商品。",timeout=30000)
 narration.fill("核对商品。");basic.get_by_role("button",name="保存脚本",exact=True).click();basic.get_by_text("脚本已保存",exact=True).wait_for()
 page.reload(wait_until="commit");basic=page.locator(".basic-workflow");expect(basic.get_by_label("分镜口播 1",exact=True)).to_have_value("核对商品。",timeout=30000)
 basic.get_by_label("分镜口播 1",exact=True).fill("查看细节。")
 basic.get_by_role("button",name="导演模式",exact=True).click();director=page.locator(".director-workspace").filter(visible=True);expect(director).to_be_visible(timeout=30000)
 director.get_by_role("button",name="小白模式",exact=True).click();basic=page.locator(".basic-workflow");expect(basic.get_by_label("分镜口播 1",exact=True)).to_have_value("查看细节。")
 basic.get_by_label("界面语言 / Interface language",exact=True).select_option("en");expect(basic.get_by_role("heading",name="Video script",exact=True)).to_be_visible();expect(basic.get_by_role("button",name="Director mode",exact=True)).to_be_visible()
 basic.get_by_role("button",name="Save script",exact=True).click();basic.get_by_text("Script saved",exact=True).wait_for();page.reload(wait_until="commit");basic=page.locator(".basic-workflow");expect(basic.get_by_role("heading",name="Video script",exact=True)).to_be_visible(timeout=30000)
 basic.get_by_label("界面语言 / Interface language",exact=True).select_option("zh");page.screenshot(path=str(out/"基础模式脚本界面.png"),full_page=True)
 basic.get_by_role("button",name="AI 生成",exact=False).click();page.wait_for_url("**/production?lane=commerce");expect(page.locator(".ai-film-workspace:visible .storyboard-film-panel")).to_be_visible(timeout=30000);assert not generation,generation
 page.goto(url,wait_until="commit");basic=page.locator(".basic-workflow");basic.get_by_role("button",name="免费快剪",exact=False).click();page.wait_for_url("**/assets?lane=commerce")
 upload=basic.get_by_label("上传分镜素材 1",exact=True);upload.set_input_files(str(Path("packages/desktop-app/src/media/pocket.png").resolve()));basic.get_by_text("素材已替换，请保存项目",exact=True).wait_for(timeout=30000)
 basic.get_by_label("自动匹配免费素材",exact=True).uncheck();basic.get_by_label("渲染质量",exact=True).select_option("fast")
 basic.get_by_role("button",name="开始配音并制作视频",exact=True).click();page.wait_for_url("**/video?lane=commerce",timeout=30000);page.reload(wait_until="commit");basic=page.locator(".basic-workflow")
 download=basic.get_by_role("link",name="下载视频",exact=True);expect(download).to_be_visible(timeout=180000)
 expect(basic.get_by_role("link",name="下载剪映草稿",exact=True)).to_be_visible();expect(basic.get_by_role("link",name="下载字幕",exact=True)).to_be_visible()
 video=basic.locator(".basic-result>video");video.evaluate("video=>video.play()");page.wait_for_function("document.querySelector('.basic-result>video').currentTime>.1");assert video.evaluate("video=>video.duration")>1
 basic.get_by_role("button",name="下一步：导出",exact=False).click();page.wait_for_url("**/export?lane=commerce");expect(basic.locator("summary").filter(has_text="多平台导出")).to_be_visible();page.screenshot(path=str(out/"基础模式成片导出界面.png"),full_page=True)
 assert not generation,generation;assert not errors,errors;browser.close();print("PASS default basic, editable saved script, director toggle, language, asset upload, actual durable render and downloads")
