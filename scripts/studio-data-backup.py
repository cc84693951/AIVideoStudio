"""Offline Studio backup and path migration, using the bundled Python standard library."""
import argparse,datetime,hashlib,json,os,shutil,sqlite3,stat,sys,uuid,zipfile
from pathlib import Path
from urllib.parse import quote
KINDS=('state','outputs','gateway')
def digest(file):
 h=hashlib.sha256()
 with file.open('rb') as stream:
  for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
 return h.hexdigest()
def is_sqlite(file):
 with file.open('rb') as stream:return stream.read(16)==b'SQLite format 3\0'
def regular(file):
 info=file.lstat()
 if file.is_symlink() or getattr(info,'st_file_attributes',0)&getattr(stat,'FILE_ATTRIBUTE_REPARSE_POINT',0):raise ValueError('不支持链接或重解析目录')
 return info
def roots(args):
 values={kind:Path(getattr(args,kind)).resolve() for kind in KINDS}
 for key,root in values.items():
  if root==root.parent:raise ValueError('数据目录不能是磁盘根目录')
  if any(key!=name and root==other for name,other in values.items()):raise ValueError('三个数据目录不能相同')
 return values
def backup(args):
 sources=roots(args);destination=Path(args.destination).resolve()
 if destination.exists():raise ValueError('备份目录已存在，请选择新目录')
 if any(destination==r or r in destination.parents or destination in r.parents for r in sources.values()):raise ValueError('备份目录必须在数据目录之外')
 temporary=destination.with_name(destination.name+'.backup-'+uuid.uuid4().hex);temporary.mkdir(parents=True);files=[]
 for kind,root in sources.items():
  if not root.is_dir():raise ValueError('数据目录不存在：'+str(root))
  for source in sorted(root.rglob('*')):
   if any(name!=kind and root in other.parents and (source==other or other in source.parents) for name,other in sources.items()):continue
   info=regular(source)
   if source.is_dir():continue
   if not stat.S_ISREG(info.st_mode):raise ValueError('不支持特殊数据文件')
   if any(source.name.endswith(s) and source.with_name(source.name[:-len(s)]).is_file() and is_sqlite(source.with_name(source.name[:-len(s)])) for s in ('-wal','-shm','-journal')):continue
   relative=Path(kind)/source.relative_to(root);target=temporary/relative;target.parent.mkdir(parents=True,exist_ok=True)
   if is_sqlite(source):
    origin=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True,timeout=15);output=sqlite3.connect(target)
    try:origin.backup(output,pages=128,sleep=.05)
    finally:origin.close();output.close()
   else:shutil.copy2(source,target)
   files.append({'path':relative.as_posix(),'bytes':target.stat().st_size,'sha256':digest(target)})
 manifest={'version':1,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceRoots':{k:str(v) for k,v in sources.items()},'files':files}
 (temporary/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),'utf-8');temporary.rename(destination)
 return {'passed':True,'operation':'backup','directory':str(destination),'files':len(files),'bytes':sum(f['bytes'] for f in files)}
def mapper(old,new):
 pairs=sorted([(old[k].rstrip('\\/'),str(new[k]).rstrip('\\/')) for k in KINDS],key=lambda p:len(p[0]),reverse=True)
 def convert(value):
  if isinstance(value,list):return [convert(v) for v in value]
  if isinstance(value,dict):return {k:convert(v) for k,v in value.items()}
  if not isinstance(value,str):return value
  for source,target in pairs:
   normalized=value.replace('\\','/');prefix=source.replace('\\','/')
   if normalized.lower()==prefix.lower():return target
   if normalized.lower().startswith(prefix.lower()+'/'):return target+value[len(source):].replace('/',os.sep)
   for original in (source,source.replace('\\','/')):
    before,after=quote(original,safe="~!*'()-._"),quote(target,safe="~!*'()-._")
    for route in ('/api/files/','/api/output/'):
     needle=route+before
     if needle.lower() in value.lower():
      index=value.lower().index(needle.lower());value=value[:index]+route+after+value[index+len(needle):]
  return value
 return convert
def text(value,convert):
 try:return json.dumps(convert(json.loads(value)),ensure_ascii=False,separators=(',',':'))
 except (ValueError,TypeError):return convert(value)
def database(file,convert):
 with sqlite3.connect(file) as db:
  db.execute('PRAGMA foreign_keys=OFF');quote_name=lambda name:'"'+name.replace('"','""')+'"'
  for table in [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]:
   name=quote_name(table);columns=[r[1] for r in db.execute('PRAGMA table_info('+name+')')]
   try:cursor=db.execute('SELECT rowid,* FROM '+name)
   except sqlite3.OperationalError:continue
   for row in cursor:
    changed={key:text(cell,convert) for key,cell in zip(columns,row[1:]) if isinstance(cell,str)}
    changed={key:cell for key,cell in changed.items() if cell!=row[columns.index(key)+1]}
    if changed:db.execute('UPDATE '+name+' SET '+','.join(quote_name(k)+'=?' for k in changed)+' WHERE rowid=?',[*changed.values(),row[0]])
  if db.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise ValueError('恢复数据库完整性校验失败')
 db.close()
def archive(file,convert):
 temporary=None
 with zipfile.ZipFile(file) as source:
  if not any(n.endswith('draft_content.json') for n in source.namelist()):return
  temporary=file.with_name(file.name+'.rebase-'+uuid.uuid4().hex)
  with zipfile.ZipFile(temporary,'w',allowZip64=True) as target:
   for info in source.infolist():
    if info.filename.endswith('.json'):
     if info.file_size>24*1024**2:raise ValueError('草稿JSON超过24MB')
     target.writestr(info,text(source.read(info).decode('utf-8-sig'),convert).encode('utf-8'))
    elif info.is_dir():target.writestr(info,b'')
    else:
     with source.open(info) as inp,target.open(info,'w') as out:shutil.copyfileobj(inp,out,1024*1024)
 temporary.replace(file)
def restore(args):
 targets=roots(args);bundle=Path(args.bundle).resolve();manifest=json.loads((bundle/'manifest.json').read_text('utf-8-sig'))
 if manifest.get('version')!=1 or set(manifest.get('sourceRoots',{}))!=set(KINDS) or not isinstance(manifest.get('files'),list):raise ValueError('备份格式无效')
 seen=set()
 for item in manifest['files']:
  name=item.get('path','');parts=name.split('/')
  if len(parts)<2 or parts[0] not in KINDS or any(not p or p in ('.','..') or ':' in p or '\\' in p for p in parts) or name in seen:raise ValueError('备份条目路径无效')
  seen.add(name);file=bundle.joinpath(*parts);regular(file)
  if not file.resolve().is_relative_to(bundle) or file.stat().st_size!=item.get('bytes') or digest(file)!=item.get('sha256'):raise ValueError('备份文件校验失败：'+name)
 for root in targets.values():
  if root.exists():raise ValueError('恢复目录已存在，请保留原目录并选择新目录')
  if root==bundle or bundle in root.parents or root in bundle.parents:raise ValueError('恢复目录必须位于备份之外')
 outer={k:r for k,r in targets.items() if not any(k!=name and other in r.parents for name,other in targets.items())}
 outer_stages={k:r.with_name(r.name+'.restore-'+uuid.uuid4().hex) for k,r in outer.items()}
 stages={k:outer_stages[next(name for name,r in outer.items() if r==root or r in root.parents)]/root.relative_to(next(r for r in outer.values() if r==root or r in root.parents)) for k,root in targets.items()};committed=[]
 try:
  for stage in sorted(stages.values(),key=lambda p:len(p.parts)):stage.mkdir(parents=True,exist_ok=True)
  convert=mapper(manifest['sourceRoots'],targets)
  for item in manifest['files']:
   parts=item['path'].split('/');source=bundle.joinpath(*parts);target=stages[parts[0]].joinpath(*parts[1:]);target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,target)
   if is_sqlite(target):database(target,convert)
   elif target.suffix.lower()=='.json':target.write_text(text(target.read_text('utf-8-sig'),convert),'utf-8')
   elif target.suffix.lower()=='.zip' and zipfile.is_zipfile(target):archive(target,convert)
  for key,root in outer.items():outer_stages[key].rename(root);committed.append(key)
 except BaseException:
  for key in reversed(committed):outer[key].rename(outer_stages[key])
  raise
 return {'passed':True,'operation':'restore','files':len(manifest['files']),'directories':{k:str(v) for k,v in targets.items()}}
def main():
 parser=argparse.ArgumentParser(description='Studio离线数据备份与换盘恢复。先退出应用，再运行。');commands=parser.add_subparsers(dest='action',required=True)
 for action in ('backup','restore'):
  command=commands.add_parser(action)
  for kind in KINDS:command.add_argument('--'+kind,required=True)
  command.add_argument('--destination' if action=='backup' else '--bundle',required=True)
 args=parser.parse_args();print(json.dumps(backup(args) if args.action=='backup' else restore(args),ensure_ascii=False))
if __name__=='__main__':
 try:main()
 except Exception as error:print(str(error),file=sys.stderr);sys.exit(1)
