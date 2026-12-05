import os,json,re
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"];out=Path("实片验收/功能对齐验收");checks=[]
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});errors=[];paid=[]
 page.on("pageerror",lambda error:errors.append(str(error)));page.add_init_script("if(!localStorage.getItem('studio-interface-preferences'))localStorage.setItem('studio-interface-preferences','director|zh')")
 page.on("request",lambda req:paid.append(req.url) if req.method=="POST" and any(part in req.url for part in ["/api/ai/video","/api/ai/image","/v1/jobs/dispatch"]) else None)
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 editor="http://127.0.0.1:1447/project/"+identity+"/assets?lane=commerce"
 page.goto(editor,wait_until="commit");shell=page.locator(".director-workspace:visible");expect(shell.get_by_role("button",name="保存项目",exact=True)).to_be_enabled(timeout=30000)
 camera=shell.get_by_label("主运镜",exact=True);camera.select_option(camera.locator('option').nth(1).get_attribute('value'))
 def control_values():return shell.locator('select,input,textarea').evaluate_all("els=>els.filter(el=>el.getClientRects().length && el.getAttribute('aria-label')!=='界面语言 / Interface language').map(el=>({tag:el.tagName,value:el.value,checked:el.checked,options:el.tagName==='SELECT'?[...el.options].map(o=>o.value):undefined}))")
 camera_value=camera.input_value();before=control_values();shell.get_by_label("界面语言 / Interface language",exact=True).select_option("en");expect(shell.get_by_role("button",name="Save project",exact=True)).to_be_visible();assert before==control_values(),'Language toggle changed control values or option IDs'
 checks.append('language switch retains every visible input value and all select option values')
 expect(shell.get_by_label("Primary camera preset",exact=True)).to_have_value(camera_value)
 shell.get_by_role("button",name="Save project",exact=True).click();expect(shell.get_by_text("Project saved on this computer and will be restored next time",exact=True)).to_be_visible(timeout=30000)
 # Confirm dialogs must use the chosen language; dismiss so the saved project is retained.
 dialogs=[]
 def dismiss(dialog):dialogs.append(dialog.message);dialog.dismiss()
 page.on('dialog',dismiss);shell.locator('.rail button').nth(1).click();shell.get_by_role('button',name='New blank project',exact=True).click();assert dialogs and dialogs[-1]=='Creating a project will replace the current workspace. Continue?',dialogs
 checks.append('save feedback and cancelable confirmation dialogs use English')
 def check_text(key):
  page.wait_for_timeout(300)
  leftovers=page.evaluate("""()=>[...document.querySelectorAll('h1,h2,h3,button,summary,label,th,select')].filter(el=>el.getClientRects().length && el.getAttribute('aria-label')!=='界面语言 / Interface language').flatMap(el=>{if(el.tagName==='SELECT')return [...el.options].map(o=>o.label);const node=el.cloneNode(true);node.querySelectorAll('input,select,textarea,video,img').forEach(c=>c.remove());return [node.textContent.trim().replace(/\\s+/g,' ')];}).filter(text=>/[\u3400-\u9fff]/.test(text))""")
  # User-authored example titles, script content and the brand mark are data, not translated interface labels.
  bad=[text for text in leftovers if not any(part in text for part in ['便携拍摄设备','开始拍摄前的准备','让工作空间进入拍摄状态','映Studio'])]
  assert not bad,(key,bad)
 for route in ["/","/start","/projects","/project/new","/project/topic","/project/clone","/products","/presenters","/examples/showcase","/settings","/batch","/media-lab","/neowow","/schedule"]:
  page.goto('http://127.0.0.1:1447'+route,wait_until='commit');page.get_by_label('界面语言 / Interface language',exact=True).filter(visible=True).wait_for(timeout=30000);check_text(route)
 page.goto(editor,wait_until='commit');page.locator('.director-workspace:visible .rail').wait_for(timeout=30000)
 for index in range(15):
  if not page.locator('.director-workspace:visible .rail').count():page.goto('http://127.0.0.1:1447/project/'+identity+'?lane=commerce&panel='+quote('分镜'),wait_until='commit')
  page.locator('.director-workspace:visible .rail button').nth(index).click();check_text('tool-'+str(index))
 checks.append('fourteen top-level pages and fifteen professional tools have English controls including select options')
 page.goto('http://127.0.0.1:1447/project/'+identity+'/script?lane=commerce',wait_until='commit');page.get_by_role('button',name='Basic mode',exact=True).filter(visible=True).click();basic=page.locator('.basic-workflow:visible');narration=basic.get_by_label('Shot narration 1',exact=True);narration.fill('未保存的原始口播')
 basic.get_by_label('界面语言 / Interface language',exact=True).select_option('zh');expect(basic.get_by_label('分镜口播 1',exact=True)).to_have_value('未保存的原始口播');expect(basic.get_by_role('heading',name='视频脚本',exact=True)).to_be_visible();assert page.locator('html').get_attribute('lang')=='zh-Hans'
 basic.get_by_label('界面语言 / Interface language',exact=True).select_option('en');expect(basic.get_by_label('Shot narration 1',exact=True)).to_have_value('未保存的原始口播');assert page.locator('html').get_attribute('lang')=='en';basic.get_by_role('button',name='Save script',exact=True).click();expect(basic.get_by_text('Script saved',exact=True)).to_be_visible();basic.get_by_label('界面语言 / Interface language',exact=True).select_option('zh');expect(basic.get_by_text('脚本已保存',exact=True)).to_be_visible();basic.get_by_label('界面语言 / Interface language',exact=True).select_option('en');expect(basic.get_by_text('Script saved',exact=True)).to_be_visible();page.screenshot(path=str(out/'英文基础模式界面.png'),full_page=True)
 checks.append('unsaved narration remains verbatim when toggling languages and html language updates')
 assert not paid,paid;assert not errors,errors
 (out/'全界面双语切换与参数不变验收.json').write_text(json.dumps({'passed':True,'projectId':identity,'checks':checks},ensure_ascii=False,indent=2),'utf8');browser.close();print('PASS interface language, original values, unsaved narration, fourteen pages, fifteen tools and English dialogs')
