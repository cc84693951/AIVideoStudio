import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport={'width':1550,'height':1100});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("if(!localStorage.getItem('studio-interface-preferences'))localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('素材与音轨'),wait_until='commit')
 shell=page.locator('.director-workspace:visible');expect(shell.get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000)
 source=shell.get_by_label('来源',exact=True);expect(source).to_have_value('all')
 shell.get_by_label('类型',exact=True).select_option('video')
 shell.get_by_label('素材关键词',exact=True).fill('stock')
 shell.get_by_role('button',name='搜索素材',exact=True).click()
 expect(shell.get_by_text('请选择素材，作者与授权信息会随下载保存',exact=True)).to_be_visible(timeout=30000)
 shell.get_by_role('button',name='自动配画面（免费素材）',exact=True).click()
 expect(shell.get_by_text('已配好 1 个镜头，其余镜头保留已有画面',exact=True)).to_be_visible(timeout=90000)
 shell.get_by_role('button',name='保存项目',exact=True).click()
 for attempt in range(100):
  saved=page.request.get(base+'/api/project/'+project).json()
  paths=[item.get('visualAssetPath','') for item in saved['snapshot']['edits'].values()]
  if any(path.endswith('.webm') or path.endswith('.mp4') for path in paths):break
  page.wait_for_timeout(100)
 assert any(path.endswith('.webm') or path.endswith('.mp4') for path in paths),saved
 page.reload(wait_until='commit');expect(source).to_have_value('all',timeout=30000)
 page.screenshot(path=str(directory/'aggregate-stock-ui.png'),full_page=True)
 assert not errors,errors
 browser.close();print('PASS actual aggregate stock selection, video search, auto fill and durable save')
