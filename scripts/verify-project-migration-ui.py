import json,uuid
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect

root=Path("实片验收/功能对齐验收")
legacy=json.loads((root/"商品工程备份.studio.json").read_text("utf8"))["project"]
identity="legacy-迁移%/"+str(uuid.uuid4())
legacy["sku"]["skuId"]=identity
legacy["sku"]["productName"]="旧工程迁移验收"
for field in ["style","brand","direction","publish","pipeline","captions"]:
    legacy.pop(field,None)
key="commerce/"+quote(identity,safe="~()*!.'-")
with sync_playwright() as runtime:
    browser=runtime.chromium.launch(channel="msedge",headless=True)
    page=browser.new_page(viewport={"width":1440,"height":900})
    page.on("dialog",lambda dialog:dialog.accept())
    page.goto("http://127.0.0.1:1447/workbench",wait_until="commit")
    page.locator(".studio:visible").get_by_role("heading",name="Osmo Pocket 4",exact=True).wait_for()
    page.evaluate("""async ({project,key})=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open("studio-edit-projects",1);
        request.onupgradeneeded=()=>request.result.createObjectStore("projects");
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const tx=db.transaction("projects","readwrite");
        tx.objectStore("projects").put(project,key);
        tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
      });db.close();
    }""",{"project":legacy,"key":"commerce/"+identity})
    studio=page.locator(".studio:visible")
    studio.get_by_role("button",name="项目",exact=True).click()
    studio.get_by_label("打开项目",exact=True).select_option(label="旧工程迁移验收")
    studio.get_by_role("heading",name="旧工程迁移验收",exact=True).wait_for()
    response=page.request.get("http://127.0.0.1:4320/v1/storage/record",params={"lane":"commerce","key":key})
    assert response.status==200,response.text()
    saved=response.json()
    assert saved["value"]["sku"]["skuId"]==identity
    studio.get_by_role("button",name="保存项目",exact=True).click()
    studio.get_by_text("项目已保存在本机",exact=False).wait_for()
    second=browser.new_page()
    second.goto("http://127.0.0.1:1447",wait_until="commit")
    second.locator(".studio:visible").get_by_role("heading",name="旧工程迁移验收",exact=True).wait_for()
    (root/"旧工程迁移验收.json").write_text(json.dumps({
      "passed":True,"legacyIndexedDb":True,"sharedSqlite":True,"secondWindow":True,"encodedIdentifier":True
    },ensure_ascii=False,indent=2),"utf8")
    print("PASS legacy IndexedDB project migration, encoded identifiers, saved metadata and second-window restore")
    browser.close()

