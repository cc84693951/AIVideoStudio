import os
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)));page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 page.goto("http://127.0.0.1:1447/project/"+identity+"/assets?lane=commerce",wait_until="commit")
 studio=page.locator(".studio").filter(visible=True);panel=studio.locator(".media-generation");expect(panel).to_be_visible(timeout=30000)
 panel.get_by_label("媒体生成模型ID",exact=True).fill("doubao-fixture");panel.get_by_label("媒体生成类型",exact=True).select_option("video");panel.get_by_label("媒体平台Input参数",exact=True).fill('{"duration":5}')
 batches=panel.get_by_label("整片逐镜动态制作",exact=True);batches.get_by_role("button",name="核对整片动态计划",exact=True).click();batches.get_by_text("逐镜计划已保存，尚未提交生成",exact=True).wait_for(timeout=30000)
 expect(batches.get_by_role("button",name="确认生成本批 4 个镜头",exact=True)).to_be_visible();page.screenshot(path=str(Path("实片验收/功能对齐验收/整片逐镜动态计划核对界面.png")),full_page=True)
 batches.get_by_role("button",name="确认生成本批 4 个镜头",exact=True).click();expect(batches.get_by_text("已完成 · 4/4",exact=True)).to_be_visible(timeout=180000)
 studio.get_by_label("口播与字幕",exact=True).fill("还未保存的口播版本。")
 batches.get_by_role("button",name="在编辑器载入动态结果",exact=True).click();batches.get_by_text("已载入动态镜头",exact=True).wait_for(timeout=30000)
 prefix="commerce/library/script-versions-"+identity+"/";rows=page.request.get(fixture+"/v1/storage/list?lane=commerce&prefix="+quote(prefix,safe="")).json()
 backups=[row for row in rows if row.get("value",{}).get("name")=="载入动态镜头前的未保存编辑"];assert backups,rows
 assert any(patch.get("narration")=="还未保存的口播版本。" for patch in backups[-1]["value"]["value"]["edits"].values())
 expect(studio.get_by_label("镜头素材路径",exact=True)).to_have_value(__import__('re').compile(r".*\.mp4$"))
 page.screenshot(path=str(Path("实片验收/功能对齐验收/整片逐镜动态完成界面.png")),full_page=True)
 assert not errors,errors;browser.close();print("PASS batch plan explicit count confirmation, four-shot progress, adopted video and saved unsaved-edit backup")
