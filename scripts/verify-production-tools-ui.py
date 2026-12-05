from pathlib import Path
import json,time,uuid
from playwright.sync_api import sync_playwright,expect
rootdir=Path.cwd()
out=rootdir/"实片验收/功能对齐验收"
with sync_playwright() as runtime:
    browser=runtime.chromium.launch(channel="msedge",headless=True)
    page=browser.new_page(viewport={"width":1600,"height":1000})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("dialog",lambda d:d.accept())
    for old in page.request.get("http://127.0.0.1:4320/v1/schedules").json()["schedules"]:
        if old["name"]=="界面定时验收":page.request.delete("http://127.0.0.1:4320/v1/schedules",data={"id":old["id"]})
    project=json.loads((out/"商品工程备份.studio.json").read_text("utf8"))["project"]
    project["sku"]["skuId"]="ui-production-"+str(uuid.uuid4())
    title="生产工具界面验收-"+uuid.uuid4().hex[:6]
    project["sku"]["productName"]=title
    project["variant"]=-1
    project["edits"]={}
    project["deliveries"]=[]
    project["stems"]={"voiceStemPath":str(out/"fixture-voice.wav")}
    project["style"]["bgmMood"]="none"
    project["volume"]=0
    project["timelineOverride"]={"projectId":project["sku"]["skuId"],"title":title,"scenario":"commerce","aspectRatio":"9:16","fps":30,"totalDurationSec":2,"shots":[{"shotId":"one","role":"hook","headline":"商品细节","narration":"真实商品图片。","startSec":0,"durationSec":1,"motionPreset":"static_locked","preserveOriginalPixels":True},{"shotId":"two","role":"cta","headline":"查看详情","narration":"查看详情再选择。","startSec":1,"durationSec":1,"motionPreset":"static_locked","preserveOriginalPixels":False}],"captions":[],"overlays":[]}
    response=page.request.post("http://127.0.0.1:4320/v1/storage/project",data={"lane":"commerce","value":project})
    assert response.ok,response.text()
    page.goto("http://127.0.0.1:1447/workbench",wait_until="commit")
    root=page.locator(".studio:visible")
    root.get_by_role("heading",name=title,exact=True).wait_for()
    root.get_by_role("button",name="素材",exact=True).click()
    root.get_by_label("素材文件夹",exact=True).fill(str(rootdir/"packages/desktop-app/src/media"))
    root.get_by_role("button",name="检索本地素材",exact=True).click()
    root.get_by_text("找到 2 个本地素材",exact=True).wait_for()
    root.get_by_role("button",name="预览",exact=True).first.click()
    expect(root.get_by_alt_text("本地素材预览")).to_be_visible()
    expect(root.get_by_alt_text("本地素材预览")).to_have_js_property("complete",True)
    root.get_by_text("素材源密钥设置",exact=True).click()
    root.get_by_label("素材服务",exact=True).select_option("pexels")
    root.get_by_label("API Key",exact=True).fill("fixture-ui-key")
    root.get_by_role("button",name="保存密钥",exact=True).click()
    root.get_by_text("已保存素材源配置",exact=True).wait_for()
    status=page.request.get("http://127.0.0.1:4320/v1/settings/stock").json()
    assert next(x for x in status if x["id"]=="pexels")["configured"]
    assert "fixture-ui-key" not in json.dumps(status)
    root.get_by_role("button",name="移除本地密钥",exact=True).click()
    root.get_by_text("已移除本地密钥；环境变量配置仍可生效",exact=True).wait_for()
    root.get_by_role("button",name="生产工具",exact=True).click()
    root.get_by_role("button",name="生成分镜网格",exact=True).click()
    expect(root.get_by_alt_text("生产素材预览")).to_be_visible(timeout=30000)
    expect(root.get_by_alt_text("生产素材预览")).to_have_js_property("naturalWidth",996)
    root.get_by_label("店铺链接",exact=True).fill("https://example.com/ui-shop")
    root.get_by_role("button",name="生成店铺二维码",exact=True).click()
    expect(root.get_by_alt_text("生产素材预览")).to_have_js_property("naturalWidth",640,timeout=30000)
    root.get_by_role("button",name="日更",exact=True).click()
    root.get_by_label("任务名称",exact=True).fill("界面定时验收")
    root.get_by_label("每次按当前事实重写脚本",exact=True).uncheck()
    root.get_by_label("自动匹配本地与免费素材",exact=True).uncheck()
    root.get_by_role("button",name="保存定时任务",exact=True).click()
    root.get_by_text("已保存定时任务，使用此项目的最新保存版本。",exact=True).wait_for()
    root.get_by_role("button",name="立即制作",exact=True).click()
    root.get_by_role("button",name="查看批量结果",exact=True).first.wait_for(timeout=30000)
    schedules=page.request.get("http://127.0.0.1:4320/v1/schedules").json()
    run=next(x for x in schedules["runs"] if x["status"]=="queued")
    batchid=run["result"]["batchId"]
    root.get_by_role("button",name="查看批量结果",exact=True).first.click()
    root.locator(".delivery").filter(has_text=title).get_by_role("button",name="查看交付成片",exact=True).wait_for(timeout=60000)
    jobs=page.request.get("http://127.0.0.1:4320/v1/batch").json()
    job=next(x for x in jobs if x["batchId"]==batchid)
    assert job["status"]=="succeeded",job
    assert Path(job["result"]["mp4Path"]).stat().st_size>0
    root.locator(".delivery").filter(has_text=title).get_by_role("button",name="查看交付成片",exact=True).click()
    expect(root.locator("video")).to_be_visible()
    root.locator("video").evaluate("(video)=>video.play()")
    expect(root.locator("video")).to_have_js_property("paused",False)
    page.screenshot(path=str(out/"生产工具新版界面.png"))
    root.get_by_role("button",name="日更",exact=True).click()
    root.get_by_role("button",name="移除定时任务",exact=True).click()
    expect(root.get_by_role("button",name="立即制作",exact=True)).to_have_count(0)
    assert not errors,errors
    (out/"生产工具界面验收.json").write_text(json.dumps({"passed":True,"localLibrary":True,"secretMasking":True,"storyboardGrid":True,"qr":True,"scheduleQueueRender":job["result"],"playback":True,"scheduleRemoval":True},ensure_ascii=False,indent=2),"utf8")
    print("PASS local library, stock settings, production grid and QR, schedule -> real MP4+ZIP -> playback")
    browser.close()

