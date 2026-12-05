import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]));page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('分镜'),wait_until='commit')
 shell=page.locator('.director-workspace:visible');expect(shell.get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000);control=shell.get_by_label('运镜',exact=True)
 values=['static_locked','parallax_push_in','parallax_pull_out','detail_pan_right','hero_float','controlled_i2v'];assert control.locator('option').count()==len(values)
 for value in values:control.select_option(value);expect(control).to_have_value(value)
 control.select_option('hero_float');shell.get_by_role('button',name='保存项目',exact=True).click()
 for attempt in range(100):
  saved=page.request.get(base+'/api/project/'+project).json()
  if any(item.get('motionPreset')=='hero_float' for item in saved['snapshot']['edits'].values()):break
  page.wait_for_timeout(100)
 assert any(item.get('motionPreset')=='hero_float' for item in saved['snapshot']['edits'].values());page.reload(wait_until='commit');expect(control).to_have_value('hero_float',timeout=30000);page.screenshot(path=str(directory/'ken-burns-ui.png'),full_page=True)
 browser.close();print('PASS all six static-motion controls, durable selection and reload')
