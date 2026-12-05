from pathlib import Path
import json
from playwright.sync_api import sync_playwright

output = Path("实片验收/功能对齐验收")
with sync_playwright() as runtime:
    browser = runtime.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto("http://127.0.0.1:1447/workbench", wait_until="commit")
    root = page.locator(".studio:visible")
    root.get_by_role("button", name="项目", exact=True).click()
    root.get_by_role("button", name="将当前商品保存到商品库").click()
    root.get_by_text("已保存商品信息与原图", exact=True).wait_for()
    root.get_by_role("button", name="载入商品", exact=True).wait_for()
    root.get_by_role("button", name="保存项目", exact=True).click()
    with page.expect_download() as download:
        root.get_by_role("button", name="导出工程备份", exact=True).click()
    download.value.save_as(output / "商品工程备份.studio.json")
    backup = json.loads((output / "商品工程备份.studio.json").read_text("utf8"))
    assert backup["lane"] == "commerce"
    assert backup["project"]["sku"]["productName"] == "Osmo Pocket 4"
    root.get_by_label("商品名称").fill("备份恢复验收")
    root.get_by_role("button", name="应用项目资料").click()
    root.get_by_role("heading", name="备份恢复验收").wait_for()
    root.get_by_label("导入工程备份").set_input_files(output / "商品工程备份.studio.json")
    root.get_by_role("heading", name="Osmo Pocket 4").wait_for()
    print("PASS product library and project backup", flush=True)
    root.get_by_role("button", name="交付", exact=True).click()
    root.get_by_label("风格配方").select_option("卡拉OK逐字")
    assert root.get_by_label("字幕呈现").input_value() == "karaoke"
    with page.expect_download() as download:
        root.get_by_role("button", name="导出配方").click()
    download.value.save_as(output / "风格配方.json")
    root.get_by_label("字幕呈现").select_option("rapid")
    root.get_by_label("导入 JSON 配方").set_input_files(output / "风格配方.json")
    root.get_by_text("已应用 我的配方", exact=True).wait_for()
    assert root.get_by_label("字幕呈现").input_value() == "karaoke"
    root.get_by_role("button", name="保存项目", exact=True).click()
    root.get_by_text("项目已保存在本机", exact=False).wait_for()
    page.reload(wait_until="commit")
    root.get_by_role("button", name="交付", exact=True).click()
    root.get_by_label("字幕呈现").select_option("karaoke")
    root.get_by_role("button", name="批量", exact=True).click()
    root.get_by_text("Osmo Pocket 4", exact=True).last.wait_for()
    page.screenshot(path=str(output / "批量任务界面.png"))
    root.get_by_role("button", name="主题视频", exact=True).click()
    root.get_by_role("button", name="项目", exact=True).click()
    assert root.get_by_role("heading", name="商品库").count() == 0
    assert not errors, errors
    print("PASS style recipe round trip, saved project, batch selection and lane isolation", flush=True)
    browser.close()

