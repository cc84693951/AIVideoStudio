import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];out=Path(os.environ['STUDIO_FIXTURE_DIRECTORY'])
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);context=browser.new_context(permissions=['clipboard-read','clipboard-write']);page=context.new_page()
 page.add_init_script("localStorage.setItem('studio-interface-preferences','director|zh')");page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/settings',wait_until='commit');section=page.locator('section').filter(has=page.get_by_role('heading',name='全部数据备份与恢复',exact=True));expect(section).to_be_visible(timeout=30000)
 section.get_by_label('完整备份目录',exact=True).fill(str(out/'我的全量备份'))
 section.get_by_role('button',name='复制全量备份命令',exact=True).click();expect(section.get_by_role('status')).to_contain_text('命令已复制')
 backup=page.evaluate('navigator.clipboard.readText()');assert ' backup --state ' in backup and ' --outputs ' in backup and ' --gateway ' in backup and ' --destination ' in backup
 section.get_by_role('button',name='复制恢复命令',exact=True).click();restore=page.evaluate('navigator.clipboard.readText()');assert ' restore --state ' in restore and ' --bundle ' in restore
 (out/'data-backup-commands.json').write_text(json.dumps({'passed':True,'backup':backup,'restore':restore},ensure_ascii=False,indent=2),'utf8');browser.close();print('PASS full-data settings paths and actual clipboard backup/restore commands')
