from pathlib import Path
import json
from playwright.sync_api import sync_playwright,expect

output=Path("实片验收/功能对齐验收")
with sync_playwright() as runtime:
    browser=runtime.chromium.launch(channel="msedge",headless=True)
    page=browser.new_page(viewport={"width":1440,"height":900})
    errors=[]
    page.on("pageerror",lambda error:(errors.append(str(error)),print("PAGE ERROR",error,flush=True)))
    page.on("dialog",lambda dialog:dialog.accept())
    page.goto("http://127.0.0.1:1447/workbench",wait_until="commit")
    root=page.locator(".studio:visible")
    root.get_by_role("button",name="项目",exact=True).click()
    root.get_by_role("button",name="新建空白项目",exact=True).click()
    root.get_by_label("商品名称",exact=True).fill("手写脚本验收")
    root.get_by_role("button",name="应用项目资料",exact=True).click()
    root.get_by_role("button",name="脚本",exact=True).click()
    root.get_by_label("脚本标题",exact=True).fill("手写稿")
    root.get_by_label("完整口播或时间轴 JSON",exact=True).fill("第一句，保持原文。Second sentence stays intact! 最后一句。")
    root.get_by_role("button",name="采用导入脚本",exact=True).click()
    root.get_by_role("heading",name="手写稿",exact=True).wait_for()
    assert root.locator(".shotrow").count()==3
    root.get_by_label("口播与字幕",exact=True).fill("修改第一个镜头。")
    root.get_by_role("button",name="＋ 添加",exact=True).click()
    assert root.locator(".shotrow").count()==4
    root.locator(".shotrow").nth(2).click()
    root.get_by_label("口播与字幕",exact=True).fill("这是新增镜头的独立台词。")
    root.locator(".shotrow").nth(1).click()
    assert root.get_by_label("口播与字幕",exact=True).input_value()=="Second sentence stays intact!"
    root.locator(".shotrow").nth(0).click()
    assert root.get_by_label("口播与字幕",exact=True).input_value()=="修改第一个镜头。"
    root.get_by_role("button",name="保存项目",exact=True).click()
    root.get_by_text("项目已保存在本机",exact=False).wait_for()
    page.reload(wait_until="commit")
    root.get_by_role("heading",name="手写稿",exact=True).wait_for()
    assert root.locator(".shotrow").count()==4
    root.get_by_role("button",name="分析",exact=True).click()
    for label,value in [("播放量","1000"),("点击量","100"),("成交订单","10"),("成交金额","1000"),("投放成本","100")]:
        root.get_by_label(label,exact=True).fill(value)
    root.get_by_role("button",name="保存数据记录",exact=True).click()
    root.get_by_text("已保存数据记录",exact=True).wait_for()
    root.get_by_role("button",name="交付",exact=True).click()
    root.get_by_label("发布平台",exact=True).select_option("小红书")
    root.get_by_label("视频标题",exact=True).fill("关键词标题")
    root.get_by_label("话题标签",exact=True).fill("#手写 #脚本")
    root.get_by_role("button",name="保存项目",exact=True).click()
    root.get_by_text("项目已保存在本机",exact=False).wait_for()
    page.reload(wait_until="commit")
    root.get_by_role("button",name="交付",exact=True).click()
    root.get_by_label("发布平台",exact=True).select_option("小红书")
    expect(root.get_by_label("视频标题",exact=True)).to_have_value("关键词标题")
    expect(root.get_by_label("话题标签",exact=True)).to_have_value("#手写 #脚本")
    root.get_by_role("button",name="项目",exact=True).click()
    root.get_by_role("button",name="删除当前工程",exact=True).click()
    root.get_by_role("heading",name="未命名商品",exact=True).wait_for()
    assert not errors,errors
    (output/"脚本导入与发布记录验收.json").write_text(json.dumps({
        "passed":True,"plainTextPreserved":True,"perShotEditsIndependent":True,
        "reloadRestores":True,"metricsPersist":True,"publishMaterialPersists":True,
        "projectDeletion":True,
    },ensure_ascii=False,indent=2),"utf8")
    print("PASS plain script import, independent shot edits, saved timeline, metrics, publication fields and project deletion")
    browser.close()

