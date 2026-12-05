import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)));page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('生产工具'),wait_until='commit');shell=page.locator('.director-workspace:visible');expect(shell.get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000)
 group=shell.get_by_role('region',name='动效元素',exact=True);expect(group).to_be_visible();group.get_by_label('动效类型',exact=True).select_option('caption');group.get_by_label('动效文字',exact=True).fill('逐字 动态 字幕');group.get_by_label('动效时长（秒）',exact=True).fill('0.6');group.get_by_role('button',name='生成动效元素',exact=True).click()
 expect(group.get_by_text('动效元素已生成，可预览或用于当前镜头',exact=True)).to_be_visible(timeout=120000)
 with page.expect_download() as downloaded:group.get_by_role('link',name='下载动效视频',exact=True).click()
 downloaded.value.save_as(str(directory/'ui-element.mp4'));assert (directory/'ui-element.mp4').stat().st_size>1000
 group.get_by_role('button',name='将动效用于当前镜头',exact=True).click();shell.get_by_role('button',name='保存项目',exact=True).click()
 for attempt in range(100):
  saved=page.request.get(base+'/api/project/'+project).json();files=[item.get('visualAssetPath','') for item in saved['snapshot']['edits'].values()]
  if any('elements' in file and file.endswith('.mp4') for file in files):break
  page.wait_for_timeout(100)
 assert any('elements' in file and file.endswith('.mp4') for file in files)
 page.screenshot(path=str(directory/'motion-element-ui.png'),full_page=True);assert not errors,errors;browser.close();print('PASS actual optional motion UI, preview/download, shot adoption and durable project save')
