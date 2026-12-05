import os
from urllib.parse import quote
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base=os.environ['STUDIO_FIXTURE_BASE']; identity=os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page(viewport={'width':1500,'height':1100})
    page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
    page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
    page.route('http://127.0.0.1:4310/**',lambda route:route.fulfill(json={'status':'ok','activationRequired':False}))
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto('http://127.0.0.1:1447/project/'+identity+'?lane=commerce&panel='+quote('导出记录'),wait_until='commit')
    studio=page.locator('.studio:visible');slider=studio.get_by_label('素材原声音量',exact=True)
    expect(slider).to_be_visible(timeout=30000)
    expect(slider).to_have_value('0')
    slider.focus();slider.press('Home')
    for _ in range(35):slider.press('ArrowRight')
    expect(slider).to_have_value('0.35')
    with page.expect_response(lambda response:response.request.method=='POST' and '/v1/storage/project' in response.url):
        studio.get_by_role('button',name='保存项目',exact=True).click()
    page.reload(wait_until='commit')
    expect(slider).to_have_value('0.35')
    assert page.request.get(base+'/api/project/'+identity).json()['snapshot']['style']['sourceAudioVolume']==.35
    assert not errors,errors
    page.screenshot(path=str(Path('实片验收/功能对齐验收/素材原声独立混音界面.png')),full_page=True)
    browser.close()
print('PASS source-audio UI default mute, exact volume, save and reload')
