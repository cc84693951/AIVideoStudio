import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];labels=json.loads(Path('packages/desktop-app/src/ui.en.json').read_text('utf8'))
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1050});errors=[];page.on('pageerror',lambda error:errors.append(str(error)));page.add_init_script("if(!localStorage.getItem('studio-interface-preferences'))localStorage.setItem('studio-interface-preferences','director|zh')");page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]));page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+__import__('urllib.parse',fromlist=['quote']).quote('定时日更'),wait_until='commit')
 panel=page.get_by_role('heading',name='定时日更',exact=True).locator('..')
 try:expect(panel.get_by_text('失败',exact=True)).to_be_visible(timeout=60000)
 except Exception:
  Path('实片验收/功能对齐验收/schedule-ui-diagnostic.txt').write_text(page.url+'\n'+page.locator('body').inner_text()+'\n'+str(errors),encoding='utf8');page.screenshot(path='实片验收/功能对齐验收/schedule-ui-diagnostic.png',full_page=True);raise
 panel.get_by_role('button',name='从已完成步骤继续',exact=True).click();expect(panel.get_by_text('已完成',exact=True).first).to_be_visible(timeout=180000);page.reload(wait_until='commit');expect(panel.get_by_text('已完成',exact=True).first).to_be_visible(timeout=30000)
 page.locator(".director-workspace:visible").get_by_label("界面语言 / Interface language",exact=True).select_option("en");page.reload(wait_until='commit');english=page.get_by_role('heading',name=labels['定时日更'],exact=True).locator('..');expect(english.get_by_text('Completed',exact=True).first).to_be_visible(timeout=30000);assert english.get_by_role('button',name=labels['从已完成步骤继续'],exact=True).count()==0
 page.screenshot(path='实片验收/功能对齐验收/定时任务原合成续跑与完成.png',full_page=True);assert not errors,errors;browser.close();print('PASS actual schedule UI retry, durable completion and English completed state')
