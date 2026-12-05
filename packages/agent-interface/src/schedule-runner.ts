import {windowsProtectSync} from "./media-provider-settings.js";
import {ActivationSessionStore} from "./activation-session.js";
import {compositionOptionsSchema,compositionTimeline} from "./compose-options.js";
import {reviewScriptForAutomation} from "./quality-review-api.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { createHash,randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import {
  ProjectSnapshotSchema,
  type ProjectSnapshot,
  type ScenarioType,
} from "@platform/contracts";
import { StudioRecordStore } from "./project-store.js";
import { studioStateRoot } from "./studio-paths.js";
import { savedTimeline, shotEditKey } from "./project-timeline.js";
import { applyGeneratedScript, scriptRequest } from "./generated-script.js";
import { StockMediaService } from "./stock-media.js";
const scheduleSchema = z.object({
  id: z.string().uuid().optional(),
  lane: z.enum(["commerce", "topic"]),
  name: z.string().trim().min(1).max(120),
  projectKey: z.string().min(1),
  time: z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/),
  timezone: z.string().refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "时区无效"),
  enabled: z.boolean().default(false),
  regenerate: z.boolean().default(false),
  judge: z.boolean().default(true),
  stock: z.boolean().default(false),
  stockProvider:z.enum(["all","openverse","wikimedia","pixabay","pexels","coverr","jamendo","freesound"]).default("all"),
  preferredType:z.enum(["auto","image","video"]).default("auto"),
  composeOptions:compositionOptionsSchema.default({}),
  gatewayToken: z.string().max(8000).optional(),
  updateProject: z.boolean().default(false),
});
type Schedule = z.infer<typeof scheduleSchema> & {
  id: string;
  sourceVersion?: number;
  publishRecords?: unknown[];
  protectedGatewayToken?:string;
};
type RunRow = {
  id: string;
  schedule_id: string;
  slot: string;
  status: string;
  stage: string;
  project: string | null;
  result: string | null;
  error: string | null;
  owner: number | null;
  config: string;
  created: string;
};
type Enqueue = (input: {
  requestId: string;
  items: {
    timeline: ReturnType<typeof savedTimeline>;
    foreground?: string;
    background?: string;
  }[];
}) => unknown;
type RenderTask={id:string;batchId:string;status:string;error?:string|null;result?:unknown};
type RenderQueue={list:(batchId:string)=>RenderTask[];retry:(id:string)=>unknown};
type Generate = (
  project: ProjectSnapshot,
  lane: ScenarioType,
  token: string,
) => Promise<unknown>;
async function generate(
  project: ProjectSnapshot,
  lane: ScenarioType,
  token: string,
) {
  const base = process.env.STUDIO_GATEWAY_BASE ?? "http://127.0.0.1:"+Number(process.env.STUDIO_GATEWAY_PORT??4310);
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]+$/.test(base))
    throw new Error("定时任务仅连接本机生成网关");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = "Bearer " + token;
  const settingsResponse = await fetch(base + "/v1/settings/models", {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  const settings = (await settingsResponse.json()) as any;
  if (!settingsResponse.ok)
    throw new Error(settings.error ?? "读取模型设置失败");
  const body = scriptRequest(
    project,
    lane,
    settings.localFastScriptModel,
    savedTimeline(project, lane).totalDurationSec,
  );
  const response = await fetch(base + "/v1/llm/script", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const result = (await response.json()) as any;
  if (!response.ok) throw new Error(result.error ?? "脚本生成失败");
  return result;
}
function localClock(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return {
    date: get("year") + "-" + get("month") + "-" + get("day"),
    time: get("hour") + ":" + get("minute"),
  };
}
export class ScheduleRunner {
  private db: DatabaseSync;
  private records: StudioRecordStore;
  private encodedTokens=new Map<string,string>();
  private activationSessions:ActivationSessionStore;
  private busy = false;
  private closed = false;
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    private enqueue: Enqueue,
    directory = studioStateRoot(),
    private generateScript: Generate = generate,
    private reviewScript: typeof reviewScriptForAutomation = reviewScriptForAutomation,
    private renderQueue?:RenderQueue,
  ) {
    this.activationSessions=new ActivationSessionStore(directory);
    mkdirSync(directory, { recursive: true });
    this.records = new StudioRecordStore(directory);
    this.db = new DatabaseSync(path.join(directory, "schedules.sqlite"));
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS schedules(id TEXT PRIMARY KEY,config TEXT NOT NULL); CREATE TABLE IF NOT EXISTS schedule_runs(id TEXT PRIMARY KEY,schedule_id TEXT NOT NULL,slot TEXT NOT NULL,status TEXT NOT NULL,stage TEXT NOT NULL,project TEXT,result TEXT,error TEXT,owner INTEGER,config TEXT NOT NULL,created TEXT NOT NULL,UNIQUE(schedule_id,slot));",
    );
    this.db.exec("CREATE TABLE IF NOT EXISTS production_batches(id TEXT PRIMARY KEY,digest TEXT NOT NULL,value TEXT NOT NULL)");
    const legacy=["schedules","schedule_runs"].flatMap(table=>(this.db.prepare("SELECT id,config FROM "+table).all() as {id:string;config:string}[]).filter(row=>typeof JSON.parse(row.config).gatewayToken==="string").map(row=>({...row,table})));
    if(legacy.length){this.db.exec("BEGIN IMMEDIATE");try{for(const row of legacy)this.db.prepare("UPDATE "+row.table+" SET config=? WHERE id=?").run(this.serializedConfig(JSON.parse(row.config)),row.id);this.db.exec("COMMIT");}catch(error){this.db.exec("ROLLBACK");this.db.close();this.records.close();throw error;}this.db.exec("PRAGMA wal_checkpoint(TRUNCATE);VACUUM;PRAGMA wal_checkpoint(TRUNCATE)");}
    const running = this.db
      .prepare("SELECT id,owner FROM schedule_runs WHERE status='running'")
      .all() as { id: string; owner: number | null }[];
    for (const row of running) {
      try {
        if (row.owner) {
          process.kill(row.owner, 0);
          continue;
        }
      } catch {}
      this.db
        .prepare(
          "UPDATE schedule_runs SET status='interrupted',error=? WHERE id=?",
        )
        .run("软件在任务完成前退出，可从已保存步骤继续。", row.id);
    }
  }
  private renderTasks(row:{id:string;result:string|null}){
    const result=row.result?JSON.parse(row.result):{},expected:Array<string>=Array.isArray(result.jobs)?result.jobs:[];
    const tasks=this.renderQueue!.list(row.id).filter(task=>task.batchId===row.id&&(!expected.length||expected.includes(task.id)));
    if(!tasks.length||expected.some(id=>!tasks.some(task=>task.id===id)))throw new Error("原合成任务不存在，请恢复原合成记录；不会重新生成脚本或素材");return tasks;
  }
  private reconcileRenders(){
    if(!this.renderQueue||this.closed)return;
    const rows=this.db.prepare("SELECT id,result FROM schedule_runs WHERE stage='queued' AND status IN ('queued','failed','interrupted')").all() as {id:string;result:string|null}[];
    for(const row of rows){let status="queued",error:string|null=null;
      try{const tasks=this.renderTasks(row);if(tasks.every(task=>task.status==="succeeded"))status="done";
        else if(!tasks.some(task=>["pending","running"].includes(task.status))){const failure=tasks.find(task=>["failed","interrupted","cancelled"].includes(task.status));status=failure?.status??"interrupted";error=failure?.error??(status==="cancelled"?null:"原合成任务状态未确认，请检查合成队列");}}
      catch(cause){status="interrupted";error=(cause as Error).message;}
      this.db.prepare("UPDATE schedule_runs SET status=?,error=? WHERE id=? AND stage='queued'").run(status,error,row.id);
    }
  }
  private retryRender(id:string){
    if(!this.renderQueue)return false;
    const row=this.db.prepare("SELECT id,result,status,stage FROM schedule_runs WHERE id=?").get(id) as {id:string;result:string|null;status:string;stage:string}|undefined;
    if(!row||row.stage!=="queued")return false;
    if(!["failed","interrupted","queued","done"].includes(row.status))throw new Error("此合成任务目前不能继续");
    const tasks=this.renderTasks(row);
    if(tasks.some(task=>task.status==="cancelled"))throw new Error("原合成任务已取消，请在合成队列核对；不会重新生成脚本或素材");
    for(const task of tasks.filter(task=>["failed","interrupted"].includes(task.status)))this.renderQueue.retry(task.id);
    this.db.prepare("UPDATE schedule_runs SET status='queued',error=NULL WHERE id=?").run(id);this.reconcileRenders();return true;
  }
  private serializedConfig(config:Schedule){const {gatewayToken,...stored}=config;if(gatewayToken){let encrypted=this.encodedTokens.get(gatewayToken);if(!encrypted){encrypted=windowsProtectSync(gatewayToken);if(this.encodedTokens.size>16)this.encodedTokens.clear();this.encodedTokens.set(gatewayToken,encrypted);}stored.protectedGatewayToken=encrypted;}else if(gatewayToken!==undefined)delete stored.protectedGatewayToken;return JSON.stringify(stored);}
  private async gatewayToken(config:Schedule){
    const token=config.gatewayToken??(config.protectedGatewayToken?windowsProtectSync(config.protectedGatewayToken,true):"");if(!token)return "";
    const parts=token.split(".");if(parts.length===3){let claims:any;try{claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));}catch{}if(claims?.exp&&claims.exp*1000<=Date.now()){const session=typeof claims.device==="string"?await this.activationSessions.read(claims.device):null;if(session&&session.accountId===claims.sub)return session.token;throw new Error("后台设备会话已过期，请重新激活后继续任务");}}
    return token;
  }
  createProductionBatch(raw:unknown,gatewayToken?:string){
    const request=z.object({operationId:z.string().uuid().optional(),lane:z.enum(["commerce","topic"]),projectKeys:z.array(z.string().min(1)).min(1).max(30),regenerate:z.boolean().default(true),stock:z.boolean().default(true),stockProvider:z.enum(["all","openverse","wikimedia","pixabay","pexels","coverr"]).default("all"),preferredType:z.enum(["auto","image","video"]).default("auto"),diversify:z.boolean().default(true),composeOptions:compositionOptionsSchema.default({})}).parse(raw);
    if(new Set(request.projectKeys).size!==request.projectKeys.length)throw new Error("同一批次不能重复选择项目");
    const {operationId,...parameters}=request,id=operationId??randomUUID(),digest=createHash("sha256").update(JSON.stringify(parameters)).digest("hex");
    const existing=this.db.prepare("SELECT digest FROM production_batches WHERE id=?").get(id) as {digest:string}|undefined;
    if(existing){if(existing.digest!==digest)throw Object.assign(new Error("同一批次的项目或设置已变化，请创建新批次"),{statusCode:409});return this.productionBatches(request.lane).find(batch=>batch.id===id)!;}
    const styles=["痛点种草","开箱测评","场景安利","对比测评","剧情故事","情景短剧","反转剧场","街头采访","物品拟人","达人口播"],hooks=["视觉冲击","悬念提问","反差对比","利益承诺","情感共鸣"];
    const items=request.projectKeys.map((key,index)=>{
      if(!key.startsWith(request.lane+"/")||key.startsWith(request.lane+"/library/"))throw new Error("批次项目与管线不匹配");
      const source=this.records.get({lane:request.lane,key});if(!source||source.deleted)throw new Error("所选项目已不存在");
      const snapshot=ProjectSnapshotSchema.parse(source.value),timeline=savedTimeline(snapshot,request.lane),projectId=snapshot.sku?.skuId??snapshot.topic!.projectId;
      if(key!==request.lane+"/"+encodeURIComponent(projectId))throw new Error("请选择规范的已保存项目");
      if(request.diversify&&request.regenerate)snapshot.direction={...snapshot.direction,style:request.lane==="commerce"?styles[index%styles.length]:["知识科普","情感故事","生活方式","励志金句","旅行风光"][index%5],hook:hooks[index%hooks.length]};
      const runId=randomUUID(),scheduleId=randomUUID(),config:Schedule={...scheduleSchema.parse({id:scheduleId,lane:request.lane,name:"批量制作 · "+timeline.title,projectKey:key,time:"09:00",timezone:"UTC",enabled:false,updateProject:true,regenerate:request.regenerate,stock:request.stock,stockProvider:request.stockProvider,preferredType:request.preferredType,composeOptions:request.composeOptions,gatewayToken}),id:scheduleId,sourceVersion:source.version};
      return {runId,projectId,projectKey:key,title:timeline.title,snapshot,config};
    });
    const createdAt=new Date().toISOString(),batch={id,lane:request.lane,createdAt,stopped:false,options:parameters,items:items.map(({snapshot,config,...item})=>({...item,style:snapshot.direction?.style,hook:snapshot.direction?.hook}))};
    this.db.exec("BEGIN IMMEDIATE");try{
      this.db.prepare("INSERT INTO production_batches VALUES(?,?,?)").run(id,digest,JSON.stringify(batch));
      for(const item of items)this.db.prepare("INSERT INTO schedule_runs(id,schedule_id,slot,status,stage,project,config,created) VALUES(?,?,?,'pending','script',?,?,?)").run(item.runId,item.config.id,"batch-"+id,JSON.stringify(item.snapshot),this.serializedConfig(item.config),createdAt);
      this.db.exec("COMMIT");
    }catch(error){this.db.exec("ROLLBACK");throw error;}
    void this.drain();return this.productionBatches(request.lane).find(batch=>batch.id===id)!;
  }
  productionBatches(lane?:ScenarioType){
    this.reconcileRenders();
    return (this.db.prepare("SELECT value FROM production_batches ORDER BY rowid DESC").all() as {value:string}[]).map(row=>JSON.parse(row.value)).filter(batch=>!lane||batch.lane===lane).map(batch=>({...batch,items:batch.items.map((item:any)=>{
      const run=this.db.prepare("SELECT status,stage,error,result FROM schedule_runs WHERE id=?").get(item.runId) as any;
      return {...item,status:run?.status??"missing",stage:run?.stage,error:run?.error,result:run?.result?JSON.parse(run.result):undefined};
    })}));
  }
  productionBatchAction(raw:unknown,gatewayToken?:string){
    const {id,action}=z.object({id:z.string().uuid(),action:z.enum(["resume","cancel"])}).parse(raw),row=this.db.prepare("SELECT value FROM production_batches WHERE id=?").get(id) as {value:string}|undefined;
    if(!row)throw new Error("批量制作任务不存在");this.reconcileRenders();const batch=JSON.parse(row.value);
    if(action==="resume"&&batch.stopped)throw new Error("已停止的批次请重新选择项目建立新批次");
    this.db.exec("BEGIN IMMEDIATE");try{
      for(const item of batch.items){
        if(action==="cancel")this.db.prepare("UPDATE schedule_runs SET status='cancelled' WHERE id=? AND status IN ('pending','running')").run(item.runId);
        else{
          if(gatewayToken){const configRow=this.db.prepare("SELECT config FROM schedule_runs WHERE id=?").get(item.runId) as {config:string};const config=JSON.parse(configRow.config);config.gatewayToken=gatewayToken;this.db.prepare("UPDATE schedule_runs SET config=? WHERE id=?").run(this.serializedConfig(config),item.runId);}
          const state=this.db.prepare("SELECT status FROM schedule_runs WHERE id=?").get(item.runId) as {status:string}|undefined;
          if(state&&["failed","interrupted"].includes(state.status)&&!this.retryRender(item.runId))this.db.prepare("UPDATE schedule_runs SET status='pending',error=NULL WHERE id=? AND status IN ('failed','interrupted')").run(item.runId);
        }
      }
      if(action==="cancel"){batch.stopped=true;this.db.prepare("UPDATE production_batches SET value=? WHERE id=?").run(JSON.stringify(batch),id);}
      this.db.exec("COMMIT");
    }catch(error){this.db.exec("ROLLBACK");throw error;}
    if(action==="resume")void this.drain();return this.productionBatches(batch.lane).find(item=>item.id===id)!;
  }
  private configs() {
    return (
      this.db.prepare("SELECT config FROM schedules").all() as {
        config: string;
      }[]
    ).map((row) => JSON.parse(row.config) as Schedule);
  }
  list() {
    this.reconcileRenders();
    return {
      schedules: this.configs().map(({ gatewayToken,protectedGatewayToken, ...config }) => ({
        ...config,
        authenticated: Boolean(gatewayToken||protectedGatewayToken),
      })),
      runs: (
        this.db
          .prepare(
            "SELECT id,schedule_id AS scheduleId,json_extract(config,'$.lane') AS lane,slot,status,stage,result,error,created FROM schedule_runs ORDER BY created DESC,rowid DESC LIMIT 200",
          )
          .all() as any[]
      ).map((row) => ({
        ...row,
        result: row.result ? JSON.parse(row.result) : undefined,
      })),
    };
  }
  save(raw: unknown) {
    const parsed = scheduleSchema.parse(raw),
      id = parsed.id ?? randomUUID();
    if (
      !parsed.projectKey.startsWith(parsed.lane + "/") ||
      parsed.projectKey.startsWith(parsed.lane + "/library/")
    )
      throw new Error("项目与工作台类型不匹配");
    const project = this.records.get({
      lane: parsed.lane,
      key: parsed.projectKey,
    });
    if (!project || project.deleted)
      throw new Error("请先保存要定时制作的项目");
    const previous = this.configs().find((item) => item.id === id);
    const config = {
      ...parsed,
      id,
      gatewayToken: parsed.gatewayToken ?? previous?.gatewayToken,
      protectedGatewayToken:parsed.gatewayToken===undefined?previous?.protectedGatewayToken:undefined,
    };
    this.db
      .prepare("INSERT OR REPLACE INTO schedules VALUES(?,?)")
      .run(id, this.serializedConfig(config));
    return this.list();
  }
  remove(raw: unknown) {
    const { id } = z.object({ id: z.string().uuid() }).parse(raw);
    this.db.prepare("DELETE FROM schedules WHERE id=?").run(id);
    return this.list();
  }
  async due(now = new Date()) {
    if (this.closed) return;
    for (const config of this.configs().filter((item) => item.enabled)) {
      const clock = localClock(now, config.timezone);
      if (clock.time < config.time) continue;
      this.db
        .prepare(
          "INSERT OR IGNORE INTO schedule_runs(id,schedule_id,slot,status,stage,config,created) VALUES(?,?,?,'pending','prepare',?,?)",
        )
        .run(
          randomUUID(),
          config.id,
          clock.date,
          this.serializedConfig(config),
          now.toISOString(),
        );
    }
    await this.drain();
    return this.list();
  }
  async action(raw: unknown) {
    const request = z
      .object({
        id: z.string().uuid(),
        action: z.enum(["run", "retry", "cancel"]),
        operationId:z.string().uuid().optional(),
      })
      .parse(raw);
    if (request.action === "run") {
      const config = this.configs().find((item) => item.id === request.id);
      if (!config) throw new Error("定时任务不存在");
      const operationId=request.operationId??randomUUID();
      const previous=this.db.prepare("SELECT schedule_id,config FROM schedule_runs WHERE id=?").get(operationId) as {schedule_id:string;config:string}|undefined;
      if(previous){
        const comparable=(value:Schedule)=>{const {gatewayToken,protectedGatewayToken,sourceVersion,publishRecords,...settings}=value;return JSON.stringify(settings);};
        if(previous.schedule_id!==config.id||comparable(JSON.parse(previous.config))!==comparable(config))throw Object.assign(new Error("同一制作操作的参数已变化，请新建操作"),{statusCode:409});
      }else this.db.prepare("INSERT INTO schedule_runs(id,schedule_id,slot,status,stage,config,created) VALUES(?,?,?,'pending','prepare',?,?)").run(operationId,config.id,"manual-"+operationId,this.serializedConfig(config),new Date().toISOString());
    } else if (request.action === "retry") {
      this.reconcileRenders();if(this.retryRender(request.id))return this.list();
      const previous = this.db
        .prepare("SELECT schedule_id FROM schedule_runs WHERE id=?")
        .get(request.id) as { schedule_id: string } | undefined;
      const current = previous
        ? this.configs().find((item) => item.id === previous.schedule_id)
        : undefined;
      if (current)
        this.db
          .prepare(
            "UPDATE schedule_runs SET config=? WHERE id=? AND status IN ('failed','interrupted')",
          )
          .run(
            this.serializedConfig({
              ...JSON.parse(
                (
                  this.db
                    .prepare("SELECT config FROM schedule_runs WHERE id=?")
                    .get(request.id) as { config: string }
                ).config,
              ),
              gatewayToken: current.gatewayToken,protectedGatewayToken:current.protectedGatewayToken,
            }),
            request.id,
          );
      if (
        !this.db
          .prepare(
            "UPDATE schedule_runs SET status='pending',error=NULL WHERE id=? AND status IN ('failed','interrupted')",
          )
          .run(request.id).changes
      )
        throw new Error("此任务目前不能继续");
    } else {
      if (
        !this.db
          .prepare(
            "UPDATE schedule_runs SET status='cancelled' WHERE id=? AND status IN ('pending','running')",
          )
          .run(request.id).changes
      )
        throw new Error("只能停止等待中或正在制作的任务");
    }
    void this.drain();
    return this.list();
  }
  start() {
    if (this.timer) return;
    void this.due().catch((error) =>
      process.stderr.write("[schedule] " + String(error) + "\n"),
    );
    this.timer = setInterval(() => {
      void this.due().catch((error) =>
        process.stderr.write("[schedule] " + String(error) + "\n"),
      );
    }, 15000);
    this.timer.unref();
  }
  private async drain() {
    if (this.busy || this.closed) return;
    this.busy = true;
    try {
      while (!this.closed) {
        this.db.exec("BEGIN IMMEDIATE");
        let row: RunRow | undefined;
        try {
          row = this.db
            .prepare(
              "SELECT * FROM schedule_runs WHERE status='pending' ORDER BY created,rowid LIMIT 1",
            )
            .get() as RunRow | undefined;
          if (row)
            this.db
              .prepare(
                "UPDATE schedule_runs SET status='running',owner=? WHERE id=?",
              )
              .run(process.pid, row.id);
          this.db.exec("COMMIT");
        } catch (error) {
          this.db.exec("ROLLBACK");
          throw error;
        }
        if (!row) break;
        const config = JSON.parse(row.config) as Schedule;
        try {
          let project: ProjectSnapshot;
          if (row.project)
            project = ProjectSnapshotSchema.parse(JSON.parse(row.project));
          else {
            const source = this.records.get({
              lane: config.lane,
              key: config.projectKey,
            });
            if (!source || source.deleted) throw new Error("源项目已不存在");
            project = ProjectSnapshotSchema.parse(source.value);
            config.sourceVersion = source.version;
            this.db
              .prepare("UPDATE schedule_runs SET config=? WHERE id=?")
              .run(this.serializedConfig(config), row.id);
            this.persist(row.id, "script", project);
            row.stage = "script";
          }
          this.assertRunning(row.id);
          if (row.stage === "prepare" || row.stage === "script") {
            const identity=project.sku?.skuId??project.topic!.projectId,backupKey=config.lane+"/library/script-versions-"+identity+"/before-pipeline-"+row.id;
            if(!this.records.get({lane:config.lane,key:backupKey}))this.records.write({records:[{lane:config.lane,key:backupKey,expectedVersion:0,value:{id:"before-pipeline-"+row.id,name:"自动制作前版本 · "+row.created,value:project}}]});
            if (config.regenerate)
              project = applyGeneratedScript(
                project,
                config.lane,
                await this.generateScript(
                  project,
                  config.lane,
                  await this.gatewayToken(config),
                ),
              );
            this.persist(row.id, "judge", project);
            row.stage = "judge";
          }
          this.assertRunning(row.id);
          if(row.stage==="judge"){
            if(config.judge!==false){
              const before=project;project=await this.reviewScript(project,config.lane);
              if((project.scriptReview as any)?.applied?.length){
                const identity=before.sku?.skuId??before.topic!.projectId,backupKey=config.lane+"/library/script-versions-"+identity+"/before-judge-"+row.id;
                if(!this.records.get({lane:config.lane,key:backupKey}))this.records.write({records:[{lane:config.lane,key:backupKey,expectedVersion:0,value:{id:"before-judge-"+row.id,name:"自动评审前版本 · "+row.created,value:before}}]});
              }
            }
            this.persist(row.id,"assets",project);row.stage="assets";
          }
          this.assertRunning(row.id);
          if (row.stage === "assets") {
            if (config.stock) {
              const stock = new StockMediaService();
              try {
                const timeline = savedTimeline(project, config.lane);
                const result = await stock.fillTimeline({
                  timeline,
                  provider: config.stockProvider??"all",
                  preferredType:config.preferredType??"auto",
                  useLocal: true,
                });
                project = { ...project, edits: { ...project.edits } };
                for (const item of result.assignments)
                  if (item.file) {
                    const key = shotEditKey(
                      config.lane,
                      timeline,
                      item.shotId,
                      Boolean(project.timelineOverride),
                    );
                    project.edits[key] = {
                      ...project.edits[key],
                      visualAssetPath: item.file,
                    };
                  }
              } finally {
                stock.close();
              }
            }
            this.persist(
              row.id,
              config.updateProject ? "publish" : "queue",
              project,
            );
            row.stage = config.updateProject ? "publish" : "queue";
          }
          this.assertRunning(row.id);
          if (row.stage === "publish") {
            const identity = project.sku?.skuId ?? project.topic?.projectId;
            const versionKey =
              config.lane +
              "/library/script-versions-" +
              identity +
              "/" +
              row.id;
            if (!this.records.get({ lane: config.lane, key: versionKey }))
              this.records.write({
                records: [
                  {
                    lane: config.lane,
                    key: versionKey,
                    value: {
                      id: row.id,
                      name: "自动制作版本 · " + row.created,
                      value: project,
                    },
                    expectedVersion: 0,
                  },
                ],
              });
            if (!config.publishRecords) {
              const current = this.records.get({
                lane: config.lane,
                key: config.lane,
              });
              config.publishRecords = [
                {
                  lane: config.lane,
                  key: config.projectKey,
                  value: project,
                  expectedVersion: config.sourceVersion,
                },
              ];
              const projectId=project.sku?.skuId??project.topic!.projectId,metadataKey=config.lane+"/library/project-"+encodeURIComponent(projectId)+"/metadata/latest",metadata=this.records.get({lane:config.lane,key:metadataKey});
              config.publishRecords.push({lane:config.lane,key:metadataKey,expectedVersion:metadata?.version??0,value:{id:"latest",name:"metadata",value:{...(metadata?.value?.value??{}),selectedScriptId:row.id}}});
              if (
                current &&
                !current.deleted &&
                (current.value.sku?.skuId ?? current.value.topic?.projectId) ===
                  identity
              )
                config.publishRecords.push({
                  lane: config.lane,
                  key: config.lane,
                  value: project,
                  expectedVersion: current.version,
                });
              this.db
                .prepare("UPDATE schedule_runs SET config=? WHERE id=?")
                .run(this.serializedConfig(config), row.id);
            }
            this.records.write({
              requestId: row.id,
              records: config.publishRecords,
            });
            this.persist(row.id, "queue", project);
            row.stage = "queue";
          }
          this.assertRunning(row.id);
          const result = this.enqueue({
            requestId: row.id,
            items: [
              {
                timeline: compositionTimeline(project, config.lane,config.composeOptions??{}),
                foreground: project.foreground?.url,
                background: project.background?.url,
              },
            ],
          });
          this.db
            .prepare(
              "UPDATE schedule_runs SET status='queued',stage='queued',result=?,error=NULL WHERE id=?",
            )
            .run(
              JSON.stringify({
                batchId: row.id,
                jobs: Array.isArray(result)
                  ? result
                      .filter((item: any) => item.batchId === row!.id)
                      .map((item: any) => item.id)
                  : [],
              }),
              row.id,
            );
        } catch (error) {
          this.db
            .prepare(
              "UPDATE schedule_runs SET status=?,error=? WHERE id=? AND status!='cancelled'",
            )
            .run(
              this.closed?"interrupted":"failed",
              error instanceof Error ? error.message : String(error),
              row.id,
            );
        }
      }
    } finally {
      this.busy = false;
      if (this.closed) {
        this.db.close();
        this.records.close();
      }
    }
  }
  private assertRunning(id:string){
    if(this.closed)throw new Error("服务已关闭，可从保存步骤继续");
    const row=this.db.prepare("SELECT status FROM schedule_runs WHERE id=?").get(id) as {status:string}|undefined;
    if(row?.status!=="running")throw new Error("本次制作已停止");
  }
  private persist(id: string, stage: string, project: ProjectSnapshot) {
    this.db
      .prepare("UPDATE schedule_runs SET stage=?,project=? WHERE id=?")
      .run(stage, JSON.stringify(project), id);
  }
  close() {
    this.closed = true;this.encodedTokens.clear();
    if (this.timer) clearInterval(this.timer);
    if (!this.busy) {
      this.db.close();
      this.records.close();
    }
  }
}
