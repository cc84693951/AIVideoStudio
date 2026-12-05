import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT'];plan_id=os.environ['STUDIO_FIXTURE_PLAN'];stats=Path(os.environ['STUDIO_FIXTURE_STATS']);route='/api/project/'+identity+'/storyboard-grid'
def post(page,body):return page.request.post(fixture+route,data=body)
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1440,'height':1050})
 page.route('http://127.0.0.1:4320/**',lambda req:req.continue_(url=fixture+req.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+identity+'/production?lane=commerce',wait_until='commit');panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel');expect(panel.get_by_role('button',name='重新试算图片积分',exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role('button',name='重新试算图片积分',exact=True).click();expect(panel.get_by_role('status')).to_contain_text('图片积分已重新试算',timeout=30000)
 before=json.loads(stats.read_text())['dispatches']
 for quote in [None,os.environ['STUDIO_FIXTURE_OLD_IMAGE_QUOTE']]:
  body={'action':'confirm','planId':plan_id,'confirmed':True}
  if quote:body['quoteToken']=quote
  assert post(page,body).status==409
 assert json.loads(stats.read_text())['dispatches']==before
 panel.get_by_role('button',name='确认图片积分并生成九宫格',exact=True).click();expect(panel.get_by_role('button',name='查询原九宫格任务',exact=True)).to_be_visible(timeout=30000);panel.get_by_role('button',name='查询原九宫格任务',exact=True).click();expect(panel.get_by_alt_text('AI九宫格原图',exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role('button',name='裁切并采用全部关键帧',exact=True).click();expect(panel.get_by_role('button',name='生成口播并试算整片视频',exact=True)).to_be_visible(timeout=30000);panel.get_by_role('button',name='生成口播并试算整片视频',exact=True).click();expect(panel.get_by_role('region',name='本次整片视频报价',exact=True)).to_contain_text('600',timeout=30000)
 old_video=page.request.get(fixture+route).json()['plans'][0]['videoQuote']['token']
 panel.get_by_role('button',name='确认视频积分并生成整片',exact=True).click();expect(panel.get_by_role('status')).to_contain_text('最新积分或规格已变化',timeout=30000);assert json.loads(stats.read_text())['videos']==0
 panel.get_by_role('button',name='重新试算整片视频积分',exact=True).click();expect(panel.get_by_role('region',name='本次整片视频报价',exact=True)).to_contain_text('750',timeout=30000)
 for quote in [None,old_video]:
  body={'action':'video-confirm','planId':plan_id,'confirmed':True}
  if quote:body['quoteToken']=quote
  assert post(page,body).status==409
 panel.get_by_role('button',name='确认视频积分并生成整片',exact=True).click();expect(panel.get_by_role('button',name='查询原整片视频任务',exact=True)).to_be_visible(timeout=30000);assert json.loads(stats.read_text())['videos']==1
 expect(panel.get_by_role('button',name='生成口播并试算整片视频',exact=True)).to_have_count(0)
 page.screenshot(path=str(Path('实片验收/功能对齐验收/AI变价重新确认.png')),full_page=True);browser.close();print('PASS actual UI image quote renewal and video price re-confirmation; stale quote consent blocked')
