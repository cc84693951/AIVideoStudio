import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100})
    page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
    page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
    page.route('http://127.0.0.1:4310/**',lambda route:route.fulfill(json={'status':'ok','activationRequired':False}))
    page.goto('http://127.0.0.1:1447/project/'+identity+'/assets?lane=commerce',wait_until='commit')
    panel=page.locator('.director-workspace:visible .media-generation')
    expect(panel.get_by_label('媒体平台配置',exact=True)).to_be_visible(timeout=30000)
    panel.get_by_label('媒体平台配置',exact=True).select_option(os.environ['STUDIO_FIXTURE_CONNECTION'])
    panel.get_by_label('媒体生成类型',exact=True).select_option('video')
    panel.get_by_label('媒体生成模型ID',exact=True).fill('MiniMaxAI/MiniMax-H3')
    panel.get_by_label('媒体生成提示词',exact=True).fill('用尾帧完成一个连续环境镜头。')
    panel.get_by_label('媒体输入方式',exact=True).select_option('image-to-video')
    panel.get_by_label('生成尾帧',exact=True).fill('https://fixture.invalid/tail.png')
    panel.get_by_role('button',name='核对生成参数',exact=True).click()
    confirm=panel.locator('.generation-confirm')
    expect(confirm).to_contain_text('last_frame',timeout=30000)
    expect(confirm).not_to_contain_text('first_frame')
    expect(confirm).to_contain_text('"resolution": "768p"')
    expect(confirm).to_contain_text('"duration": 5')
    page.screenshot(path=str(Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])/'sf-tail-ui.png'),full_page=True)
    panel.get_by_role('button',name='取消本次生成',exact=True).click()
    browser.close()
print('PASS SiliconFlow last-frame-only UI preflight and current model defaults; no paid generation')
