import json,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收")
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True)
 contexts=[browser.new_context() for _ in range(2)]
 pages=[c.new_page() for c in contexts]
 a,b=pages
 a.on("dialog",lambda d:d.accept())
 b.on("dialog",lambda d:d.accept())
 name="多窗口保护-"+uuid.uuid4().hex[:7]
 project=a.request.post("http://127.0.0.1:4320/api/project",data={"productName":name}).json()
 url="http://127.0.0.1:1447/project/"+project["id"]+"/production?lane=commerce"
 for page in pages:
  page.goto(url,wait_until="commit")
  expect(page.locator(".studio:visible").get_by_role("heading",name=name,exact=True)).to_be_visible(timeout=30000)
 roots=[page.locator(".studio:visible") for page in pages]
 roots[1].get_by_label("画面标题",exact=True).fill("窗口二保存的标题")
 roots[1].get_by_role("button",name="保存项目",exact=True).click()
 roots[1].get_by_text("项目已保存在本机，下次打开会恢复",exact=True).wait_for()
 # Refreshing lightweight list headers must not update the edit's version anchor.
 roots[0].get_by_role("button",name="项目",exact=True).click()
 roots[0].get_by_role("button",name="剪辑",exact=True).click()
 roots[0].get_by_label("画面标题",exact=True).fill("窗口一过期的标题")
 roots[0].get_by_role("button",name="保存项目",exact=True).click()
 roots[0].get_by_text("保存失败：",exact=False).wait_for()
 current=a.request.get("http://127.0.0.1:4320/api/project/"+project["id"]).json()["snapshot"]
 assert any(v.get("headline")=="窗口二保存的标题" for v in current["edits"].values())
 assert not any(v.get("headline")=="窗口一过期的标题" for v in current["edits"].values())
 # A different project's workspace pointer does not block this valid edit.
 b.request.post("http://127.0.0.1:4320/api/project",data={"productName":"另一个项目"})
 roots[1].get_by_label("画面标题",exact=True).fill("窗口二继续保存")
 roots[1].get_by_role("button",name="保存项目",exact=True).click()
 expect.poll if False else None
 current=b.request.get("http://127.0.0.1:4320/api/project/"+project["id"]).json()["snapshot"]
 # Wait for the actual POST completion rather than matching an old success banner.
 for _ in range(60):
  current=b.request.get("http://127.0.0.1:4320/api/project/"+project["id"]).json()["snapshot"]
  if any(v.get("headline")=="窗口二继续保存" for v in current["edits"].values()):break
  b.wait_for_timeout(100)
 assert any(v.get("headline")=="窗口二继续保存" for v in current["edits"].values())
 (out/"多窗口编辑冲突验收.json").write_text(json.dumps({"passed":True,"staleSaveRejected":True,"headerRefreshCannotOverwrite":True,"otherProjectWorkspaceChangeAllowed":True},ensure_ascii=False,indent=2),"utf8")
 print("PASS two-window edit conflict, header refresh protection and independent workspace pointer")
 browser.close()

