import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,mkdtemp,readFile,realpath,rm,stat,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import type {IncomingMessage} from 'node:http';
import {z} from 'zod';
import {ProjectSnapshotSchema,type ProjectSnapshot} from '@platform/contracts';
import {studioExportRoot,studioStateRoot} from './studio-paths.js';
import {registeredStudioAsset,registeredStudioOutput,registerStudioAsset,registerStudioAttachment,registerStudioOutput} from './output-registry.js';

const execute=promisify(execFile),limit=2*1024**3,marker='studio-asset://';
const assetSchema=z.object({name:z.string().regex(/^assets\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/),sha256:z.string().regex(/^[a-f0-9]{64}$/),size:z.number().int().nonnegative().max(1024**3)}).strict();
const manifestSchema=z.object({version:z.literal(2),lane:z.enum(['commerce','topic']),project:ProjectSnapshotSchema,assets:z.array(assetSchema).max(2000)}).strict();
function validProject(lane:'commerce'|'topic',project:ProjectSnapshot){
 if(lane==='commerce'?!project.sku||!!project.topic:!project.topic||!!project.sku)throw new Error('备份的制作资料与工作台类型不匹配');
 const id=project.sku?.skuId??project.topic?.projectId;
 if(project.timelineOverride&&(project.timelineOverride.scenario!==lane||project.timelineOverride.projectId!==id))throw new Error('备份中的时间轴标识与工作台类型不匹配');
 return project;
}
function paths(value:any,visit:(value:string)=>string,key='',parent=''):any{
 if(typeof value==='string')return /Path$/.test(key)||key==='file'||key==='productImage'&&parent==='referenceCut'||key==='path'&&parent==='segment'?visit(value):value;
 if(Array.isArray(value))return value.map(item=>paths(item,visit,'',key));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,paths(v,visit,k,key)]));
 return value;
}
async function hash(file:string){const digest=createHash('sha256');for await(const chunk of createReadStream(file))digest.update(chunk);return digest.digest('hex');}
async function cleanOwned(directory:string,root:string){if(path.dirname(directory)!==path.resolve(root))throw new Error('备份临时目录无效');await rm(directory,{recursive:true,force:true});}
// Python's standard ZIP implementation is included in the portable runtime.
// No external archiver, shell commands, vendor SDK or network request is used.
const zipScript=String.raw`
import sys,json,zipfile,hashlib,os,shutil,stat
mode,folder=sys.argv[1:3]
cap=2*1024**3
if mode=='write':
 plan=json.load(open(os.path.join(folder,'plan.json'),encoding='utf-8'))
 with zipfile.ZipFile(os.path.join(folder,'project.studio.zip'),'w',compression=zipfile.ZIP_STORED,allowZip64=False) as z:
  z.write(os.path.join(folder,'manifest.json'),'manifest.json')
  for item in plan:
   z.write(item['file'],item['name'])
 with zipfile.ZipFile(os.path.join(folder,'project.studio.zip')) as z:
  for item in plan:
   with z.open(item['name']) as f:
    h=hashlib.sha256();size=0
    while True:
     b=f.read(1024*1024)
     if not b: break
     h.update(b);size+=len(b)
   if h.hexdigest()!=item['sha256'] or size!=item['size']:raise ValueError('备份期间素材发生变化，请重试')
else:
 with zipfile.ZipFile(os.path.join(folder,'upload.zip')) as z:
  entries=z.infolist();names=[i.filename for i in entries]
  if len(entries)>2001 or len(names)!=len(set(names)) or 'manifest.json' not in names:raise ValueError('备份条目无效')
  if sum(i.file_size for i in entries)>cap:raise ValueError('备份解压后超过2GB')
  manifest=z.getinfo('manifest.json')
  if manifest.file_size>24*1024**2:raise ValueError('工程资料超过24MB')
  raw=z.read(manifest);doc=json.loads(raw);assets=doc.get('assets',[])
  if not isinstance(assets,list) or len(assets)>2000:raise ValueError('备份素材列表无效')
  import re
  expected={}
  for item in assets:
   name=item.get('name','')
   if not re.fullmatch(r'assets/[a-f0-9]{64}\.[a-z0-9]{1,8}',name) or name in expected:raise ValueError('备份素材名称无效')
   expected[name]=item
  if set(names)!=set(expected)|{'manifest.json'}:raise ValueError('备份包含未登记条目')
  for info in entries:
   if info.flag_bits&1 or info.is_dir() or stat.S_ISLNK(info.external_attr>>16):raise ValueError('备份条目类型无效')
   if info.filename=='manifest.json':continue
   item=expected[info.filename]
   if info.file_size!=item.get('size') or info.file_size>1024**3:raise ValueError('备份素材大小无效')
   target=os.path.join(folder,*info.filename.split('/'));os.makedirs(os.path.dirname(target),exist_ok=True)
   with z.open(info) as source,open(target,'xb') as out:
    h=hashlib.sha256();total=0
    while True:
     b=source.read(1024*1024)
     if not b:break
     total+=len(b)
     if total>info.file_size:raise ValueError('备份素材大小不匹配')
     h.update(b);out.write(b)
   if h.hexdigest()!=item.get('sha256'):raise ValueError('备份素材校验失败')
  open(os.path.join(folder,'manifest.json'),'wb').write(raw)
`;
async function zip(mode:string,directory:string){
 try{await execute(process.env.STUDIO_ASR_PYTHON??'python',['-X','utf8','-c',zipScript,mode,directory],{windowsHide:true,timeout:600000,maxBuffer:1024*1024,env:{...process.env,PYTHONUTF8:'1'}});}
 catch(error){const message=String((error as any).stderr??'').trim().split('\n').at(-1);throw new Error(message?.replace(/^\w*(?:Error|Exception):\s*/,'')||'工程备份压缩或校验失败');}
}
const draftScript=String.raw`
import json,sys,zipfile,os,stat,re
folder=sys.argv[1]
plan=json.load(open(os.path.join(folder,'drafts.json'),encoding='utf-8'))
for item in plan:
 with zipfile.ZipFile(item['source']) as z:
  entries=z.infolist();names=[i.filename for i in entries]
  if len(names)>2000 or len(set(names))!=len(names) or sum(i.file_size for i in entries)>2*1024**3:raise ValueError('剪映草稿文件数量或大小无效')
  contents=[n for n in names if n.endswith('/draft_content.json') or n=='draft_content.json']
  if len(contents)!=1:raise ValueError('交付ZIP缺少唯一剪映草稿，无法恢复编辑素材')
  for info in entries:
   if info.flag_bits&1 or stat.S_ISLNK(info.external_attr>>16) or '\\' in info.filename or info.filename.startswith('/') or any(p in ('.','..') or ':' in p for p in info.filename.split('/') if p):raise ValueError('剪映草稿条目路径无效')
  documents={}
  for name in names:
   if name.endswith('.json'):
    if z.getinfo(name).file_size>24*1024**2:raise ValueError('剪映草稿JSON过大')
    documents[name]=json.loads(z.read(name))
  old_roots=set()
  def discover(v):
   if isinstance(v,str):
    normalized=v.replace('\\','/')
    for name in names:
     if not name.endswith('/') and normalized.lower().endswith('/'+name.lower()):old_roots.add(v[:len(v)-len(name)-1])
   elif isinstance(v,list):
    for x in v:discover(x)
   elif isinstance(v,dict):
    for x in v.values():discover(x)
  for value in documents.values():discover(value)
  def rebase(v):
   if isinstance(v,str):
    for old in sorted(old_roots,key=len,reverse=True):
     if v.lower().startswith(old.lower()+'\\') or v.lower().startswith(old.lower()+'/'):return item['directory']+v[len(old):].replace('/',os.sep)
    return v
   if isinstance(v,list):return [rebase(x) for x in v]
   if isinstance(v,dict):return {k:rebase(x) for k,x in v.items()}
   return v
  os.makedirs(item['directory'],exist_ok=False)
  with zipfile.ZipFile(item['output'],'w',compression=zipfile.ZIP_STORED,allowZip64=False) as out:
   for info in entries:
    target=os.path.join(item['directory'],*info.filename.split('/'))
    if info.is_dir():os.makedirs(target,exist_ok=True);continue
    os.makedirs(os.path.dirname(target),exist_ok=True)
    if info.filename in documents:
     data=json.dumps(rebase(documents[info.filename]),ensure_ascii=False).encode('utf-8')
     open(target,'wb').write(data);out.writestr(info.filename,data)
    else:
     with z.open(info) as source,open(target,'xb') as destination:
      import shutil
      shutil.copyfileobj(source,destination,1024*1024)
     out.write(target,info.filename)
`;
async function restoreEditableDrafts(project:ProjectSnapshot,directory:string){
 const plan=project.deliveries.filter(delivery=>delivery.zipArchivePath).map((delivery,index)=>({source:delivery.zipArchivePath,directory:path.join(directory,'editable-draft-'+index),output:path.join(directory,'editable-draft-'+index+'.zip')}));
 if(!plan.length)return;
 await writeFile(path.join(directory,'drafts.json'),JSON.stringify(plan));
 try{await execute(process.env.STUDIO_ASR_PYTHON??'python',['-X','utf8','-c',draftScript,directory],{windowsHide:true,timeout:600000,maxBuffer:1024*1024,env:{...process.env,PYTHONUTF8:'1'}});}
 catch(error){throw new Error(String((error as any).stderr??'').trim().split('\n').at(-1)||'剪映草稿素材恢复失败');}
 for(const item of plan){for(const delivery of project.deliveries)if(delivery.zipArchivePath===item.source)delivery.zipArchivePath=item.output;registerStudioOutput(item.output);}
 await rm(path.join(directory,'drafts.json'));
}
export async function exportProjectBackup(raw:unknown){
 const request=z.object({lane:z.enum(['commerce','topic']),project:ProjectSnapshotSchema}).strict().parse(raw),project=validProject(request.lane,request.project);
 const files=new Set<string>();paths(project,file=>{if(file)files.add(file);return file;});
 if(files.size>2000)throw new Error('工程素材超过2000个');
 const mapping=new Map<string,string>(),assets:z.infer<typeof assetSchema>[]=[],plan:any[]=[];let total=0;
 for(const original of files){
  if(!path.isAbsolute(original)||/^[/\\]{2}/.test(original))throw new Error('工程素材需为已导入的本机文件：'+original);
  const file=await realpath(original).catch(()=>{throw new Error('备份缺少素材：'+path.basename(original));});
  if(!registeredStudioAsset(file)&&!registeredStudioOutput(file))throw new Error('请先导入或登记工程素材：'+path.basename(original));
  const meta=await stat(file);if(!meta.isFile()||meta.size>1024**3)throw new Error('单个备份素材需小于1GB');
  const sha256=await hash(file),ext=path.extname(file).slice(1).toLowerCase();if(!/^[a-z0-9]{1,8}$/.test(ext))throw new Error('素材扩展名无效');
  const name='assets/'+sha256+'.'+ext;mapping.set(original,marker+name);
  if(assets.some(item=>item.name===name))continue;
  total+=meta.size;if(total>limit-24*1024**2)throw new Error('完整工程备份超过2GB，请分拆工程');
  const asset={name,sha256,size:meta.size};assets.push(asset);plan.push({...asset,file});
 }
 const root=path.join(studioExportRoot(),'project-backups');await mkdir(root,{recursive:true});const directory=await mkdtemp(path.join(root,'backup-'));
 try{
  const manifest=manifestSchema.parse({version:2,lane:request.lane,project:paths(project,value=>mapping.get(value)??value),assets});
  await writeFile(path.join(directory,'manifest.json'),JSON.stringify(manifest));await writeFile(path.join(directory,'plan.json'),JSON.stringify(plan));await zip('write',directory);
  await rm(path.join(directory,'plan.json'));await rm(path.join(directory,'manifest.json'));
  const file=path.join(directory,'project.studio.zip');registerStudioAttachment(file);
  return {file,url:'/api/output/'+encodeURIComponent(file)+'?download=1',assetCount:assets.length,bytes:(await stat(file)).size};
 }catch(error){await cleanOwned(directory,root);throw error;}
}
export async function importProjectBackup(req:IncomingMessage,lane:unknown){
 const target=z.enum(['commerce','topic']).parse(lane);
 if(!req.headers['content-type']?.startsWith('application/zip')&&!req.headers['content-type']?.startsWith('application/octet-stream'))throw new Error('需要ZIP工程备份');
 const root=path.join(studioStateRoot(),'restored-projects');await mkdir(root,{recursive:true});const directory=await mkdtemp(path.join(root,'restore-'));let received=0;
 try{
  await pipeline(req,new Transform({transform(chunk,_encoding,done){received+=chunk.length;done(received>limit?new Error('工程备份超过2GB'):undefined,chunk);}}),createWriteStream(path.join(directory,'upload.zip')));
  await zip('read',directory);const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(directory,'manifest.json'),'utf8')));
  if(manifest.lane!==target)throw new Error('请切换到备份对应的商品或主题工作台');
  const allowed=new Set(manifest.assets.map(item=>item.name)),resolved=paths(manifest.project,value=>{
   if(!value)return value;
   const name=value.startsWith(marker)?value.slice(marker.length):'';
   if(!allowed.has(name))throw new Error('备份存在未打包的素材路径');
   return path.join(directory,...name.split('/'));
  });
  const project=validProject(target,ProjectSnapshotSchema.parse(resolved));
  await restoreEditableDrafts(project,directory);
  for(const asset of manifest.assets){const file=path.join(directory,...asset.name.split('/'));registerStudioAsset(file);if(/\.(mp4|zip)$/i.test(file))registerStudioOutput(file);}
  await rm(path.join(directory,'upload.zip'));await rm(path.join(directory,'manifest.json'));
  return {lane:target,project,assetCount:manifest.assets.length};
 }catch(error){await cleanOwned(directory,root);throw error;}
}
