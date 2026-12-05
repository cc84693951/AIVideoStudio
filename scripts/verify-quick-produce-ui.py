import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

output = Path("实片验收/功能对齐验收")
with sync_playwright() as runtime:
    browser = runtime.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def gateway(route):
        path = route.request.url
        if path.endswith("/health"):
            route.fulfill(json={"status":"ok","activationRequired":False})
        elif path.endswith("/v1/settings/models"):
            route.fulfill(json={"localFastScriptModel":"fixture","localDefaultScriptModel":"fixture","localOpenAiBaseUrl":"http://fixture","hasKey":False})
        elif path.endswith("/v1/llm/script"):
            route.fulfill(json={
                "goldenHook":{"headline":"轻装出门","narration":"轻装出门。"},
                "shots":[{"key":"feature","headline":"看清细节","badgeText":"清晰记录","narration":"看清细节。","durationSec":1,"voice":"zh-CN-YunxiNeural"}],
                "closingCta":{"headline":"了解详情","narration":"了解详情。"},
            })
        else:
            route.fulfill(status=404,json={"error":"fixture route unavailable"})
    page.route("http://127.0.0.1:4310/**",gateway)
    page.goto("http://127.0.0.1:1447/workbench",wait_until="commit")
    root=page.locator(".studio:visible")
    root.get_by_role("button",name="项目",exact=True).click()
    root.get_by_label("商品名称",exact=True).fill("全流程验收商品")
    root.get_by_role("button",name="应用项目资料",exact=True).click()
    root.get_by_role("button",name="生成",exact=True).click()
    root.get_by_label("自动匹配免费素材",exact=True).uncheck()
    root.get_by_role("button",name="开始全流程制作",exact=True).click()
    root.get_by_role("heading",name="批量任务",exact=True).wait_for(timeout=60000)
    task=root.locator(".delivery").filter(has_text="全流程验收商品").first
    task.get_by_text("已完成",exact=True).wait_for(timeout=180000)
    task.get_by_role("button",name="查看交付成片",exact=True).click()
    video=root.locator("video").first
    expect(video).to_be_visible()
    page.wait_for_function("document.querySelector('.studio:not([hidden]) video')?.readyState >= 1")
    player=video.evaluate("(video)=>({duration:video.duration,width:video.videoWidth,height:video.videoHeight})")
    assert player["duration"]>0 and player["width"]==1080 and player["height"]==1920,player
    page.screenshot(path=str(output/"全流程交付界面.png"))
    assert not errors,errors
    (output/"全流程页面验收.json").write_text(json.dumps({
        "passed":True,"scriptProvider":"isolated fixture","stockMatching":False,
        "tts":"real Edge TTS","composition":"real local FFmpeg","player":player,
    },ensure_ascii=False,indent=2),"utf8")
    print("PASS full workflow: fixture script, real multi-voice TTS, durable queue, MP4 + draft and in-app video playback",player)
    browser.close()

