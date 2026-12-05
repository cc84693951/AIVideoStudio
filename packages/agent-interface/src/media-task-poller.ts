import type {ExternalMediaTasks} from "./external-media-tasks.js";
import type {MediaProviderSettings} from "./media-provider-settings.js";
// This worker only reads original provider tasks and saves their results. It never submits generation.
export class MediaTaskPoller{
 private timer?:ReturnType<typeof setInterval>;private closed=false;private running?:Promise<void>;private next=new Map<string,number>();private failures=new Map<string,number>();
 constructor(private tasks:()=>ExternalMediaTasks|undefined,private settings:MediaProviderSettings,private intervalMs=5000,private minimumAgeMs=10000){}
 start(){if(this.closed||this.timer||this.intervalMs<=0)return;this.timer=setInterval(()=>{void this.runOnce().catch(()=>{});},this.intervalMs);this.timer.unref();}
 runOnce(){if(this.closed)return Promise.resolve();if(this.running)return this.running;const work=this.check().finally(()=>{this.running=undefined;});this.running=work;return work;}
 private async check(){
  const tasks=this.tasks();if(!tasks)return;
  const now=Date.now(),rows=tasks.list(undefined,true).filter(row=>row.connectionId&&(row.taskId||row.savedResponse)&&now-Date.parse(row.updatedAt)>=this.minimumAgeMs&&(this.next.get(row.id)??0)<=now).slice(0,2);
  await Promise.all(rows.map(async row=>{
   try{
    const raw=await this.settings.resolve({connectionId:row.connectionId,rowId:row.id});
    if(this.closed)return;
    if(raw.provider!==row.provider||raw.baseUrl!==row.baseUrl)throw new Error("原任务连接已变更，请手工恢复匹配平台");
    const result=await tasks.poll(raw);
    if(result.status==="unknown")throw new Error("原任务仍待查询");
    this.failures.delete(row.id);this.next.set(row.id,Date.now()+15000);
   }catch{
    const attempts=(this.failures.get(row.id)??0)+1;this.failures.set(row.id,attempts);this.next.set(row.id,Date.now()+Math.min(300000,15000*2**Math.min(attempts,5)));
   }
  }));
 }
 close(){this.closed=true;if(this.timer)clearInterval(this.timer);this.timer=undefined;}
}
