from pathlib import Path
import json,uuid
from playwright.sync_api import sync_playwright,expect
root=Path("实片验收/功能对齐验收")
live=json.loads((root/"真实本机转写接口验收.json").read_text("utf8"))
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 page=browser.new_page(viewport={"width":1600,"height":1050})
 errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
 name="文字剪辑界面-"+uuid.uuid4().hex[:6]
 response=page.request.post("http://127.0.0.1:4320/api/project",data={"productName":name})
 assert response.ok,response.text()
 project=response.json()
 page.goto("http://127.0.0.1:1447/project/"+project["id"]+"/transcript?lane=commerce",wait_until="commit")
 editor=page.locator(".studio:visible .imported-media")
 expect(editor.get_by_role("heading",name="按文字剪辑视频",exact=True)).to_be_visible(timeout=30000)
 editor.get_by_label("导入原始视频",exact=True).set_input_files(str(Path(live["directory"])/"speech.mp4"))
 editor.get_by_text("视频已保存在项目中",exact=True).wait_for()
 editor.get_by_role("button",name="开始本机转写",exact=True).click()
 expect(editor.locator(".transcript-word")).not_to_have_count(0,timeout=120000)
 editor.locator(".transcript-word").first.locator('input[type="checkbox"]').check()
 editor.locator(".transcript-word").nth(1).locator('input:not([type="checkbox"])').fill("您好")
 editor.get_by_role("button",name="预演剪辑计划",exact=True).click()
 editor.get_by_text("预演完成，尚未输出视频",exact=True).wait_for()
 editor.get_by_role("button",name="输出剪辑版本",exact=True).click()
 expect(editor.locator(".media-revisions").get_by_text("已完成",exact=True)).to_be_visible(timeout=120000)
 expect(editor.locator(".media-revisions video")).to_have_js_property("readyState",4,timeout=30000)
 page.screenshot(path=str(root/"文字剪辑界面验收.png"),full_page=True)
 with page.expect_download() as download:
  editor.get_by_role("button",name="导出 OTIO",exact=True).click()
 downloaded=download.value
 assert downloaded.suggested_filename.endswith(".otio")
 downloaded.save_as(str(root/"界面导出的文字剪辑.otio"))
 page.reload(wait_until="commit")
 expect(editor.locator(".media-revisions").get_by_text("已完成",exact=True)).to_be_visible(timeout=30000)
 assert editor.locator(".transcript-word input[type='checkbox']").first.is_checked()
 page.screenshot(path=str(root/"文字剪辑恢复验收.png"),full_page=True)
 assert not errors,errors
 (root/"文字剪辑界面验收.json").write_text(json.dumps({"passed":True,"projectId":project["id"],"realLocalAsr":True,"wordRemovalAndCorrection":True,"preview":True,"actualRenderAndPlayback":True,"downloadOtio":True,"reloadPlanAndRevision":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS UI import, actual local ASR, word edits, output, playback, OTIO download and reload")
 browser.close()

