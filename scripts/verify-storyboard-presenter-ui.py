import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE']
identity=os.environ['STUDIO_FIXTURE_PROJECT']
stats=Path(os.environ['STUDIO_FIXTURE_STATS'])
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport={'width':1440,'height':1050})
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+identity+'/production?lane=commerce',wait_until='commit')
 panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel')
 expect(panel.get_by_label('AI整片画布ID',exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role('checkbox',name='后台托管裁切、口播与成片导出',exact=True).uncheck()
 panel.get_by_label('AI整片画布ID',exact=True).fill('fixture-canvas')
 panel.get_by_role('button',name='预览九宫格并试算积分',exact=True).click()
 expect(panel.get_by_role('region',name='本次主播定妆报价',exact=True)).to_contain_text('96',timeout=30000)
 expect(panel.get_by_text('定妆照与九宫格图片合计：192',exact=False)).to_be_visible()
 assert json.loads(stats.read_text())['dispatches']==0
 panel.get_by_role('button',name='确认定妆与九宫格图片积分并生成',exact=True).click()
 expect(panel.get_by_role('button',name='查询原定妆与九宫格任务',exact=True)).to_be_visible(timeout=30000)
 page.reload(wait_until='commit')
 panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel')
 expect(panel.get_by_role('button',name='查询原定妆与九宫格任务',exact=True)).to_be_visible(timeout=30000)
 assert json.loads(stats.read_text())['actors']==1
 panel.get_by_role('button',name='查询原定妆与九宫格任务',exact=True).click()
 expect(panel.get_by_alt_text('AI九宫格原图',exact=True)).to_be_visible(timeout=30000)
 expect(panel.get_by_text('已保存到主播库的四视图定妆照',exact=True)).to_be_visible()
 assert json.loads(stats.read_text())['actors']==1 and json.loads(stats.read_text())['grids']==1
 page.screenshot(path=str(Path('实片验收/功能对齐验收/主播自动定妆预算与复用.png')),full_page=True)
 browser.close()
 print('PASS combined presenter and grid budget, one consent, original actor receipt reload, sheet saved and grid continued')
