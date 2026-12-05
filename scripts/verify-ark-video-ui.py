import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100})
    page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
    page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
    page.route('http://127.0.0.1:4310/**',lambda route:route.fulfill(json={'status':'ok','activationRequired':False}))
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto('http://127.0.0.1:1447/project/'+identity+'/assets?lane=commerce',wait_until='commit')
    panel=page.locator('.director-workspace:visible .media-generation')
    expect(panel.get_by_label('媒体平台配置',exact=True)).to_be_visible(timeout=30000)
    panel.get_by_label('媒体平台配置',exact=True).select_option(os.environ['STUDIO_FIXTURE_CONNECTION'])
    panel.get_by_label('媒体生成类型',exact=True).select_option('video')
    panel.get_by_label('媒体生成模型ID',exact=True).fill('doubao-seedance-2-5-fixture')
    panel.get_by_label('媒体生成提示词',exact=True).fill('根据音频节奏生成环境画面，无人声，口播经TTS后制。')
    panel.get_by_text('多参考素材',exact=True).click()
    panel.get_by_label('媒体参考音频',exact=True).fill('https://fixture.invalid/audio.wav')
    panel.get_by_label('媒体平台Input参数',exact=True).fill('{"duration":5,"resolution":"720P"}')
    panel.get_by_role('button',name='核对生成参数',exact=True).click()
    confirm=panel.locator('.generation-confirm')
    expect(confirm).to_contain_text('reference_audio',timeout=30000)
    expect(confirm).to_contain_text('"resolution": "720p"')
    panel.get_by_role('button',name='取消本次生成',exact=True).click()
    # One item in the multi-reference box is a reference image, not a first frame.
    panel.get_by_label('媒体多参考图片',exact=True).fill('https://fixture.invalid/actor.png')
    panel.get_by_role('button',name='核对生成参数',exact=True).click()
    expect(confirm).to_contain_text('reference_image',timeout=30000)
    expect(confirm).to_contain_text('reference_audio')
    expect(confirm).not_to_contain_text('first_frame')
    panel.get_by_role('button',name='取消本次生成',exact=True).click()
    page.locator('.project-sidebar:visible').get_by_label('界面语言 / Interface language',exact=True).select_option('en')
    expect(panel.get_by_label('Media reference audio',exact=True)).to_have_value('https://fixture.invalid/audio.wav')
    assert 'Audio reference' in panel.get_by_label('Media input mode',exact=True).inner_text()
    assert not errors,errors
    page.screenshot(path=str(Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])/'ark-input-ui.png'),full_page=True)
    browser.close()
print('PASS audio-only and single-image plus audio preflight, actual roles and normalized resolution; no generation confirmation')
