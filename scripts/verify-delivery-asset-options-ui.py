import os
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];project=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+project+"/export?lane=commerce",wait_until="commit")
 page.get_by_role("button",name="完整交付工具").click(timeout=90000)
 panel=page.locator(".studio:visible .delivery-assets").first
 try:expect(panel.get_by_label("交付封面文字",exact=True)).to_be_visible(timeout=90000)
 except Exception:
  from pathlib import Path
  Path('实片验收/功能对齐验收/delivery-ui-diagnostic.txt').write_text(page.url+'\n'+page.locator('body').inner_text()+'\n'+str(errors),encoding='utf8');page.screenshot(path='实片验收/功能对齐验收/delivery-ui-diagnostic.png',full_page=True);raise
 panel.get_by_label("交付封面文字",exact=True).fill("界面封面",timeout=90000);panel.get_by_label("交付封面标题位置",exact=True).select_option("lower");panel.get_by_label("交付封面取帧",exact=True).fill("3.5")
 panel.get_by_role("button",name="生成封面",exact=True).click()
 try:panel.get_by_text("交付素材已生成",exact=True).wait_for(timeout=90000)
 except Exception:
  from pathlib import Path
  Path('实片验收/功能对齐验收/delivery-ui-diagnostic.txt').write_text(page.url+'\n'+page.locator('body').inner_text()+'\n'+str(errors),encoding='utf8');page.screenshot(path='实片验收/功能对齐验收/delivery-ui-diagnostic.png',full_page=True);raise
 expect(panel.get_by_role("img",name="生成的交付素材",exact=True)).to_be_visible()
 panel.get_by_label("联系表抽帧张数",exact=True).fill("4");panel.get_by_label("联系表单帧宽度",exact=True).fill("120");panel.get_by_label("生成审片小样",exact=True).check()
 panel.get_by_role("button",name="生成联系表",exact=True).click();panel.get_by_role("link",name="下载时间码审片小样",exact=True).wait_for(timeout=90000)
 panel.get_by_label("GIF开始秒数",exact=True).fill("1.1");panel.get_by_label("GIF片段秒数",exact=True).fill("1.3");panel.get_by_label("GIF宽度",exact=True).fill("240")
 panel.get_by_role("button",name="生成 GIF 预览",exact=True).click();panel.get_by_text("交付素材已生成",exact=True).wait_for(timeout=90000)
 assert panel.get_by_role("img",name="生成的交付素材",exact=True).get_attribute("src").startswith("data:image/gif")
 assert page.request.get(panel.get_by_role("link",name="下载交付素材",exact=True).get_attribute("href").replace("http://127.0.0.1:4320",fixture)).ok
 assert not errors,errors
 print("PASS delivery asset UI positions, sample sizes, timecode proxy, GIF and downloads")
 browser.close()
