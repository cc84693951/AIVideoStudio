import os,json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')");page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]));page.goto('http://127.0.0.1:1447/project/'+project+'?lane=commerce&panel='+quote('素材与音轨'),wait_until='commit')
 shell=page.locator('.director-workspace:visible');expect(shell.get_by_role('button',name='保存项目',exact=True)).to_be_enabled(timeout=60000);stock=shell.get_by_role('region',name='免费素材检索',exact=True);settings=stock.locator('details').filter(has=page.get_by_text('素材源密钥设置',exact=True));settings.get_by_text('素材源密钥设置',exact=True).click()
 providers=['pixabay','pexels','coverr','jamendo','freesound']
 for provider in providers:
  settings.get_by_label('素材服务',exact=True).select_option(provider);settings.locator('input[type=password]').fill('fixture-'+provider);settings.get_by_role('button',name='保存密钥',exact=True).click();expect(settings.get_by_text('已保存素材源配置',exact=True)).to_be_visible(timeout=30000);expect(settings.locator('input[type=password]')).to_have_value('');expect(settings.get_by_label('素材服务',exact=True).locator('option:checked')).to_contain_text('已配置')
 page.reload(wait_until='commit');stock=shell.get_by_role('region',name='免费素材检索',exact=True);settings=stock.locator('details').filter(has=page.get_by_text('素材源密钥设置',exact=True));settings.get_by_text('素材源密钥设置',exact=True).click();expect(settings.get_by_label('素材服务',exact=True).locator('option')).to_have_count(5,timeout=30000)
 for provider in providers:
  expect(settings.get_by_label('素材服务',exact=True).locator('option[value="'+provider+'"]').first).to_contain_text('已配置',timeout=30000)
  stock.get_by_label('来源',exact=True).select_option(provider);stock.get_by_label('类型',exact=True).select_option('audio' if provider in ['jamendo','freesound'] else 'video');stock.get_by_label('素材关键词',exact=True).fill('fixture');stock.get_by_role('button',name='搜索素材',exact=True).click();expect(stock.get_by_text('请选择素材，作者与授权信息会随下载保存',exact=True)).to_be_visible(timeout=30000)
  choice='用作背景音乐' if provider in ['jamendo','freesound'] else '用于当前镜头';stock.get_by_role('button',name=choice,exact=True).click();expect(stock.get_by_text('已下载并应用素材',exact=True)).to_be_visible(timeout=90000);shell.get_by_role('button',name='保存项目',exact=True).click()
  for attempt in range(100):
   saved=page.request.get(base+'/api/project/'+project).json();snapshot=saved['snapshot'];candidate=snapshot.get('stems',{}).get('bgmFilePath') if provider in ['jamendo','freesound'] else next((v.get('visualAssetPath') for v in snapshot['edits'].values() if v.get('visualAssetPath')),None)
   credit={}
   if candidate:
    try:credit=json.loads((Path(candidate).parent/'attribution.json').read_text('utf8'))
    except (OSError,ValueError):pass
   if credit.get('provider')==provider:break
   page.wait_for_timeout(100)
  assert candidate and credit.get('provider')==provider
 page.screenshot(path=str(directory/'five-stock-services-ui.png'),full_page=True);assert not errors,errors;browser.close();print('PASS five stock keys save/reload, source/type selection, actual media download/adoption and project save')
