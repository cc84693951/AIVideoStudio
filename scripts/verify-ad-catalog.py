import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT'];out=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page(viewport={'width':1550,'height':1100})
    page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
    page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
    page.route('http://127.0.0.1:4310/**',lambda route:route.fulfill(json={'status':'ok','activationRequired':False}))
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto('http://127.0.0.1:1447/project/'+identity+'?lane=commerce&panel='+quote('项目资料'),wait_until='commit')
    library=page.locator('.studio:visible .ad-recipe-library');builtin=library.locator('.builtin-recipes');recommended=library.locator('.recommended-recipes')
    expect(builtin.locator('.recipe-card')).to_have_count(24,timeout=30000)
    assert all('无线耳机' in name for name in recommended.locator('.recipe-card>b').all_text_contents()),recommended.locator('.recipe-card>b').all_text_contents()
    first=builtin.locator('.recipe-card>b').first.inner_text()
    builtin.get_by_role('button',name='下一页',exact=True).click()
    expect(builtin.locator('.recipe-card>b').first).not_to_have_text(first)
    builtin.get_by_role('button',name='上一页',exact=True).click()
    expect(builtin.locator('.recipe-card>b').first).to_have_text(first)
    with page.expect_download() as pending:library.get_by_role('button',name='导出全部配方包',exact=True).click()
    pack=out/'all-recipes.json';pending.value.save_as(str(pack));data=json.loads(pack.read_text('utf8'))
    assert data['kind']=='clipforge-ad-template-pack' and len(data['templates'])==391
    assert pack.stat().st_size<2*1024*1024
    search=library.get_by_label('搜索制作配方',exact=True);search.fill('无线耳机')
    expect(builtin.locator('.recipe-card')).to_have_count(11)
    library.get_by_label('配方分组',exact=True).select_option('story')
    expect(builtin.locator('.recipe-card')).to_have_count(3)
    builtin.locator('.recipe-card').first.get_by_role('button',name='改配方',exact=True).click()
    editor=library.get_by_role('group',name='编辑制作配方',exact=True)
    editor.get_by_label('制作配方名称',exact=True).fill('无线耳机 · 我的验证配方')
    editor.get_by_label('编辑配方分组',exact=True).select_option('product_show')
    editor.get_by_label('编辑配方脚本风格',exact=True).select_option('comparison')
    editor.get_by_label('编辑配方视频形式',exact=True).select_option('product_closeup')
    editor.get_by_label('编辑配方画面光线',exact=True).select_option('cool')
    editor.get_by_text('分镜运镜',exact=True).click()
    editor.get_by_label('编辑配方运镜 hook',exact=True).select_option('macro')
    editor.get_by_label('编辑配方字幕样式',exact=True).select_option('minimal')
    editor.get_by_label('编辑配方配乐',exact=True).select_option('none')
    editor.get_by_label('编辑配方输出画质',exact=True).select_option('fast')
    editor.get_by_label('编辑配方商品卡',exact=True).check()
    editor.get_by_role('button',name='另存为我的配方',exact=True).click()
    own=library.locator('.my-recipes .recipe-card').filter(has_text='我的验证配方')
    expect(own).to_have_count(1)
    own.get_by_role('button',name='套用制作配方',exact=True).click()
    studio=page.locator('.studio:visible')
    with page.expect_response(lambda response:response.request.method=='POST' and '/v1/storage/project' in response.url):studio.get_by_role('button',name='保存项目',exact=True).click()
    snapshot=page.request.get(base+'/api/project/'+identity).json()['snapshot']
    assert snapshot['style']['quality']=='fast' and snapshot['style']['showProductCard'] is True
    assert snapshot['style']['captionPreset']=='clean_editorial' and snapshot['style']['bgmMood']=='none'
    assert snapshot['direction']['style']=='对比测评' and snapshot['direction']['videoMode']=='product'
    assert any(edit.get('camera',{}).get('presets')==['macro'] for edit in snapshot['edits'].values())
    page.reload(wait_until='commit')
    expect(library.locator('.my-recipes .recipe-card').filter(has_text='我的验证配方')).to_have_count(1)
    page.locator('.project-sidebar:visible').get_by_label('界面语言 / Interface language',exact=True).select_option('en')
    library.get_by_label('Search production recipes',exact=True).fill('wireless earbuds')
    expect(builtin.locator('.recipe-card')).to_have_count(11)
    assert all('Wireless earbuds' in name for name in builtin.locator('.recipe-card>b').all_text_contents())
    assert not errors,errors
    page.screenshot(path=str(out/'catalog-ui.png'),full_page=True)
    browser.close()
print('PASS catalog pagination, six-group search, contextual recommendation, full-pack download, recipe fork/apply/reload and English names')
