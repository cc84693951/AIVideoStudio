"""Assemble the Windows runtime from pinned, verified archives and wheels."""
from pathlib import Path
from datetime import datetime,timezone
import argparse,base64,hashlib,json,os,shutil,ssl,subprocess,sys,time,urllib.request,zipfile

project=Path(__file__).resolve().parent.parent
root=project/'.portable-runtime'
lock=json.loads((project/'scripts/runtime-lock.json').read_text(encoding='utf-8'))
arguments=argparse.ArgumentParser()
arguments.add_argument('--download',action='store_true',help='Download missing pinned files')
arguments.add_argument('--model-cache',type=Path)
args=arguments.parse_args()
root.mkdir(parents=True,exist_ok=True)

def digest(file):
 value=hashlib.sha256()
 with file.open('rb') as source:
  for block in iter(lambda:source.read(4*1024*1024),b''):value.update(block)
 return value.hexdigest()

def fetch(url,file,expected):
 if file.is_file() and digest(file)==expected:return
 if not args.download:raise RuntimeError('Missing or invalid pinned cache: '+str(file))
 file.parent.mkdir(parents=True,exist_ok=True)
 partial=file.with_name(file.name+'.part')
 for attempt in range(3):
  try:
   offset=partial.stat().st_size if partial.exists() else 0
   headers={'User-Agent':'Studio-runtime-packager'}
   if offset:headers['Range']='bytes='+str(offset)+'-'
   with urllib.request.urlopen(urllib.request.Request(url,headers=headers),context=ssl.create_default_context(),timeout=60) as response:
    append=bool(offset and response.status==206)
    if append and not response.headers.get('Content-Range','').startswith('bytes '+str(offset)+'-'):raise RuntimeError('Invalid download range')
    with partial.open('ab' if append else 'wb') as output:shutil.copyfileobj(response,output,1024*1024)
   if digest(partial)!=expected:raise RuntimeError('Pinned SHA256 mismatch: '+file.name)
   os.replace(partial,file);return
  except Exception:
   if attempt==2:raise
   time.sleep(1)

def extract(archive,directory,strip=False):
 destination=directory.resolve();destination.mkdir(parents=True,exist_ok=True)
 with zipfile.ZipFile(archive) as entries:
  if entries.testzip() is not None:raise RuntimeError('Archive CRC check failed')
  for entry in entries.infolist():
   parts=Path(entry.filename).parts[1:] if strip else Path(entry.filename).parts
   if not parts:continue
   if strip and parts[0] not in ['bin','doc','presets','LICENSE.txt']:continue
   target=(destination/Path(*parts)).resolve()
   if not target.is_relative_to(destination):raise RuntimeError('Archive path escaped runtime')
   if entry.is_dir():target.mkdir(parents=True,exist_ok=True);continue
   target.parent.mkdir(parents=True,exist_ok=True)
   with entries.open(entry) as source,target.open('wb') as output:shutil.copyfileobj(source,output)

archives=[]
for archive in lock['archives']:
 file=root/'downloads'/archive['name'];accepted=[archive['sha256']]+archive.get('acceptedCacheSha256',[])
 if not file.is_file() or digest(file) not in accepted:fetch(archive['url'],file,archive['sha256'])
 extract(file,root/archive['target'],archive['target']=='ffmpeg')
 archives.append({**archive,'usedSha256':digest(file)})
(root/'python/python313._pth').write_text('python313.zip\n.\nLib/site-packages\n../../python\nimport site\n',encoding='utf-8')

wheel_directory=root/'wheels';wheel_directory.mkdir(exist_ok=True)
for wheel in lock['wheels']:fetch(wheel['url'],wheel_directory/wheel['file'],wheel['sha256'])
subprocess.run([sys.executable,'-m','pip','install','--no-index','--find-links',str(wheel_directory),'--require-hashes','--no-compile','--upgrade','--target',str(root/'python/Lib/site-packages'),'--python-version',lock['pythonTag'],'--platform','win_amd64','--only-binary=:all:','-r',str(project/'scripts/runtime-requirements.txt')],check=True)
(root/'python/wheel-inventory.json').write_text(json.dumps(lock['wheels'],ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

model=root/'asr';model.mkdir(exist_ok=True)
cache=args.model_cache or (Path(os.environ['STUDIO_ASR_MODEL']).parent if os.environ.get('STUDIO_ASR_MODEL') else None)
for item in lock['model']['files']:
 target=model/item['name']
 if target.is_file() and digest(target)==item['sha256']:continue
 candidate=cache/item['name'] if cache else None
 if candidate and candidate.is_file() and digest(candidate)==item['sha256']:shutil.copy2(candidate,target);continue
 url='https://huggingface.co/'+lock['model']['repo']+'/resolve/main/'+item['name']
 try:fetch(url,target,item['sha256'])
 except Exception:
  if not args.download:raise
  fetch(url.replace('huggingface.co','hf-mirror.com'),target,item['sha256'])
license_file=model/'LICENSE.txt'
if not license_file.exists():
 if not args.download:raise RuntimeError('Missing ASR license')
 with urllib.request.urlopen(urllib.request.Request(lock['model']['licenseApi'],headers={'User-Agent':'Studio-runtime-packager'}),timeout=30) as response:data=json.load(response)
 text=base64.b64decode(data['content']).decode('utf-8')
 if 'Apache License' not in text or 'Version 2.0' not in text:raise RuntimeError('Unexpected ASR license')
 license_file.write_text(text,encoding='utf-8')
model_sources={'repo':lock['model']['repo'],'primary':'https://huggingface.co/'+lock['model']['repo'],'upstream':'https://github.com/FireRedTeam/FireRedASR2S','license':'Apache-2.0','kind':'firered-ctc','files':lock['model']['files']}
(model/'sources.json').write_text(json.dumps(model_sources,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

environment={**os.environ,'STUDIO_PYTHON_VERIFY_PATH':str(root/'python/python.exe')}
code='Import-Module (Join-Path $PSHOME "Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1");$s=Get-AuthenticodeSignature -LiteralPath $env:STUDIO_PYTHON_VERIFY_PATH; @{status=[string]$s.Status;signer=$s.SignerCertificate.Subject}|ConvertTo-Json -Compress'
encoded=base64.b64encode(code.encode('utf-16le')).decode('ascii')
signature=json.loads(subprocess.check_output(['powershell.exe','-NoProfile','-NonInteractive','-EncodedCommand',encoded],env=environment,encoding='utf-8',creationflags=subprocess.CREATE_NO_WINDOW))
if signature['status']!='Valid' or 'Python Software Foundation' not in signature['signer']:raise RuntimeError('Python signing identity did not validate')
subprocess.run([str(root/'python/python.exe'),'-I','-X','utf8','-c','import edge_tts,sherpa_onnx,numpy;print("Portable Python modules ready")'],check=True)

manifest={'version':1,'platform':'win32-x64','preparedAt':datetime.now(timezone.utc).isoformat(),'archives':archives,'components':{'python':{'version':lock['pythonVersion'],'signature':signature},'ffmpeg':{'license':'LGPL-3.0-or-later','source':'https://github.com/FFmpeg-Builds/FFmpeg-Builds'},'asr':model_sources},'pythonPackages':lock['wheels'],'files':[]}
for directory in ['ffmpeg','python','asr']:
 for file in sorted((root/directory).rglob('*')):
  if not file.is_file() or '__pycache__' in file.parts or file.suffix=='.pyc':continue
  manifest['files'].append({'path':file.relative_to(root).as_posix(),'size':file.stat().st_size,'sha256':digest(file)})
(root/'runtime-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'prepared':True,'files':len(manifest['files']),'bytes':sum(file['size'] for file in manifest['files'])}))
