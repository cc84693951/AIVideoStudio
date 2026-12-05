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
    panel.get_by_label('媒体生成模型ID',exact=True).fill('Qwen/Qwen-Image-Edit-2509')
    panel.get_by_label('媒体生成提示词',exact=True).fill('保持三个参考对象的外观，组合成同一个画面。')
    panel.get_by_text('多参考素材',exact=True).click()
    panel.get_by_label('媒体多参考图片',exact=True).fill('https://fixture.invalid/a.png\nhttps://fixture.invalid/b.png\nhttps://fixture.invalid/c.png')
    panel.get_by_role('button',name='核对生成参数',exact=True).click()
    confirm=panel.locator('.generation-confirm')
    expect(confirm).to_contain_text('"image":',timeout=30000)
    expect(confirm).to_contain_text('"image2":')
    expect(confirm).to_contain_text('"image3":')
    expect(confirm).not_to_contain_text('image_size')
    page.screenshot(path=str(Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])/'sf-image-ui.png'),full_page=True)
    panel.get_by_role('button',name='取消本次生成',exact=True).click();browser.close()
print('PASS three-reference SiliconFlow image-edit UI preflight; no generation confirmation')
