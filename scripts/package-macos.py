"""Sign nested local components, validate the app, then make a DMG and ZIP."""
from pathlib import Path
import hashlib,json,os,platform,shutil,subprocess,sys
root=Path(__file__).resolve().parent.parent
if sys.platform!='darwin':raise RuntimeError('macOS required')
app=root/'packages/desktop-app/src-tauri/target/release/bundle/macos/AIVideoStudio.app'
if not app.is_dir():raise RuntimeError('Build the Tauri app first')
def run(*args):subprocess.run([str(x) for x in args],check=True)
for file in sorted(app.rglob('*'),key=lambda x:len(x.parts),reverse=True):
 if file.is_symlink() or not file.is_file():continue
 if 'Mach-O' in subprocess.check_output(['file','-b',str(file)],text=True):run('codesign','--force','--sign','-',file)
runtime=app/'Contents/Resources/sidecar/runtime'
manifest_file=runtime/'runtime-manifest.json';manifest=json.loads(manifest_file.read_text())
for entry in manifest['files']:
 file=runtime/entry['path'];entry['size']=file.stat().st_size;entry['sha256']=hashlib.file_digest(file.open('rb'),'sha256').hexdigest()
manifest_file.write_text(json.dumps(manifest,indent=2)+'\n')
run('codesign','--force','--sign','-',app)
run('codesign','--verify','--deep','--strict','--verbose=2',app)
version=json.loads((root/'packages/desktop-app/src-tauri/tauri.conf.json').read_text())['version']
arch='arm64' if platform.machine()=='arm64' else 'x64'
out=root/'release';out.mkdir(exist_ok=True)
stage=out/('dmg-stage-'+arch);stage.mkdir(exist_ok=False)
shutil.copytree(app,stage/app.name,symlinks=True)
os.symlink('/Applications',stage/'Applications')
stem='AIVideoStudio_'+version+'_macOS_'+arch
run('hdiutil','create','-volname','AIVideoStudio','-srcfolder',stage,'-ov','-format','UDZO',out/(stem+'.dmg'))
run('ditto','-c','-k','--sequesterRsrc','--keepParent',app,out/(stem+'.app.zip'))
checksums=[]
for file in sorted(out.glob(stem+'*')):
 if file.is_file():checksums.append(hashlib.file_digest(file.open('rb'),'sha256').hexdigest()+'  '+file.name)
(out/('SHA256SUMS-macOS-'+arch+'.txt')).write_text('\n'.join(checksums)+'\n')
(out/('signing-macOS-'+arch+'.json')).write_text(json.dumps({'platform':'macOS','arch':arch,'version':version,'signature':'ad-hoc','notarized':False,'verified':True},indent=2)+'\n')
