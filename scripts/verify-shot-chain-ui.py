import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];attempts=[];dropped=[False]
 page.on("pageerror",lambda error:errors.append(str(error)));page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 def lost_response(route):
  attempts.append(route.request.post_data_json["requestId"])
  response=route.fetch(url=fixture+route.request.url.split(":4320",1)[1])
  if not dropped[0]:
   dropped[0]=True;route.abort("failed")
  else:route.fulfill(response=response)
 page.route("http://127.0.0.1:4320/api/ai/video**",lost_response)
 page.goto("http://127.0.0.1:1447/project/"+identity+"/assets?lane=commerce",wait_until="commit")
 studio=page.locator(".studio").filter(visible=True);expect(studio.locator(".clips button")).to_have_count(4,timeout=30000);studio.locator(".clips button").nth(1).click()
 panel=studio.locator(".media-generation");panel.get_by_label("媒体生成模型ID",exact=True).fill("doubao-fixture");panel.get_by_label("媒体生成类型",exact=True).select_option("video")
 panel.get_by_label('动态接缝模式',exact=True).select_option('reference')
 panel.get_by_role('button',name='编译接缝 / 保留原图重跑动态',exact=True).click();panel.get_by_text('已编译真实接缝与原始关键帧，核对参数后确认本镜生成',exact=True).wait_for(timeout=30000)
 assert panel.get_by_label('生成首帧',exact=True).input_value()==''
 panel.get_by_role('button',name='核对生成参数',exact=True).click();panel.get_by_text('参数已核对；尚未提交生成任务',exact=True).wait_for(timeout=30000)
 panel.get_by_label('动态接缝模式',exact=True).select_option('pin')
 panel.get_by_role("button",name="编译接缝 / 保留原图重跑动态",exact=True).click();panel.get_by_text("已编译真实接缝与原始关键帧，核对参数后确认本镜生成",exact=True).wait_for(timeout=30000)
 assert panel.get_by_label("生成首帧",exact=True).input_value().endswith("last-frame.png");assert panel.get_by_label("生成尾帧",exact=True).input_value().endswith(".png")
 panel.get_by_role("button",name="核对生成参数",exact=True).click();panel.get_by_text("参数已核对；尚未提交生成任务",exact=True).wait_for(timeout=30000)
 page.screenshot(path=str(Path("实片验收/功能对齐验收/链式首尾帧核对界面.png")),full_page=True)
 panel.get_by_role("button",name="确认生成视频",exact=True).click()
 expect(panel.get_by_role("button",name="确认生成视频",exact=True)).to_be_enabled(timeout=30000)
 panel.get_by_role("button",name="确认生成视频",exact=True).click();panel.get_by_text("生成已完成，可以保存为镜头候选",exact=True).wait_for(timeout=30000)
 assert len(attempts)==2 and attempts[0]==attempts[1],attempts
 row=panel.locator(".delivery").filter(has_text="chain-task-2");row.get_by_role("button",name="保存为当前镜头候选",exact=True).click();panel.get_by_text("已保存为镜头候选；保存项目可保留此次选择",exact=True).wait_for(timeout=30000)
 assert not errors,errors;browser.close();print("PASS chain compile, actual frame fields, parameter confirmation, one-shot generation and adoption UI")
