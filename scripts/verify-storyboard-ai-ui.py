import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE']
identity=os.environ['STUDIO_FIXTURE_PROJECT']
stats=Path(os.environ['STUDIO_FIXTURE_STATS'])
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport={'width':1440,'height':1050})
 errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1]))
 url='http://127.0.0.1:1447/project/'+identity+'/production?lane=commerce'
 page.goto(url,wait_until='commit')
 panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel')
 expect(panel.get_by_label('AI整片画布ID',exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role('checkbox',name='后台托管裁切、口播与成片导出',exact=True).uncheck()
 panel.get_by_label('AI整片画布ID',exact=True).fill('fixture-canvas')
 panel.get_by_role('button',name='预览九宫格并试算积分',exact=True).click()
 expect(panel.get_by_role('region',name='本次九宫格图片报价',exact=True)).to_contain_text('96',timeout=30000)
 assert json.loads(stats.read_text())['dispatches']==0
 panel.get_by_role('button',name='确认图片积分并生成九宫格',exact=True).click()
 panel.get_by_role('button',name='查询原九宫格任务',exact=True).click()
 expect(panel.get_by_alt_text('AI九宫格原图',exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role('button',name='裁切并采用全部关键帧',exact=True).click()
 expect(panel.locator('.storyboard-frame-grid img')).to_have_count(2,timeout=30000)
 panel.get_by_role('button',name='生成口播并试算整片视频',exact=True).click()
 quote=panel.get_by_role('region',name='本次整片视频报价',exact=True)
 expect(quote).to_contain_text('600',timeout=30000)
 expect(quote).to_contain_text('720p')
 expect(quote).to_contain_text('4s')
 expect(quote).to_contain_text('100000')
 assert json.loads(stats.read_text())['dispatches']==1
 page.screenshot(path=str(Path('实片验收/功能对齐验收/AI整片实际报价确认.png')),full_page=True)
 Path(os.environ['STUDIO_FIXTURE_MARKER']).write_text('quoted','utf8')
 for _ in range(200):
  if Path(os.environ['STUDIO_FIXTURE_CONTINUE']).exists():break
  page.wait_for_timeout(100)
 else:raise AssertionError('reference hash guard test did not finish')
 panel.get_by_role('button',name='确认视频积分并生成整片',exact=True).click()
 expect(panel.get_by_role('button',name='查询原整片视频任务',exact=True)).to_be_visible(timeout=30000)
 page.reload(wait_until='commit')
 panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel')
 expect(panel.get_by_role('button',name='查询原整片视频任务',exact=True)).to_be_visible(timeout=30000)
 panel.get_by_role('button',name='查询原整片视频任务',exact=True).click()
 expect(panel.locator('video')).to_be_visible(timeout=30000)
 panel.get_by_role('button',name='合成TTS字幕与剪映草稿',exact=True).click()
 page.wait_for_url('**/export?lane=commerce',timeout=60000)
 basic=page.locator('.basic-workflow:visible')
 expect(basic.get_by_role('link',name='下载视频',exact=True)).to_be_visible(timeout=150000)
 expect(basic.get_by_role('link',name='下载剪映草稿',exact=True)).to_be_visible()
 video=basic.locator('.basic-result>video')
 video.evaluate('video=>video.play()')
 page.wait_for_function("document.querySelector('.basic-result>video').currentTime>.1")
 basic.get_by_role('button',name='导演模式',exact=True).click()
 page.goto('http://127.0.0.1:1447/project/'+identity+'/assets?lane=commerce',wait_until='commit')
 monitor=page.locator('.director-workspace:visible .monitor-video')
 expect(monitor).to_be_visible(timeout=30000)
 slider=page.locator('.director-workspace:visible').get_by_role('slider',name='时间线定位',exact=True)
 slider.press('End')
 page.wait_for_function("document.querySelector('.director-workspace .monitor-video').currentTime>3")
 bounds=monitor.bounding_box()
 frame=page.locator('.director-workspace:visible .frame').bounding_box()
 assert bounds['width']>=frame['width']*.98 and bounds['height']>=frame['height']*.98
 slider.press('Home')
 page.locator('.director-workspace:visible').get_by_role('button',name='播放分镜',exact=True).click()
 page.wait_for_function("document.querySelector('.director-workspace .monitor-video').currentTime>.2")
 page.locator('.director-workspace:visible').get_by_role('button',name='暂停',exact=True).click()
 assert not errors,errors
 browser.close()
 print('PASS director preview plays the real full-frame video and seeks to the selected segment offset')
 print('PASS AI grid and full-video quotes shown before each confirmation, original task survives reload and final MP4/draft play')
