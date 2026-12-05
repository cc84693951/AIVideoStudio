import os
from playwright.sync_api import sync_playwright,expect
from urllib.parse import quote
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[];page.on('pageerror',lambda error:errors.append(str(error)));page.add_init_script("if(!localStorage.getItem('studio-interface-preferences'))localStorage.setItem('studio-interface-preferences','director|zh')");page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]));page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('生成工具'),wait_until='commit');group=page.get_by_role('group',name='脚本创作方向',exact=True);expect(group).to_be_visible(timeout=60000);expect(page.locator('.director-workspace:visible').get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=30000);expect(group.get_by_label('发布平台',exact=True)).to_have_value('抖音、小红书')
 for field,values in [('商品品类',['美妆护肤','食品零食','家居日用','服饰鞋包','数码 3C']),('脚本风格',['情景短剧','反转剧场','街头采访','剧情故事','开箱测评','物品拟人','对比测评','达人口播','痛点种草','场景安利']),('开场策略',['视觉冲击','悬念提问','反差对比','利益承诺','情感共鸣']),('视频模式',['product','mixed','scenario','presenter'])]:
  control=group.get_by_label(field,exact=True)
  for value in values:control.select_option(value);expect(control).to_have_value(value)
 group.get_by_label('目标受众',exact=True).fill('界面目标用户');group.get_by_label('受众预算范围',exact=True).fill('界面预算范围');group.get_by_label('补充创作要求',exact=True).fill('按提供资料创作');shell=page.locator('.director-workspace:visible');shell.get_by_role('button',name='保存项目',exact=True).click()
 for attempt in range(100):
  saved=page.request.get(base+'/api/project/'+project).json()
  if saved.get('snapshot',{}).get('direction',{}).get('audience')=='界面目标用户':break
  page.wait_for_timeout(100)
 assert saved['snapshot']['direction']['audience']=='界面目标用户'
 page.reload(wait_until='commit');expect(group.get_by_label('目标受众',exact=True)).to_have_value('界面目标用户',timeout=30000);expect(group.get_by_label('视频模式',exact=True)).to_have_value('presenter');page.screenshot(path='实片验收/功能对齐验收/五品类十风格与创作方向.png',full_page=True);assert not errors,errors;browser.close();print('PASS actual script categories, styles, hooks, forms, targeting controls and durable save')
