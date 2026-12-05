import os
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE']
identity=os.environ['STUDIO_FIXTURE_PROJECT']
device=os.environ['STUDIO_FIXTURE_DEVICE']
gateway=os.environ['STUDIO_FIXTURE_GATEWAY']
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport={'width':1440,'height':1050})
 page.add_init_script('localStorage.setItem("studio-browser-device",'+__import__('json').dumps(device)+')')
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1]))
 page.route('http://127.0.0.1:4310/**',lambda route:route.continue_(url=gateway+route.request.url.split(':4310',1)[1]))
 for attempt in range(2):
  if attempt==0: page.goto('http://127.0.0.1:1447/project/'+identity+'/production?lane=commerce',wait_until='commit')
  else: page.reload(wait_until='commit')
  panel=page.locator('.ai-film-workspace:visible .storyboard-film-panel')
  expect(panel.get_by_label('AI整片画布ID',exact=True)).to_be_visible(timeout=30000)
  # Wait for the actual matching-device session restore; the API checks the signed token itself.
  page.wait_for_timeout(1800)
  panel.get_by_label('AI整片画布ID',exact=True).fill('fixture-ui-restore-'+str(attempt))
  panel.get_by_role('button',name='预览九宫格并试算积分',exact=True).click()
  expect(panel.locator('output[role=status]')).to_contain_text('九宫格真实积分已预估',timeout=30000)
  expect(panel.get_by_alt_text('AI九宫格原图',exact=True)).to_be_visible()
 # Global settings, initial setup and standalone Neo tools share the same signed session.
 page.goto('http://127.0.0.1:1447/settings',wait_until='commit')
 session=page.get_by_role('region',name='设备登录会话',exact=True)
 expect(session).to_contain_text('fixture-private-account',timeout=30000)
 model=page.get_by_label('快速脚本模型',exact=True);expect(model).to_be_visible(timeout=30000)
 model.fill('fixture-shared-session-model');page.get_by_role('button',name='保存设置',exact=True).click()
 expect(page.get_by_text('已保存模型设置',exact=True)).to_be_visible(timeout=30000)
 page.reload(wait_until='commit');expect(model).to_have_value('fixture-shared-session-model',timeout=30000)
 policy=page.get_by_role('region',name='正式生成与积分上限',exact=True)
 permit=policy.get_by_role('checkbox',name='允许NeoWoW正式扣费生成',exact=True)
 expect(permit).not_to_be_checked(timeout=30000);permit.check();policy.get_by_label('单次积分上限',exact=True).fill('300')
 expect(policy.get_by_role('button',name='保存正式生成设置',exact=True)).to_be_disabled()
 policy.get_by_role('checkbox',name='确认启用以上扣费设置，每次任务仍单独确认报价',exact=True).check();policy.get_by_role('button',name='保存正式生成设置',exact=True).click()
 expect(policy.get_by_role('status')).to_contain_text('不会自动提交任何任务',timeout=30000)
 page.reload(wait_until='commit');expect(permit).to_be_checked(timeout=30000);expect(policy.get_by_label('单次积分上限',exact=True)).to_have_value('300')
 permit.uncheck();policy.get_by_role('button',name='保存正式生成设置',exact=True).click();expect(policy.get_by_role('status')).to_contain_text('已保存',timeout=30000)

 page.get_by_role('button',name='打开首次配置',exact=True).click();dialog=page.get_by_role('dialog',name='首次配置',exact=True)
 dialog.get_by_text('连接脚本模型',exact=True).click();dialog.get_by_role('button',name='打开模型设置',exact=True).click()
 expect(dialog.get_by_label('快速脚本模型',exact=True)).to_have_value('fixture-shared-session-model',timeout=30000)
 dialog.get_by_role('button',name='稍后配置',exact=True).click()
 session.get_by_role('button',name='退出本机会话',exact=True).click();expect(session.get_by_label('设备激活码',exact=True)).to_be_visible(timeout=30000)
 expect(model).to_have_count(0)
 assert page.request.get(fixture+'/v1/auth/session?deviceFingerprint='+device).json()['session'] is None
 session.get_by_label('设备激活码',exact=True).fill(os.environ['STUDIO_FIXTURE_LICENSE']);session.get_by_role('button',name='激活设备',exact=True).click()
 expect(session).to_contain_text('fixture-private-account',timeout=30000);expect(model).to_have_value('fixture-shared-session-model',timeout=30000)
 assert page.request.get(fixture+'/v1/auth/session?deviceFingerprint='+device).json()['session']['accountId']=='fixture-private-account'
 page.goto('http://127.0.0.1:1447/neowow?projectId='+identity+'&lane=commerce',wait_until='commit')
 expect(page.locator('.tool-workspace:visible .neowow-canvas')).to_be_visible(timeout=30000)
 # A rejected signed session clears the encrypted cache and exposes sign-in on the same page.
 def reject_models(route):route.fulfill(status=401,content_type='application/json',body='{"error":"fixture session rejected"}')
 page.route('http://127.0.0.1:4310/v1/settings/models',reject_models)
 page.goto('http://127.0.0.1:1447/settings',wait_until='commit')
 expect(session.get_by_label('设备激活码',exact=True)).to_be_visible(timeout=30000)
 assert page.request.get(fixture+'/v1/auth/session?deviceFingerprint='+device).json()['session'] is None
 page.unroute('http://127.0.0.1:4310/v1/settings/models',reject_models)
 session.get_by_label('设备激活码',exact=True).fill(os.environ['STUDIO_FIXTURE_LICENSE']);session.get_by_role('button',name='激活设备',exact=True).click()
 expect(session).to_contain_text('fixture-private-account',timeout=30000);expect(model).to_have_value('fixture-shared-session-model',timeout=30000)
 page.goto('http://127.0.0.1:1447/settings',wait_until='commit');page.evaluate("localStorage.setItem('studio-interface-preferences','basic|en')");page.reload(wait_until='commit')
 expect(page.get_by_role('region',name='Device sign-in session',exact=True)).to_contain_text('fixture-private-account',timeout=30000)
 for width in [1550,980,700]:
  page.set_viewport_size({'width':width,'height':1050});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
 print('PASS global model settings save/reload, setup shared authentication, logout and activation without returning to a project')
 browser.close()
 print('PASS browser reload restores the signed device session and correct account without license re-entry or duplicate generation')
