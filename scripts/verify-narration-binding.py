import json, os
from urllib.parse import quote
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ['STUDIO_FIXTURE_BASE']
identity = os.environ['STUDIO_FIXTURE_PROJECT']
with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1500, 'height': 1000})
    page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
    page.route('http://127.0.0.1:4320/**', lambda route: route.continue_(url=base + route.request.url.split(':4320', 1)[1]))
    page.route('http://127.0.0.1:4310/**', lambda route: route.fulfill(json={'status':'ok','activationRequired':False}))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:1447/project/'+identity+'/assets?lane=commerce', wait_until='commit')
    studio = page.locator('.studio:visible')
    expect(studio.get_by_label('口播与字幕', exact=True)).to_be_visible(timeout=30000)
    studio.get_by_label('口播与字幕', exact=True).fill('欢迎体验全新的语音内容。')
    expect(studio.get_by_text('口播或时长已修改，合成时将重新配音并对齐字幕。', exact=True)).to_be_visible()
    with page.expect_response(lambda response: response.request.method=='POST' and '/v1/storage/project' in response.url):
        studio.get_by_role('button', name='保存项目', exact=True).click()
    page.reload(wait_until='commit')
    expect(studio.get_by_label('口播与字幕', exact=True)).to_have_value('欢迎体验全新的语音内容。')
    expect(studio.get_by_text('口播或时长已修改，合成时将重新配音并对齐字幕。', exact=True)).to_be_visible()
    assert not errors, errors
    page.screenshot(path=str(Path('实片验收/功能对齐验收/修改台词后配音更新界面.png')), full_page=True)
    browser.close()
print('PASS narration edit, regeneration notice, save and reload in real UI')
