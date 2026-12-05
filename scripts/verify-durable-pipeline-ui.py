import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1440,'height':1000});page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1]));url='http://127.0.0.1:1447/project/'+identity+'/video?lane=commerce';page.goto(url,wait_until='commit');expect(page.locator('.basic-progress:visible')).to_contain_text('正在评审脚本',timeout=30000)
 page.goto('http://127.0.0.1:1447/',wait_until='commit');expect(page.get_by_role('heading',name='工作台',exact=True)).to_be_visible(timeout=30000);Path(os.environ['STUDIO_FIXTURE_MARKER']).write_text('left page','utf8')
 page.goto(url,wait_until='commit');basic=page.locator('.basic-workflow:visible');expect(basic.get_by_role('link',name='下载视频',exact=True)).to_be_visible(timeout=150000);expect(basic.get_by_role('link',name='下载剪映草稿',exact=True)).to_be_visible();video=basic.locator('.basic-result>video');video.evaluate('video=>video.play()');page.wait_for_function("document.querySelector('.basic-result>video').currentTime>.1");page.reload(wait_until='commit');expect(page.locator('.basic-workflow:visible').get_by_role('link',name='下载视频',exact=True)).to_be_visible(timeout=30000);browser.close();print('PASS background review survives leaving page; reopened progress reaches real playable video and editable draft')
