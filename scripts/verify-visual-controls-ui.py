import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[];page.on('pageerror',lambda error:errors.append(str(error)));page.add_init_script("if(!localStorage.getItem('studio-interface-preferences'))localStorage.setItem('studio-interface-preferences','director|zh')");page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]));page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('导出记录'),wait_until='commit');shell=page.locator('.director-workspace:visible');expect(shell.get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000)
 main=shell.get_by_label('主运镜',exact=True);values=main.locator('option').evaluate_all('options=>options.map(option=>option.value).filter(Boolean)');assert len(values)==18
 for value in values:main.select_option(value);expect(main).to_have_value(value)
 main.select_option('push');shell.get_by_label('叠加运镜',exact=True).select_option('pull');expect(shell.get_by_text('所选运镜存在冲突，请换一种组合',exact=True)).to_be_visible();expect(shell.get_by_label('叠加运镜',exact=True)).to_have_value('');main.select_option('orbit');shell.get_by_label('叠加运镜',exact=True).select_option('push')
 for value in ['light','medium','strong']:shell.get_by_label('运镜强度',exact=True).select_option(value);expect(shell.get_by_label('运镜强度',exact=True)).to_have_value(value)
 look=shell.get_by_label('AI 画面光线',exact=True);looks=look.locator('option').evaluate_all('options=>options.map(option=>option.value).filter(Boolean)');assert len(looks)==8
 for value in looks:look.select_option(value);expect(look).to_have_value(value)
 with page.expect_download() as pending:shell.get_by_role('button',name='导出配方',exact=True).click()
 pending.value.save_as(str(directory/'exported.json'));recipe=json.loads((directory/'exported.json').read_text('utf8'));assert recipe['style']['look']=='documentary';recipe['style']['look']='warm';(directory/'valid.json').write_text(json.dumps(recipe,ensure_ascii=False),'utf8');shell.get_by_label('导入 JSON 配方',exact=True).set_input_files(str(directory/'valid.json'));expect(look).to_have_value('warm');recipe['execute']='window.__unexpectedRecipeExecution=true';(directory/'invalid.json').write_text(json.dumps(recipe),'utf8');shell.get_by_label('导入 JSON 配方',exact=True).set_input_files(str(directory/'invalid.json'));expect(shell.get_by_text('配方无效，请选择由工作台导出的 JSON 配方',exact=True)).to_be_visible();assert page.evaluate('window.__unexpectedRecipeExecution===undefined');expect(look).to_have_value('warm')
 shell.get_by_role('button',name='保存项目',exact=True).click()
 for attempt in range(100):
  saved=page.request.get(base+'/api/project/'+project).json()
  if saved['snapshot']['style']['look']=='warm':break
  page.wait_for_timeout(100)
 assert saved['snapshot']['style']['look']=='warm';page.reload(wait_until='commit');expect(look).to_have_value('warm',timeout=30000);expect(main).to_have_value('orbit');expect(shell.get_by_label('叠加运镜',exact=True)).to_have_value('push');page.screenshot(path='实片验收/功能对齐验收/运镜Look与配方完整选项.png',full_page=True);assert not errors,errors;browser.close();print('PASS every camera/strength/look control, real recipe import/export and durable save')
