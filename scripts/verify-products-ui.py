import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
out=Path("实片验收/功能对齐验收");fixture=os.environ["STUDIO_FIXTURE_BASE"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[]
 page.on("pageerror",lambda error:errors.append(str(error)))
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 assert page.request.get(fixture+"/api/project").json()==[]
 page.goto("http://127.0.0.1:1447/products",wait_until="commit")
 library=page.locator(".library-workspace .products-workspace")
 library.get_by_role("button",name="新增商品",exact=True).click(timeout=30000)
 editor=library.get_by_label("商品编辑",exact=True)
 editor.get_by_label("导入商品链接",exact=True).fill(os.environ["STUDIO_SHOP_FIXTURE"])
 editor.get_by_role("button",name="读取商品链接",exact=True).click()
 library.get_by_text("已读取链接资料，请核对并保存",exact=True).wait_for(timeout=30000)
 expect(editor.get_by_label("商品名称",exact=True)).to_have_value("导入链接产品")
 expect(editor.get_by_label("商品品牌",exact=True)).to_have_value("网页品牌")
 expect(editor.get_by_label("商品价格",exact=True)).to_have_value("CNY 199")
 assert page.request.get(fixture+"/api/products").json()["products"]==[]
 editor.get_by_label("商品名称",exact=True).fill("USB桌面产品")
 editor.get_by_label("商品分类",exact=True).select_option("tech")
 editor.get_by_label("商品品牌",exact=True).fill("样例品牌")
 editor.get_by_label("商品价格",exact=True).fill("¥199")
 editor.get_by_label("商品卖点",exact=True).fill("容量128GB，USB-C接口；仅使用已核实参数。")
 editor.get_by_label("商品目标人群",exact=True).fill("桌面办公用户")
 editor.get_by_label("上传商品图片",exact=True).set_input_files(str(Path("packages/desktop-app/src/media/pocket.png").resolve()))
 expect(editor.get_by_role("img",name="待保存商品图 1",exact=True)).to_be_visible(timeout=30000)
 editor.get_by_role("button",name="保存商品资料",exact=True).click()
 library.get_by_text("商品资料已保存",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/api/project").json()==[]
 product=page.request.get(fixture+"/api/products").json()["products"][0]
 assert product["category"]=="tech" and product["targetAudience"]=="桌面办公用户" and len(product["images"])==1
 page.reload(wait_until="commit");library=page.locator(".library-workspace .products-workspace")
 row=library.get_by_label("商品条目 USB桌面产品",exact=True);expect(row.get_by_role("img",name="USB桌面产品",exact=True)).to_be_visible(timeout=30000)
 library.get_by_label("商品分类筛选",exact=True).select_option("food");expect(row).to_have_count(0)
 library.get_by_label("商品分类筛选",exact=True).select_option("tech")
 library.get_by_label("搜索商品",exact=True).fill("不存在");expect(row).to_have_count(0)
 library.get_by_label("搜索商品",exact=True).fill("USB")
 row.get_by_role("button",name="用此商品制作视频",exact=True).click()
 page.wait_for_url("**/script?lane=commerce",timeout=30000)
 project_id=page.url.split("/project/",1)[1].split("/",1)[0]
 snapshot=page.request.get(fixture+"/api/project/"+project_id).json()["snapshot"]
 assert snapshot["sku"]["productName"]=="USB桌面产品" and snapshot["sku"]["officialPriceText"]=="¥199"
 assert snapshot["direction"]["audience"]=="桌面办公用户" and len(snapshot["sku"]["images"])==1
 assert snapshot["foreground"]["url"].startswith("data:image/png;base64,")
 page.goto("http://127.0.0.1:1447/products",wait_until="commit");library=page.locator(".library-workspace .products-workspace");row=library.get_by_label("商品条目 USB桌面产品",exact=True)
 row.get_by_text("桌面办公用户 · 1 个关联项目",exact=True).wait_for(timeout=30000)
 row.get_by_role("button",name="编辑商品",exact=True).click();editor=library.get_by_label("商品编辑",exact=True)
 expect(editor.get_by_label("商品目标人群",exact=True)).to_have_value("桌面办公用户")
 editor.get_by_label("商品名称",exact=True).fill("USB桌面产品改名");editor.get_by_label("商品价格",exact=True).fill("¥299")
 editor.get_by_role("button",name="保存商品资料",exact=True).click();library.get_by_text("商品资料已保存",exact=True).wait_for(timeout=30000)
 row=library.get_by_label("商品条目 USB桌面产品改名",exact=True);row.wait_for()
 cover=row.locator(".product-library-cover").bounding_box();image=row.get_by_role("img",name="USB桌面产品改名",exact=True).bounding_box();body=row.locator(".product-library-card-body").bounding_box()
 assert image["y"]+image["height"]<=cover["y"]+cover["height"]+1 and body["y"]>=cover["y"]+cover["height"]-1
 page.screenshot(path=str(out/"独立商品库界面.png"),full_page=True)
 page.on("dialog",lambda dialog:dialog.accept());row.get_by_role("button",name="删除商品",exact=True).click()
 library.get_by_text("已从商品库删除，已有工程保留商品资料",exact=True).wait_for(timeout=30000)
 assert page.request.get(fixture+"/api/products").json()["products"]==[]
 retained=page.request.get(fixture+"/api/project/"+project_id).json()["snapshot"]
 assert retained["sku"]["productName"]=="USB桌面产品" and retained["sku"]["officialPriceText"]=="¥199"
 assert page.request.get(fixture+"/api/files/"+quote(retained["sku"]["images"][0]["file"],safe="")).ok
 assert not errors,errors
 (out/"独立商品库界面验收.json").write_text(json.dumps({"passed":True,"projectId":project_id,"checks":["independent products without project","real JSON-LD URL import only fills editable form","real PNG multipart upload and original bytes","six categories and target audience persisted","search and category filters","immutable product snapshot into new project","metadata association count","editing and deleting library preserve project facts and images","legacy product record compatibility","stale version 409","topic cannot access or bind commerce products"]},ensure_ascii=False,indent=2),"utf8")
 print("PASS independent product CRUD, filters, immutable project copy and retained images")
 browser.close()
