import path from "node:path";
import {LocalTaskQueue} from "./local-task-queue.js";
import {studioStateRoot} from "./studio-paths.js";
import {masterVideo} from "./mastering.js";
export class MasteringService{
 private queue=new LocalTaskQueue((_kind,input,signal)=>masterVideo(input,signal),path.join(studioStateRoot(),"mastering-queue"));
 add(input:any,operationId?:string){return this.queue.enqueue("mastering",input,operationId);}
 get(id:string){return this.queue.get(id);}
 close(){this.queue.close();}
}
