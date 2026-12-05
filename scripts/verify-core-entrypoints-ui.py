import os,re,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];source=os.environ['STUDIO_FIXTURE_SOURCE'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)));page.on('dialog',lambda dialog:dialog.accept())
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 for route in ['/','/start']:
  page.goto('http://127.0.0.1:1447'+route,wait_until='commit');expect(page.locator('.project-content').get_by_role('heading',name='工作台',exact=True)).to_be_visible(timeout=30000)
 page.goto('http://127.0.0.1:1447/project/clone',wait_until='commit');home=page.locator('.project-content');expect(home.get_by_role('heading',name='参考片复刻',exact=True)).to_be_visible(timeout=30000)
 home.locator('input[type=file]').set_input_files(str(Path('packages/desktop-app/src/media/pocket.png').resolve()))
 expect(home.locator('.home-images img')).to_have_count(1,timeout=30000)
 home.get_by_label('商品名称',exact=True).fill('基础路由克隆验收');home.get_by_label('参考视频路径或链接',exact=True).fill(source)
 home.get_by_role('button',name='创建并编辑',exact=True).click();expect(page).to_have_url(re.compile('/project/[^/]+/reference\\?lane=commerce$'),timeout=90000)
 project=page.url.split('/project/',1)[1].split('/',1)[0];saved=page.request.get(base+'/api/project/'+project).json();assert saved['sourceType']=='clone';assert saved['snapshot']['direction']['referenceStructure']
 expect(page.locator('.director-workspace:visible')).to_be_visible(timeout=30000);page.screenshot(path=str(directory/'clone-ui.png'),full_page=True)
 page.goto('http://127.0.0.1:1447/projects',wait_until='commit');expect(page.locator('.project-content').get_by_text('基础路由克隆验收',exact=True)).to_be_visible(timeout=30000)
 page.goto('http://127.0.0.1:1447/batch?lane=commerce',wait_until='commit');expect(page.locator('.batch-workspace').get_by_role('heading',name='批量任务',exact=True)).to_be_visible(timeout=30000);expect(page.locator('.batch-manager').get_by_role('checkbox',name='基础路由克隆验收',exact=True)).to_be_visible(timeout=30000)
 page.screenshot(path=str(directory/'batch-entry-ui.png'),full_page=True);assert not errors,errors
 (directory/'routes-ui.json').write_text(json.dumps({'passed':True,'homeAndStart':True,'cloneUploadAnalyzeCreate':True,'projectList':True,'batchProjectSelection':True,'createdProjectId':project},ensure_ascii=False,indent=2),'utf8')
 browser.close();print('PASS home/start, real reference clone with uploaded product, project list and batch navigation')
