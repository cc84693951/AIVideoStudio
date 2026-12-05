import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=os.environ['STUDIO_FIXTURE_BASE'];gateway=os.environ['STUDIO_FIXTURE_GATEWAY'];models=os.environ['STUDIO_FIXTURE_MODELS'];labels=json.loads(Path('packages/desktop-app/src/ui.en.json').read_text('utf8'))
expected={'本机模型网关':'http://127.0.0.1:3000/v1','Atlas Cloud':'https://api.atlascloud.ai/v1','OpenRouter':'https://openrouter.ai/api/v1','DeepSeek':'https://api.deepseek.com','Kimi':'https://api.moonshot.cn/v1','智谱 GLM':'https://open.bigmodel.cn/api/paas/v4','MiniMax':'https://api.minimax.chat/v1','豆包（火山方舟）':'https://ark.cn-beijing.volces.com/api/v3','OpenAI':'https://api.openai.com/v1','Ollama 本地':'http://127.0.0.1:11434/v1','Pollinations':'https://gen.pollinations.ai/v1'}
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True);page=browser.new_page(viewport={'width':1550,'height':1050});errors=[];page.on('pageerror',lambda error:errors.append(str(error)));page.route('http://127.0.0.1:4320/**',lambda route:route.continue_(url=base+route.request.url.split(':4320',1)[1]));page.route('http://127.0.0.1:4310/**',lambda route:route.continue_(url=gateway+route.request.url.split(':4310',1)[1]));page.goto('http://127.0.0.1:1447/settings',wait_until='commit')
 panel=page.get_by_role('heading',name='脚本模型设置',exact=True).locator('..');preset=panel.get_by_label('服务预设',exact=True);expect(preset).to_be_visible(timeout=30000)
 for name,url in expected.items():
  preset.select_option(name);expect(panel.get_by_label('接口地址',exact=True)).to_have_value(url)
 panel.get_by_label('API 密钥',exact=True).fill('fixture-discarded-key');preset.select_option('Atlas Cloud');expect(panel.get_by_label('API 密钥',exact=True)).to_have_value('')
 panel.get_by_label('接口地址',exact=True).fill('https://api.atlascloud.ai/api/v1');panel.get_by_label('API 密钥',exact=True).fill('fixture-ui-key');panel.get_by_role('button',name='保存设置',exact=True).click();expect(panel.get_by_role('status')).to_contain_text('已保存模型设置',timeout=30000);expect(panel.get_by_label('接口地址',exact=True)).to_have_value('https://api.atlascloud.ai/v1');page.reload(wait_until='commit');expect(panel.get_by_label('接口地址',exact=True)).to_have_value('https://api.atlascloud.ai/v1',timeout=30000);expect(panel.get_by_label('API 密钥',exact=True)).to_have_attribute('placeholder','已保存密钥，留空继续使用')
 panel.get_by_label('接口地址',exact=True).fill(models);panel.get_by_label('API 密钥',exact=True).fill('fixture-ui-key');panel.get_by_role('button',name='保存并测试连接',exact=True).click();expect(panel.get_by_role('status')).to_contain_text('连接成功',timeout=30000)
 page.locator('.library-workspace:visible').get_by_label('界面语言 / Interface language',exact=True).select_option('en');page.reload(wait_until='commit');panel=page.get_by_role('heading',name=labels['脚本模型设置'],exact=True).locator('..');preset=panel.get_by_label(labels['服务预设'],exact=True);expect(preset).to_be_visible(timeout=30000)
 for name in ['智谱 GLM','豆包（火山方舟）','Ollama 本地','Pollinations']:
  preset.select_option(name);expect(panel.get_by_label(labels['接口地址'],exact=True)).to_have_value(expected[name])
 page.screenshot(path='实片验收/功能对齐验收/脚本服务完整预设与加密设置.png',full_page=True);assert not errors,errors;browser.close();print('PASS all presets, actual encrypted settings save/reload, controlled models and English option values')
