import os,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"];legacy=os.environ["STUDIO_LEGACY_PROJECT"];out=Path("实片验收/功能对齐验收")
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1440,"height":1000});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)));page.add_init_script("if(!localStorage.getItem('studio-interface-preferences'))localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+identity+"/video?lane=commerce",wait_until="commit");shell=page.locator(".director-video-workspace")
 expect(shell.get_by_role("heading",name="视频时间线",exact=True)).to_be_visible(timeout=30000);expect(shell.locator(".storyboard-shot")).to_have_count(2)
 shell.get_by_label("编辑分镜 2",exact=True).click();page.wait_for_url("**/assets?lane=commerce");studio=page.locator(".director-workspace").filter(visible=True).locator(".studio");expect(studio.locator(".clips button").nth(1)).to_have_attribute("aria-pressed","true");studio.locator(".director-steps button").nth(2).click();page.wait_for_url("**/video?lane=commerce")
 shell=page.locator(".director-video-workspace");shell.get_by_label("视频画幅",exact=True).select_option("1:1");shell.get_by_label("字幕样式",exact=True).select_option("clean_editorial");shell.get_by_label("口播音色",exact=True).select_option("zh-CN-YunxiNeural");shell.get_by_label("配乐情绪",exact=True).select_option("none");shell.get_by_label("输出画质",exact=True).select_option("fast")
 page.screenshot(path=str(out/"导演模式视频时间线与合成设置.png"),full_page=True)
 shell.get_by_role("button",name="配音并合成视频",exact=True).click();page.wait_for_url("**/export?lane=commerce",timeout=30000);page.reload(wait_until="commit");export=page.locator(".basic-workflow")
 expect(export.get_by_role("link",name="下载视频",exact=True)).to_be_visible(timeout=180000);expect(export.get_by_role("link",name="下载剪映草稿",exact=True)).to_be_visible();video=export.locator(".basic-result>video");video.evaluate("video=>video.play()");page.wait_for_function("document.querySelector('.basic-result>video').currentTime>.1")
 export.get_by_role("button",name="完整交付工具",exact=False).click();page.wait_for_url(re.compile(r".*[?]lane=commerce&panel=.*"));expect(page.locator(".director-workspace").filter(visible=True).locator(".studio .left .pane-header")).to_contain_text("导出记录")
 page.goto("http://127.0.0.1:1447/project/"+legacy+"/export?lane=commerce",wait_until="commit");export=page.locator(".basic-workflow");expect(export.get_by_role("link",name="下载视频",exact=True)).to_be_visible(timeout=30000)
 export.get_by_role("button",name="小白模式",exact=True).click();page.reload(wait_until="commit");export=page.locator(".basic-workflow");expect(export.get_by_role("link",name="下载视频",exact=True)).to_be_visible(timeout=30000)
 assert not errors,errors;browser.close();print("PASS director video UI settings, selected-shot navigation, actual render/export and legacy v1 delivery fallback")
