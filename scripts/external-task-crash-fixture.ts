import {ExternalMediaTasks} from "../packages/agent-interface/src/external-media-tasks.js";
const service=new ExternalMediaTasks(process.env.STUDIO_CRASH_STATE);
await service.submit(JSON.parse(process.env.STUDIO_CRASH_REQUEST!),"video");
service.close();

