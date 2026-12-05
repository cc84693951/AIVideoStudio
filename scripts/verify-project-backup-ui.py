import os,json,zipfile
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];identity=os.environ['STUDIO_FIXTURE_PROJECT'];out=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')")
 page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+identity+'?lane=commerce&panel='+quote('项目资料'),wait_until='commit')
 section=page.locator('.studio:visible section').filter(has=page.get_by_role('heading',name='工程备份',exact=True))
 section.get_by_role('button',name='备份工程与全部素材',exact=True).click()
 link=section.get_by_role('link',name='下载完整工程备份',exact=False);expect(link).to_be_visible(timeout=90000)
 with page.expect_download(timeout=30000) as pending:link.click()
 archive=out/'browser-backup.studio.zip';pending.value.save_as(str(archive))
 with zipfile.ZipFile(archive) as z:
  manifest=json.loads(z.read('manifest.json'));assert manifest['version']==2 and len(manifest['assets'])>=3;assert z.testzip() is None
 page.once('dialog',lambda dialog:dialog.accept());section.locator('input[type=file]').set_input_files(str(archive))
 expect(section.get_by_role('status')).to_have_text('已恢复工程与素材，点击保存项目即可保存在本机',timeout=90000)
 with page.expect_download() as pending:section.get_by_role('button',name='导出工程备份（仅 JSON）',exact=True).click()
 legacy=out/'legacy.studio.json';pending.value.save_as(str(legacy));doc=json.loads(legacy.read_text('utf8'));assert doc['version']==1
 page.once('dialog',lambda dialog:dialog.accept());section.locator('input[type=file]').set_input_files(str(legacy));expect(section.get_by_role('status')).to_have_text('已恢复备份，点击保存项目即可保存在本机')
 page.screenshot(path=str(out/'backup-ui.png'),full_page=True)
 page.get_by_role('combobox',name='界面语言 / Interface language').select_option('en')
 expect(page.get_by_role('button',name='Back up project and all media',exact=True)).to_be_visible(timeout=30000)
 assert not errors,errors;browser.close();print('PASS actual browser ZIP download/restore, legacy JSON compatibility and English backup controls')
