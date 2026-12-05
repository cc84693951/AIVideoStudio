import {LocalTaskQueue} from "../packages/agent-interface/src/local-task-queue.js";
const queue=new LocalTaskQueue(async()=>new Promise(()=>{}),process.argv[2]);
const job=queue.enqueue("fixture",{value:1},"crash-fixture-operation");
process.stdout.write(JSON.stringify({id:job.id})+"\n");
setInterval(()=>{},1000);

