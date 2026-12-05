import os,json,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];project=os.environ['STUDIO_FIXTURE_PROJECT'];directory=Path(os.environ['STUDIO_FIXTURE_DIRECTORY']);expected=json.loads((directory/'expected.json').read_text('utf8'))
with sync_playwright() as runtime:
 browser=runtime.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1100});errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('studio-interface-preferences','basic|zh')");page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]))
 page.goto('http://127.0.0.1:1447/project/'+project+'/export?lane=commerce',wait_until='commit');root=page.locator('.basic-workflow:visible')
 if not root.count():root=page.locator('.basic-workspace:visible')
 # Use the rendered download region independent of the surrounding workbench shell.
 downloads=page.locator('.basic-downloads:visible');expect(downloads).to_be_visible(timeout=60000);report=[]
 for label,key in [('下载视频','mp4Path'),('下载剪映草稿','zipArchivePath'),('下载字幕','subtitlePath')]:
  link=downloads.get_by_role('link',name=label,exact=True);assert 'download=1' in link.get_attribute('href')
  with page.expect_download(timeout=30000) as event:link.click()
  file=directory/(key+Path(expected[key]).suffix);event.value.save_as(str(file));data=file.read_bytes();original=Path(expected[key]).read_bytes();assert hashlib.sha256(data).hexdigest()==hashlib.sha256(original).hexdigest(),label
  report.append({'label':label,'file':str(file),'bytes':len(data),'suggestedFilename':event.value.suggested_filename})
 assert page.url.endswith('/export?lane=commerce');assert not errors,errors;page.screenshot(path=str(directory/'real-download-ui.png'),full_page=True)
 (directory/'browser-downloads.json').write_text(json.dumps({'passed':True,'downloads':report},ensure_ascii=False,indent=2),'utf8');browser.close();print('PASS actual cross-origin MP4, draft ZIP and subtitle downloads with unchanged SHA256 and no navigation')
