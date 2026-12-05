import os,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
fixture=os.environ["STUDIO_FIXTURE_BASE"];identity=os.environ["STUDIO_FIXTURE_PROJECT"];report={}
with sync_playwright() as p:
 browser=p.chromium.launch(channel="msedge",headless=True);page=browser.new_page(viewport={"width":1550,"height":1100});page.add_init_script("localStorage.setItem('studio-interface-preferences','director|en')")
 page.route("http://127.0.0.1:4320/**",lambda route:route.continue_(url=fixture+route.request.url.split(":4320",1)[1]))
 def collect(key):
  page.wait_for_timeout(450)
  data=page.evaluate("""()=>[...document.querySelectorAll('h1,h2,h3,button,summary,label,th')].filter(el=>el.getClientRects().length).map(el=>{const node=el.cloneNode(true);node.querySelectorAll('input,select,textarea,video,img').forEach(child=>child.remove());return {tag:el.tagName,text:node.textContent.trim().replace(/\\s+/g,' ')};}).filter(item=>/[\u3400-\u9fff]/.test(item.text))""")
  options=page.evaluate("""()=>[...document.querySelectorAll('select')].filter(el=>el.getClientRects().length && el.getAttribute('aria-label')!=='界面语言 / Interface language').flatMap(el=>[...el.options].map(option=>({tag:'OPTION',text:option.label}))).filter(item=>/[\u3400-\u9fff]/.test(item.text))""")
  report[key]=list({entry['text']:entry for entry in data+options}.values())
 for route in ["/","/start","/projects","/project/new","/project/topic","/project/clone","/products","/presenters","/examples/showcase","/settings","/batch","/media-lab","/neowow","/schedule"]:
  page.goto("http://127.0.0.1:1447"+route,wait_until="commit");collect(route)
 page.goto("http://127.0.0.1:1447/project/"+identity+"/assets?lane=commerce",wait_until="commit");page.locator(".director-workspace:visible .rail button").first.wait_for(timeout=30000)
 for index in range(15):
  if page.locator(".director-workspace:visible .rail").count()==0:page.goto("http://127.0.0.1:1447/project/"+identity+"?lane=commerce&panel="+__import__("urllib.parse",fromlist=["quote"]).quote("分镜"),wait_until="commit")
  page.locator(".director-workspace:visible .rail button").nth(index).click();collect("tool-"+str(index))
 browser.close()
Path("实片验收/功能对齐验收/英文界面剩余文案检查.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),"utf8")
unique=list(dict.fromkeys(item['text'] for entries in report.values() for item in entries));print(json.dumps(unique,ensure_ascii=False,indent=2))
