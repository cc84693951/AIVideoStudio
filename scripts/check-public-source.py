"""Reject private runtime files or credential literals before source publication."""
from pathlib import Path
import json,re,subprocess,sys
root=Path(__file__).resolve().parent.parent
files=subprocess.check_output(['git','ls-files','-z','--cached','--others','--exclude-standard'],cwd=root).decode().split('\0')
patterns=[r'gh[pousr]_[A-Za-z0-9]{30,}',r'github_pat_[A-Za-z0-9_]{30,}',r'sk-(?:proj-)?[A-Za-z0-9_-]{24,}',r'AIza[A-Za-z0-9_-]{30,}',r'AKIA[A-Z0-9]{16}',r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----']
problems=[];count=0;total=0
for name in sorted(set(files)):
 if not name:continue
 file=root/name
 if not file.is_file():continue
 count+=1;total+=file.stat().st_size
 if any(part in {'.studio-state','.gateway_state','.env','.portable-runtime','实片验收','node_modules','.tools'} for part in file.relative_to(root).parts) or file.suffix in {'.sqlite','.p12','.pfx','.pem','.key'}:problems.append({'file':name,'reason':'private runtime file'})
 if file.stat().st_size>20*1024*1024:problems.append({'file':name,'reason':'unexpected large source file'})
 try:text=file.read_text(encoding='utf-8-sig')
 except UnicodeError:continue
 for number,line in enumerate(text.splitlines(),1):
  if any(re.search(pattern,line) for pattern in patterns):problems.append({'file':name,'line':number,'reason':'credential-like literal'})
print(json.dumps({'passed':not problems,'files':count,'bytes':total,'issues':problems},ensure_ascii=False))
sys.exit(1 if problems else 0)
