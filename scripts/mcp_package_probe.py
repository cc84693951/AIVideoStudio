"""Exercise the installed MCP entry point over its real stdio transport."""
from pathlib import Path
import json,os,subprocess

def probe_package_mcp(payload,environment,expected_project=None):
 payload=Path(payload)
 env={**environment,'STUDIO_BUNDLED_RUNTIME':str(payload/'runtime'),'STUDIO_MEDIA_MODULES':str(payload/'python')}
 requests=[
  {'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':'2024-11-05','capabilities':{},'clientInfo':{'name':'studio-package-verifier','version':'1.0'}}},
  {'jsonrpc':'2.0','method':'notifications/initialized'},
  {'jsonrpc':'2.0','id':2,'method':'tools/list','params':{}},
  {'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'clipforge_list_projects','arguments':{}}},
 ]
 node=payload/('node.exe' if os.name=='nt' else 'node')
 result=subprocess.run([str(node),'--preserve-symlinks-main',str(payload/'mcp.mjs')],input='\n'.join(json.dumps(r) for r in requests)+'\n',env=env,capture_output=True,text=True,encoding='utf-8',timeout=90,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
 if result.returncode:raise RuntimeError('Packaged MCP failed: '+result.stderr[-2000:])
 replies={item['id']:item for line in result.stdout.splitlines() if line.strip() for item in [json.loads(line)]}
 for identity in [1,2,3]:
  if identity not in replies or 'error' in replies[identity]:raise RuntimeError('Packaged MCP response failed: '+json.dumps(replies.get(identity)))
 assert replies[1]['result']['serverInfo']['name']=='ai-video-studio-mcp'
 tools=replies[2]['result']['tools'];names={tool['name'] for tool in tools}
 assert {'clipforge_list_projects','platform_render_mp4'}.issubset(names)
 projects=json.loads(replies[3]['result']['content'][0]['text']);assert isinstance(projects,list)
 if expected_project is not None:assert expected_project in json.dumps(projects,ensure_ascii=False)
 return {'passed':True,'initialize':True,'toolCount':len(tools),'nativeProjectList':True,'projects':len(projects)}
