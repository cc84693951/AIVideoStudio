import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=os.environ['STUDIO_FIXTURE_BASE'];gateway=os.environ['STUDIO_FIXTURE_GATEWAY'];device=os.environ['STUDIO_FIXTURE_DEVICE'];phase=os.environ['STUDIO_FIXTURE_PHASE']
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1440,'height':1050});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script('localStorage.setItem("studio-browser-device",'+json.dumps(device)+')')
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=fixture+route.request.url.split(':4320',1)[1],headers={**route.request.headers,'X-Studio-Local-Auth':os.environ['STUDIO_LOCAL_AUTH_CAPABILITY']}))
 page.route('http://127.0.0.1:4310/**',lambda route:route.continue_(url=gateway+route.request.url.split(':4310',1)[1]))
 page.goto('http://127.0.0.1:1447/settings',wait_until='commit')
 session=page.get_by_role('region',name='设备登录会话',exact=True);policy=page.get_by_role('region',name='正式生成与积分上限',exact=True)
 if phase=='enable':
  expect(session.get_by_role('button',name='启用本机设备鉴权',exact=True)).to_be_visible(timeout=30000)
  expect(policy.get_by_role('checkbox',name='允许NeoWoW正式扣费生成',exact=True)).to_be_disabled(timeout=30000)
  session.get_by_role('button',name='启用本机设备鉴权',exact=True).click();expect(session).to_contain_text('acc_demo_001',timeout=30000)
  permit=policy.get_by_role('checkbox',name='允许NeoWoW正式扣费生成',exact=True);expect(permit).to_be_enabled(timeout=30000);expect(permit).not_to_be_checked()
  permit.check();policy.get_by_label('单次积分上限',exact=True).fill('300');expect(policy.get_by_role('button',name='保存正式生成设置',exact=True)).to_be_disabled()
  policy.get_by_role('checkbox',name='确认启用以上扣费设置，每次任务仍单独确认报价',exact=True).check();policy.get_by_role('button',name='保存正式生成设置',exact=True).click();expect(policy.get_by_role('status')).to_contain_text('不会自动提交任何任务',timeout=30000)
  page.reload(wait_until='commit');expect(permit).to_be_checked(timeout=30000);expect(policy.get_by_label('单次积分上限',exact=True)).to_have_value('300')
  permit.uncheck();policy.get_by_role('button',name='保存正式生成设置',exact=True).click();expect(policy.get_by_role('status')).to_contain_text('已保存',timeout=30000)
 else:
  expect(session).to_contain_text('acc_demo_001',timeout=30000);expect(policy.get_by_role('checkbox',name='允许NeoWoW正式扣费生成',exact=True)).not_to_be_checked(timeout=30000)
  expect(policy.get_by_label('单次积分上限',exact=True)).to_have_value('300')
 session.get_by_role('button',name='退出本机会话',exact=True).click();expect(session.get_by_role('button',name='恢复本机设备登录',exact=True)).to_be_visible(timeout=30000)
 page.reload(wait_until='commit');expect(session.get_by_role('button',name='恢复本机设备登录',exact=True)).to_be_visible(timeout=30000)
 assert page.request.get(fixture+'/v1/auth/session?deviceFingerprint='+device,headers={'X-Studio-Local-Auth':os.environ['STUDIO_LOCAL_AUTH_CAPABILITY']}).json()['session'] is None
 session.get_by_role('button',name='恢复本机设备登录',exact=True).click();expect(session).to_contain_text('acc_demo_001',timeout=30000)
 if phase=='restart':
  page.evaluate("localStorage.setItem('studio-interface-preferences','basic|en')");page.reload(wait_until='commit')
  expect(page.get_by_role('region',name='Device sign-in session',exact=True)).to_contain_text('acc_demo_001',timeout=30000)
  for width in [1550,980,700]:
   page.set_viewport_size({'width':width,'height':1050});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
  page.screenshot(path=str(Path('实片验收/功能对齐验收/本机设备鉴权与扣费设置.png')),full_page=True)
 assert not errors,errors
 browser.close();print('PASS local device browser '+phase+', separate paid acknowledgement and explicit session restore')
