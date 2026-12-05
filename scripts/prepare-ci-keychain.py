"""Give the disposable macOS CI account an unlocked, job-local test keychain."""
from pathlib import Path
import os,secrets,subprocess,sys
if sys.platform!='darwin' or os.environ.get('GITHUB_ACTIONS')!='true':raise RuntimeError('Only the disposable GitHub macOS runner is supported')
directory=Path(os.environ['RUNNER_TEMP']).resolve()
keychain=directory/'AIVideoStudio-CI.keychain-db'
if keychain.exists():raise RuntimeError('CI keychain already exists')
password=secrets.token_hex(32)
for args in [
 ['create-keychain','-p',password,str(keychain)],
 ['set-keychain-settings','-lut','21600',str(keychain)],
 ['unlock-keychain','-p',password,str(keychain)],
 ['default-keychain','-d','user','-s',str(keychain)],
 ['list-keychains','-d','user','-s',str(keychain)],
]:subprocess.run(['security',*args],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
print('Disposable CI keychain ready')
