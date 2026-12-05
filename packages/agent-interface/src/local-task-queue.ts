import {DatabaseSync} from "node:sqlite";
import {mkdirSync} from "node:fs";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {studioStateRoot} from "./studio-paths.js";
type TaskExecutor=(kind:string,input:any,signal:AbortSignal)=>Promise<any>;
type Row={id:string;kind:string;input:string;status:string;result:string|null;error:string|null;created:string;updated:string;owner:number|null;request_id:string;digest:string};
export class LocalTaskQueue{
 private db:DatabaseSync;private active=false;private closed=false;private current?:{id:string;controller:AbortController};
 constructor(private executor:TaskExecutor,directory=studioStateRoot()){
  mkdirSync(directory,{recursive:true});this.db=new DatabaseSync(path.join(directory,"local-tasks.sqlite"));
  this.db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS local_tasks(id TEXT PRIMARY KEY,kind TEXT NOT NULL,input TEXT NOT NULL,status TEXT NOT NULL,result TEXT,error TEXT,created TEXT NOT NULL,updated TEXT NOT NULL,owner INTEGER,request_id TEXT UNIQUE NOT NULL,digest TEXT NOT NULL)");
  for(const row of this.db.prepare("SELECT * FROM local_tasks WHERE status='running'").all() as Row[]){
   let alive=false;try{if(row.owner){process.kill(row.owner,0);alive=true;}}catch{}
   if(!alive)this.db.prepare("UPDATE local_tasks SET status='interrupted',error=?,owner=NULL,updated=? WHERE id=?").run("本机任务在完成前中断，可手动重试",new Date().toISOString(),row.id);
  }
  void this.drain();
 }
 private public(row:Row){return {...row,input:undefined,digest:undefined,owner:undefined,request_id:undefined,result:row.result?JSON.parse(row.result):undefined};}
 get(id:string){const row=this.db.prepare("SELECT * FROM local_tasks WHERE id=?").get(id) as Row|undefined;return row?this.public(row):undefined;}
 list(){return (this.db.prepare("SELECT * FROM local_tasks ORDER BY created DESC,rowid DESC").all() as Row[]).map(row=>this.public(row));}
 enqueue(kind:string,input:any,requestId:string=randomUUID()){
  const digest=createHash("sha256").update(JSON.stringify({kind,input})).digest("hex");
  const existing=this.db.prepare("SELECT * FROM local_tasks WHERE request_id=?").get(requestId) as Row|undefined;
  if(existing){if(existing.digest!==digest)throw Object.assign(new Error("同一操作标识的任务内容已变化"),{statusCode:409});return this.public(existing);}
  const id=randomUUID(),now=new Date().toISOString();
  this.db.prepare("INSERT INTO local_tasks(id,kind,input,status,created,updated,request_id,digest) VALUES(?,?,?,'pending',?,?,?,?)").run(id,kind,JSON.stringify(input),now,now,requestId,digest);
  void this.drain();return this.get(id)!;
 }
 action(id:string,action:"cancel"|"retry"){
  const job=this.get(id);if(!job)throw new Error("任务不存在");
  if(action==="cancel"&&["pending","running"].includes(job.status)){
   this.db.prepare("UPDATE local_tasks SET status='canceled',updated=? WHERE id=?").run(new Date().toISOString(),id);
   if(this.current?.id===id)this.current.controller.abort();
  }else if(action==="retry"&&["failed","interrupted","canceled"].includes(job.status)){
   this.db.prepare("UPDATE local_tasks SET status='pending',error=NULL,result=NULL,owner=NULL,updated=? WHERE id=?").run(new Date().toISOString(),id);
   void this.drain();
  }else throw Object.assign(new Error("当前任务状态不支持此操作"),{statusCode:409});
  return this.get(id)!;
 }
 private async drain(){
  if(this.active||this.closed)return;this.active=true;
  try{while(!this.closed){
   let row:Row|undefined;this.db.exec("BEGIN IMMEDIATE");
   try{row=this.db.prepare("SELECT * FROM local_tasks WHERE status='pending' ORDER BY created,rowid LIMIT 1").get() as Row|undefined;
    if(row)this.db.prepare("UPDATE local_tasks SET status='running',owner=?,updated=? WHERE id=? AND status='pending'").run(process.pid,new Date().toISOString(),row.id);
    this.db.exec("COMMIT");
   }catch(error){this.db.exec("ROLLBACK");throw error;}
   if(!row)break;
   const controller=new AbortController();this.current={id:row.id,controller};
   try{
    const result=await this.executor(row.kind,JSON.parse(row.input),controller.signal);
    if(!this.closed)this.db.prepare("UPDATE local_tasks SET status='succeeded',result=?,error=NULL,owner=NULL,updated=? WHERE id=? AND status='running'").run(JSON.stringify(result),new Date().toISOString(),row.id);
   }catch(error){
    if(!this.closed)this.db.prepare("UPDATE local_tasks SET status='failed',error=?,owner=NULL,updated=? WHERE id=? AND status='running'").run((error as Error).message,new Date().toISOString(),row.id);
   }finally{this.current=undefined;}
  }}finally{this.active=false;}
 }
 close(){
  if(this.closed)return;this.closed=true;this.current?.controller.abort();
  this.db.prepare("UPDATE local_tasks SET status='interrupted',owner=NULL,error=?,updated=? WHERE owner=? AND status='running'").run("软件关闭，本机任务可手动重试",new Date().toISOString(),process.pid);
  this.db.close();
 }
}

