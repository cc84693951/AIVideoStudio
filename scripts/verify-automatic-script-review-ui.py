import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1500,'height':1050});page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+identity+'?lane=commerce&panel='+quote('脚本工具'),wait_until='commit');panel=page.locator('.script-review:visible');expect(panel.locator('.automatic-script-review')).to_be_visible(timeout=30000);panel.get_by_text('自动制作评审记录',exact=True).click();expect(panel.locator('.automatic-script-review')).to_contain_text('已自动采用 2');expect(panel.locator('.automatic-script-review del')).to_have_count(2);expect(panel.get_by_text('品味建议只能展示',exact=False)).to_be_attached();assert panel.locator('input[type=checkbox]:checked').count()==0
 page.reload(wait_until='commit');expect(page.locator('.script-review:visible .automatic-script-review')).to_be_visible(timeout=30000);page.screenshot(path=str(Path('实片验收/功能对齐验收/自动五判官历史记录.png')),full_page=True);browser.close();print('PASS persistent automatic review history, original text and optional taste suggestions in editor')
