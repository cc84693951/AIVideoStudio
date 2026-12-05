import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT'];phase=os.environ['STUDIO_FIXTURE_PHASE'];stats=Path(os.environ['STUDIO_FIXTURE_STATS'])
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1440,'height':1050});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+identity+'/production?lane=commerce',wait_until='commit')
 panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel')
 try:expect(panel.get_by_label('AI整片画布ID',exact=True)).to_be_visible(timeout=45000)
 except Exception:
  print('UI phase',phase,'errors',errors,'body',page.locator('body').inner_text()[:5000],flush=True)
  page.screenshot(path=str(Path('实片验收/功能对齐验收/AI托管失败诊断.png')),full_page=True)
  raise
 expect(panel.get_by_role('checkbox',name='后台托管裁切、口播与成片导出',exact=True)).to_be_checked()
 if phase=='image':
  panel.get_by_label('AI整片画布ID',exact=True).fill('fixture-canvas');panel.get_by_role('button',name='预览九宫格并试算积分',exact=True).click()
  expect(panel.get_by_role('region',name='本次九宫格图片报价',exact=True)).to_contain_text('96',timeout=30000)
  assert json.loads(stats.read_text())['dispatches']==0
  panel.get_by_role('button',name='确认图片积分并生成九宫格',exact=True).click();expect(panel.get_by_role('button',name='查询原九宫格任务',exact=True)).to_be_visible(timeout=30000)
 elif phase=='video':
  quote=panel.get_by_role('region',name='本次整片视频报价',exact=True)
  for value in ['neo-video-2-0','720p','4s','全能参考','600','100000']:expect(quote).to_contain_text(value,timeout=30000)
  assert json.loads(stats.read_text())['videoDispatches']==0
  expect(panel.get_by_role('button',name='裁切并采用全部关键帧',exact=True)).to_have_count(0)
  panel.get_by_role('button',name='确认视频积分并生成整片',exact=True).click();expect(panel.get_by_role('button',name='查询原整片视频任务',exact=True)).to_be_visible(timeout=30000)
 elif phase=='done':
  expect(panel.locator('.storyboard-managed-status')).to_have_text('视频与剪映草稿已完成',timeout=30000)
  for width in [1550,980,700]:
   page.set_viewport_size({'width':width,'height':1050});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
  page.evaluate("localStorage.setItem('studio-interface-preferences','basic|en')");page.reload(wait_until='commit')
  expect(panel.locator('.storyboard-managed-status')).to_have_text('Video and Jianying draft are ready',timeout=30000)
  page.screenshot(path=str(Path('实片验收/功能对齐验收/AI后台托管完成.png')),full_page=True)
  panel.get_by_role('button',name='View the video and Jianying draft',exact=True).click();page.wait_for_url('**/export?lane=commerce',timeout=30000)
  expect(page.locator('.basic-workflow:visible').get_by_role('link',name='Download video',exact=True)).to_be_visible(timeout=30000)
  expect(page.locator('.basic-workflow:visible').get_by_role('link',name='Download Jianying draft',exact=True)).to_be_visible()
 assert not errors,errors
 browser.close();print('PASS managed AI browser phase '+phase+' and leave page')
