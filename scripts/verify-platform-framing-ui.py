import os,json
from urllib.parse import quote
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"];project=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+project+"?lane=commerce&panel="+quote('导出记录'),wait_until="commit")
 expect(page.locator('.director-workspace:visible').get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000)
 panel=page.locator(".director-workspace:visible .platform-export").first
 try:panel.get_by_label("平台导出构图",exact=True).wait_for(timeout=30000)
 except Exception:
  (out/'platform-ui-diagnostic.txt').write_text(page.url+'\n'+page.locator('body').inner_text()+'\n'+str(errors),'utf8');page.screenshot(path=str(out/'platform-ui-diagnostic.png'),full_page=True);raise
 panel.get_by_label("平台导出构图",exact=True).select_option("crop")
 panel.get_by_label("水平裁切位置",exact=True).fill("1")
 panel.get_by_label("导出预览秒数",exact=True).fill("999")
 panel.get_by_role("button",name="预览构图",exact=True).click()
 expect(panel.get_by_role("img",name="平台导出构图预览",exact=True)).to_be_visible(timeout=30000)
 panel.get_by_text("实际采样",exact=False).wait_for(timeout=30000)
 panel.get_by_label("导出到小红书",exact=True).check()
 panel.get_by_role("button",name="导出所选平台",exact=True).click()
 panel.get_by_role("link",name="下载抖音视频",exact=True).wait_for(timeout=60000)
 panel.get_by_role("link",name="下载小红书视频",exact=True).wait_for(timeout=60000)
 assert page.request.get(panel.get_by_role("link",name="下载小红书视频",exact=True).get_attribute("href").replace("http://127.0.0.1:4320",fixture)).ok
 with page.expect_download(timeout=30000) as downloaded:panel.get_by_role('link',name='下载小红书视频',exact=True).click()
 downloaded.value.save_as(str(out/'多平台真实界面下载.mp4'))
 assert (out/'多平台真实界面下载.mp4').stat().st_size>1000
 page.screenshot(path=str(out/"多平台构图与批量导出界面.png"),full_page=True)
 panel.get_by_label("平台导出构图",exact=True).select_option("fit")
 expect(panel.get_by_role("img",name="平台导出构图预览",exact=True)).to_have_count(0)
 expect(panel.get_by_role("link",name="下载抖音视频",exact=True)).to_have_count(0)
 assert not errors,errors
 print("PASS framing controls, actual preview, two exports, download and stale result clearing")
 browser.close()
