import os,re
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];logo=os.environ['STUDIO_FIXTURE_LOGO'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)));page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('项目资料'),wait_until='commit');shell=page.locator('.director-workspace:visible')
 expect(shell.get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000)
 shell.get_by_label('品牌角标',exact=True).fill('品牌：A [测试]');shell.get_by_label('品牌色',exact=True).fill('#12ab34');shell.get_by_label(re.compile('^Logo 文件')).fill(logo);shell.get_by_label('统一片尾文案',exact=True).fill('查看商品真实细节')
 shell.get_by_role('button',name='保存项目',exact=True).click()
 for attempt in range(100):
  saved=page.request.get(base+'/api/project/'+project).json()
  if saved['snapshot'].get('brand',{}).get('name')=='品牌：A [测试]':break
  page.wait_for_timeout(100)
 assert saved['snapshot']['brand']=={'name':'品牌：A [测试]','color':'#12ab34','logoPath':logo,'outroText':'查看商品真实细节'}
 page.reload(wait_until='commit');expect(shell.get_by_label('品牌角标',exact=True)).to_have_value('品牌：A [测试]',timeout=30000);expect(shell.get_by_label('品牌色',exact=True)).to_have_value('#12ab34');expect(shell.get_by_label(re.compile('^Logo 文件'))).to_have_value(logo)
 page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('导出记录'),wait_until='commit')
 count=shell.get_by_label('版本数量',exact=True);expect(count).to_be_visible(timeout=30000);assert count.locator('option').count()==2
 count.select_option('2');expect(count).to_have_value('2');count.select_option('4');shell.get_by_role('button',name='批量渲染 A/B 版本',exact=True).click()
 expect(shell.get_by_text('已加入 4 个字幕与配乐版本，可在批量任务中查看结果',exact=True)).to_be_visible(timeout=30000)
 page.screenshot(path=str(directory/'brand-and-ab-ui.png'),full_page=True);assert not errors,errors
 browser.close();print('PASS actual brand settings, durable reload and four-version A/B render submission')
