"""Build an LGPL media runtime and portable Python for the current macOS architecture."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib,json,os,platform,shutil,ssl,subprocess,sys,tarfile,urllib.request,time

project=Path(__file__).resolve().parent.parent
root=project/'.portable-runtime'
lock=json.loads((project/'scripts/runtime-macos-lock.json').read_text())
shared=json.loads((project/'scripts/runtime-lock.json').read_text())
arch={'arm64':'arm64','x86_64':'x64'}.get(platform.machine())
if sys.platform!='darwin' or not arch:raise RuntimeError('Run on a native arm64 or x86_64 Mac')
root.mkdir(exist_ok=True)
cache=root/'downloads';cache.mkdir(exist_ok=True)
def digest(file):
 h=hashlib.sha256()
 with file.open('rb') as stream:
  for block in iter(lambda:stream.read(4*1024*1024),b''):h.update(block)
 return h.hexdigest()
def fetch(item,name):
 file=cache/name
 if file.is_file() and digest(file)==item['sha256']:return file
 temporary=file.with_suffix('.part')
 urls=[item['url']]
 if item['url'].startswith('https://huggingface.co/'):urls.append(item['url'].replace('https://huggingface.co/','https://hf-mirror.com/',1))
 failure=None
 for url in urls:
  for attempt in range(3):
   try:
    offset=temporary.stat().st_size if temporary.exists() else 0
    headers={'User-Agent':'AIVideoStudio-runtime'}
    if offset:headers['Range']='bytes='+str(offset)+'-'
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers),context=ssl.create_default_context(),timeout=60) as source:
     append=bool(offset and source.status==206)
     if append and not source.headers.get('Content-Range','').startswith('bytes '+str(offset)+'-'):raise RuntimeError('Invalid partial response')
     with temporary.open('ab' if append else 'wb') as target:shutil.copyfileobj(source,target,1024*1024)
    if digest(temporary)!=item['sha256']:
     temporary.unlink(missing_ok=True);raise RuntimeError('SHA256 mismatch: '+name)
    temporary.replace(file);return file
   except Exception as error:
    failure=error
    if attempt<2:time.sleep(attempt+1)
 raise RuntimeError('Verified download failed after retries: '+name) from failure
def run(*args,**kwargs):return subprocess.run([str(a) for a in args],check=True,**kwargs)
def extract(file,destination):
 with tarfile.open(file) as archive:archive.extractall(destination,filter='data')
# Fetch the large model before compiling, so a network outage does not discard
# an otherwise expensive media-toolchain build.
for item in shared['model']['files']:
 fetch({**item,'url':'https://huggingface.co/'+shared['model']['repo']+'/resolve/main/'+item['name']},item['name'])
python_archive=fetch(lock['python'][arch],'python-'+arch+'.tar.gz')
if not (root/'python/bin/python3').is_file():extract(python_archive,root)
python=root/'python/bin/python3'
wheels=root/'wheels';wheels.mkdir(exist_ok=True)
for item in lock['wheels'][arch]:shutil.copy2(fetch(item,item['file']),wheels/item['file'])
requirements=root/'requirements.txt'
requirements.write_text('\n'.join(i['name']+'=='+i['version']+' --hash=sha256:'+i['sha256'] for i in lock['wheels'][arch])+'\n')
run(python,'-m','pip','install','--no-index','--find-links',wheels,'--require-hashes','--no-compile','-r',requirements)
run(python,'-I','-c','import edge_tts,sherpa_onnx,numpy,yt_dlp;print("Portable macOS Python ready")')

# Homebrew supplies only dynamically linked LGPL/permissive libraries. No GPL codecs.
formulae=['openh264','libass','freetype','fontconfig','harfbuzz','fribidi','lame','opus','webp','pkgconf','nasm','dav1d']
run('brew','install',*formulae)
prefix=subprocess.check_output(['brew','--prefix'],text=True).strip()
ffmpeg=root/'ffmpeg';source=root/'build'/'ffmpeg-8.1.4'
if not (ffmpeg/'bin/ffmpeg').is_file():
 source.parent.mkdir(exist_ok=True)
 extract(fetch(lock['ffmpeg'],'ffmpeg-8.1.4.tar.xz'),source.parent)
 environment={**os.environ,'PKG_CONFIG_PATH':prefix+'/lib/pkgconfig:'+prefix+'/share/pkgconfig','MACOSX_DEPLOYMENT_TARGET':'15.0'}
 run(source/'configure','--prefix='+str(ffmpeg),'--disable-gpl','--disable-nonfree','--disable-autodetect','--enable-zlib','--enable-bzlib','--enable-iconv','--enable-shared','--disable-static','--disable-debug','--disable-doc','--enable-libopenh264','--enable-libass','--enable-libfreetype','--enable-libfontconfig','--enable-libharfbuzz','--enable-libmp3lame','--enable-libopus','--enable-libwebp','--enable-libdav1d','--enable-videotoolbox','--enable-audiotoolbox','--enable-rpath','--extra-libs=-liconv','--extra-cflags=-I'+prefix+'/include','--extra-ldflags=-L'+prefix+'/lib',cwd=source,env=environment)
 run('make','-j',str(os.cpu_count() or 2),cwd=source,env=environment)
 run('make','install',cwd=source,env=environment)

# Flatten every non-system dependency into lib/, then replace absolute Homebrew paths.
library=ffmpeg/'lib';library.mkdir(exist_ok=True)
queue=list((ffmpeg/'bin').glob('*'))+list(library.glob('*.dylib'));seen=set();used_formulae=set(formulae)
origins={file:file.resolve() for file in queue}
while queue:
 file=queue.pop()
 if file in seen or not file.is_file():continue
 seen.add(file)
 if 'Mach-O' not in subprocess.check_output(['file','-b',str(file)],text=True):continue
 for line in subprocess.check_output(['otool','-L',str(file)],text=True).splitlines()[1:]:
  dependency=line.strip().split(' (',1)[0]
  if dependency.startswith(('/usr/lib/','/System/Library/')):continue
  if dependency.startswith('@'):
   origin=origins.get(file,file).parent
   name=Path(dependency).name
   candidates=[]
   if dependency.startswith('@loader_path/'):candidates.append(origin/dependency.removeprefix('@loader_path/'))
   if dependency.startswith('@executable_path/'):candidates.append(ffmpeg/'bin'/dependency.removeprefix('@executable_path/'))
   candidates.extend([origin/name,Path(prefix)/'lib'/name,library/name])
   original=next((candidate.resolve() for candidate in candidates if candidate.is_file()),None)
   if original is None:raise RuntimeError('Unresolved relative dylib: '+dependency+' from '+str(file))
  else:original=Path(dependency).resolve()
  if not original.is_file():raise RuntimeError('Unresolved dylib: '+dependency)
  resolved=original.resolve().parts
  if 'Cellar' in resolved:used_formulae.add(resolved[resolved.index('Cellar')+1])
  copied=library/original.name
  if copied!=file and not copied.exists():shutil.copy2(original,copied);origins[copied]=original;queue.append(copied)
  relative='@executable_path/../lib/'+original.name if file.parent==ffmpeg/'bin' else '@loader_path/'+original.name
  run('install_name_tool','-change',dependency,relative,file)
 lines=subprocess.check_output(['otool','-l',str(file)],text=True).splitlines()
 for index,line in enumerate(lines):
  if line.strip()=='cmd LC_RPATH':
   rpath=lines[index+2].strip().split(' (offset ',1)[0].removeprefix('path ')
   if rpath.startswith(('/',str(root))):run('install_name_tool','-rpath',rpath,'@executable_path/../lib' if file.parent==ffmpeg/'bin' else '@loader_path',file)
 if file.suffix=='.dylib':run('install_name_tool','-id','@rpath/'+file.name,file)

notices=ffmpeg/'licenses';notices.mkdir(exist_ok=True)
for filename in ['COPYING.LGPLv2.1','COPYING.LGPLv3','LICENSE.md']:
 if (source/filename).exists():shutil.copy2(source/filename,notices/filename)
inventory=json.loads(subprocess.check_output(['brew','info','--json=v2','--installed'],text=True))
inventory['formulae']=[f for f in inventory['formulae'] if f['name'] in used_formulae]
(notices/'homebrew-source-inventory.json').write_text(json.dumps(inventory,indent=2)+'\n')
for formula in inventory['formulae']:
 name=formula['name'];cellar=Path(subprocess.check_output(['brew','--cellar',name],text=True).strip())
 for file in cellar.rglob('*'):
  if file.is_file() and file.name.upper().startswith(('LICENSE','COPYING','COPYRIGHT')):
   destination=notices/name/file.relative_to(cellar);destination.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(file,destination)
for file in seen:
 if file.is_file():run('codesign','--force','--sign','-',file)
buildconf=subprocess.run([str(ffmpeg/'bin/ffmpeg'),'-buildconf'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
if buildconf.returncode:raise RuntimeError('Relocated FFmpeg did not start: '+buildconf.stdout[-8000:])
(notices/'BUILD-SOURCES.json').write_text(json.dumps({'ffmpeg':lock['ffmpeg'],'configure':buildconf.stdout,'sourceBuild':'scripts/prepare-macos-runtime.py','dynamicLibrariesReplaceable':True},indent=2)+'\n')

model=root/'asr';model.mkdir(exist_ok=True)
for item in shared['model']['files']:
 record={**item,'url':'https://huggingface.co/'+shared['model']['repo']+'/resolve/main/'+item['name']}
 shutil.copy2(fetch(record,item['name']),model/item['name'])
license_source=project/lock['asrLicense']['file']
if digest(license_source)!=lock['asrLicense']['sha256']:raise RuntimeError('ASR license hash mismatch')
shutil.copy2(license_source,model/'LICENSE.txt')
fonts=root/'fonts';fonts.mkdir(exist_ok=True)
shutil.copy2(project/'scripts/macos-fonts.conf',fonts/'fonts.conf')
shutil.copy2(fetch(lock['font'],'NotoSansCJKsc-Regular.otf'),fonts/'NotoSansCJKsc-Regular.otf')
with urllib.request.urlopen('https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/LICENSE') as response:(fonts/'LICENSE.txt').write_bytes(response.read())
manifest={'version':1,'platform':'darwin-'+arch,'preparedAt':datetime.now(timezone.utc).isoformat(),'components':{'python':lock['python'][arch],'ffmpeg':lock['ffmpeg'],'asr':shared['model'],'font':lock['font']},'pythonPackages':lock['wheels'][arch],'files':[]}
for directory in ['ffmpeg','python','asr','fonts']:
 for file in sorted((root/directory).rglob('*')):
  if file.is_file() and '__pycache__' not in file.parts and file.suffix!='.pyc':manifest['files'].append({'path':file.relative_to(root).as_posix(),'size':file.stat().st_size,'sha256':digest(file)})
(root/'runtime-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps({'prepared':True,'platform':manifest['platform'],'files':len(manifest['files'])}))
