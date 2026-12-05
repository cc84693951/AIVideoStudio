import {configureNetworkProxy} from "./network-proxy.js";
import {exportProjectBackup,importProjectBackup} from "./project-backup.js";
configureNetworkProxy();
import {renderMotionElement} from "./motion-elements.js";
import {detectPreferredH264EncoderAsync} from "../../core-renderer/src/index.js";
import {publishNativeConnection,sameCapability,connectionProof} from "./native-connection.js";
import {RuntimeSettingsStore} from "./runtime-settings.js";
import {ActivationSessionStore} from "./activation-session.js";
import {StoryboardGeneration} from "./storyboard-generation.js";
import {ShotGenerationBatches} from "./shot-batches.js";
import {TrendsService} from "./trends.js";
import {masterVideo} from "./mastering.js";
import {MasteringService} from "./mastering-service.js";
import {MediaTaskPoller} from "./media-task-poller.js";
import {existsSync} from "node:fs";
import {studioStateRoot,studioExportRoot} from "./studio-paths.js";
import {NeowowCompatibility} from "./neowow-compatibility.js";
import {MediaProviderSettings} from "./media-provider-settings.js";
import {ExternalMediaTasks} from "./external-media-tasks.js";
import {startEmbeddedGateway,embeddedGatewayStatus,activateEmbeddedDevice} from "./embedded-gateway.js";
import { withProjectDeliveries } from "./project-deliveries.js";
import { ProjectMediaService } from "./project-media-service.js";
import { handleCompatibilityApi } from "./compat-api.js";
import { createNativeFeel } from "./native-feel.js";
import { ScheduleRunner } from "./schedule-runner.js";
import {
  searchLocalLibrary,
  localLibraryRoots,
  removeLocalLibraryRoot,
} from "./local-library.js";
import { createProductionAsset } from "./production-assets.js";
import { projectInsights } from "./project-insights.js";
import { StudioRecordStore } from "./project-store.js";
import { runtimeStatus } from "./runtime-status.js";
import { synthesizeFreeSpeech } from "./free-speech.js";
import { analyzeReference } from "./reference-analyze.js";
import { analyzeLocalMedia, editLocalMedia } from "./media-edit.js";
import { qualityCheck, repairDelivery } from "./quality-check.js";
import { streamDeliveryVideo } from "./delivery-stream.js";
import { transcribeLocalMedia } from "./transcribe-local.js";
import { previewLocalMedia } from "./media-preview.js";
import { StockMediaService } from "./stock-media.js";
import { createDeliveryAsset } from "./delivery-assets.js";
import { BatchRenderer } from "./batch-render.js";
import { exportPlatformCopy, previewPlatformCopy } from "./export-platform.js";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLATFORM_TOOLS } from "./index.js";
import { exportLocalVideo } from "./render-local.js";

/**
 * Local Node Sidecar HTTP Bridge (`127.0.0.1:4320`) spawned by the Tauri v2 Rust Shell.
 * Handles local media encoding, SKU compliance checks, 0-cost A/B variant generation,
 * and direct Jianying Pro draft folder installation without uploading raw user footage to the cloud.
 */
export function createSidecarHttpServer(options:{storyboardIntervalMs?:number;scheduleGenerate?:ConstructorParameters<typeof ScheduleRunner>[2];scriptReviewer?:ConstructorParameters<typeof ScheduleRunner>[3];shotBatchIntervalMs?:number;trendsTransport?:ConstructorParameters<typeof TrendsService>[0];mediaPollIntervalMs?:number;mediaExecutor?:ConstructorParameters<typeof ProjectMediaService>[1];neowowTransport?:ConstructorParameters<typeof NeowowCompatibility>[0];neowowCatalog?:ConstructorParameters<typeof NeowowCompatibility>[2];gatewayStarter?:()=>Promise<void|(()=>Promise<void>)>}={}) {
  const runtimeSettings=new RuntimeSettingsStore();
  const localCapability=process.env.STUDIO_LOCAL_AUTH_CAPABILITY??"";
  const ciWebviewProbe=process.platform==='darwin'&&process.env.GITHUB_ACTIONS==='true'&&process.env.STUDIO_CI_WEBVIEW_PROBE==='1';
  let ciWebviewReady=false;
  let batch: BatchRenderer | undefined;
  const scheduler = new ScheduleRunner((input) =>
    (batch ??= new BatchRenderer()).add(input),undefined,options.scheduleGenerate,options.scriptReviewer,{list:id=>(batch??=new BatchRenderer()).list().filter(task=>task.batchId===id),retry:id=>(batch??=new BatchRenderer()).update({id,action:"retry"})},
  );
  scheduler.start();
  let records: StudioRecordStore | undefined;
  let media:ProjectMediaService|undefined;
  let ai:ExternalMediaTasks|undefined;
  let neowow:NeowowCompatibility|undefined;
  let mastering:MasteringService|undefined;
  const mediaSettings=new MediaProviderSettings();
  const activationSessions=new ActivationSessionStore();
  let shotBatches:ShotGenerationBatches|undefined;
  let storyboards:StoryboardGeneration|undefined;
  const getShotBatches=()=>shotBatches??=new ShotGenerationBatches(records??=new StudioRecordStore(),()=>ai??=new ExternalMediaTasks(),mediaSettings,options.shotBatchIntervalMs??1500);
  let gatewayReady:Promise<void>|undefined,closeRequestedGateway:(()=>Promise<void>)|undefined;
  const ensureGateway=()=>gatewayReady??=Promise.resolve().then(()=>options.gatewayStarter?options.gatewayStarter():startEmbeddedGateway()).then(close=>{if(close)closeRequestedGateway=close;},error=>{gatewayReady=undefined;throw error;});
  const mediaPoller=new MediaTaskPoller(()=>{
    if(!ai&&existsSync(path.join(studioStateRoot(),"external-media-tasks.sqlite")))ai=new ExternalMediaTasks();
    return ai;
  },mediaSettings,options.mediaPollIntervalMs??5000);
  const getStoryboards=()=>storyboards??=new StoryboardGeneration(records??=new StudioRecordStore(),()=>neowow??=new NeowowCompatibility(options.neowowTransport,undefined,options.neowowCatalog),async parameters=>{
    const session=await activationSessions.read(parameters.deviceFingerprint);if(session&&session.accountId===parameters.accountId)return "Bearer "+session.token;
    if(parameters.accountId!=="acc_demo_001")return undefined;
    await ensureGateway();const response=await fetch("http://127.0.0.1:"+Number(process.env.STUDIO_GATEWAY_PORT??4310)+"/health",{signal:AbortSignal.timeout(10000)}),health=await response.json() as any;
    return response.ok&&health.activationRequired===false?null:undefined;
  },async(plan,version)=>{
    const address=server.address();if(!address||typeof address==="string")throw new Error("本地合成服务未启动");
    const base="http://127.0.0.1:"+address.port+"/api/project/"+encodeURIComponent(plan.projectId),route=plan.composition?"/compositions":"/compose";
    const response=await fetch(base+route+"?lane="+plan.lane,{method:plan.composition?"GET":"POST",headers:{"Content-Type":"application/json",...(localCapability?{"X-Studio-Local-Auth":localCapability}:{})},body:plan.composition?undefined:JSON.stringify({wait:false,operationId:plan.id,expectedVersion:version}),signal:AbortSignal.timeout(30000)}),result=await response.json() as any;
    if(!response.ok)throw new Error(result.error??"本地合成未能启动");const composition=plan.composition?result.find((item:any)=>item.id===plan.composition.id):result;if(!composition)throw new Error("原合成任务不存在，请核对导出记录");return composition;
  });
  const stock = new StockMediaService();
  const trends=new TrendsService(options.trendsTransport);
  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (
      origin &&
      !/^https?:\/\/(?:127\.0\.0\.1|localhost|tauri\.localhost)(?::\d+)?$/.test(
        origin,
      ) &&
      origin !== "tauri://localhost"
    ) {
      res.writeHead(403).end();
      return;
    }
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Range, X-File-Name, X-Studio-Local-Auth",
    );

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const requestPath=new URL(req.url??"/","http://127.0.0.1").pathname;
    if(ciWebviewProbe&&origin==='tauri://localhost'&&requestPath==='/v1/setup/status'&&req.method==='GET')res.once('finish',()=>{if(res.statusCode===200)ciWebviewReady=true;});
    const needsCapability=(Boolean(localCapability)&&(!["GET","HEAD"].includes(req.method??"")||requestPath==="/v1/auth/session"))||(requestPath==="/v1/auth/local"&&req.method==="POST");
    if(needsCapability&&!sameCapability(req.headers["x-studio-local-auth"],localCapability)){res.writeHead(403,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify({error:"需要原生窗口或当前Windows账户的CLI/MCP连接凭据"}));return;}
    const readJson = async () => {
      const chunks: Buffer[] = [];
      if (!req.headers["content-type"]?.startsWith("application/json"))
        throw new Error("需要 application/json 请求");
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 24 * 1024 * 1024) throw new Error("素材请求超过 24 MB");
        chunks.push(Buffer.from(chunk));
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    };

    try {
      if(requestPath==='/v1/data/locations'&&req.method==='GET'){
        const directory=path.dirname(fileURLToPath(import.meta.url)),windows=process.platform==='win32',wrapper=path.join(directory,'studio-data-backup.'+(windows?'cmd':'sh')),source=path.resolve(directory,'../../../scripts/studio-data-backup.py'),quote=(value:string)=>"'"+value.replaceAll("'",windows?"''":"'\\''")+"'",prefix=windows?'& ':'';
        const command=existsSync(wrapper)?prefix+quote(wrapper):prefix+quote(process.env.STUDIO_ASR_PYTHON??(windows?'python':'python3'))+' -X utf8 '+quote(source);
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({state:studioStateRoot(),outputs:studioExportRoot(),gateway:process.env.STUDIO_GATEWAY_STATE_ROOT??path.join(studioStateRoot(),'gateway'),command,shell:windows?'PowerShell':'Terminal'}));return;
      }
      if(requestPath==='/v1/project-backup/export'&&req.method==='POST'||requestPath==='/v1/project-backup/import'&&req.method==='POST'){
        const result=requestPath.endsWith('/export')?await exportProjectBackup(await readJson()):await importProjectBackup(req,new URL(req.url!,'http://127.0.0.1').searchParams.get('lane'));
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));return;
      }
      if(req.url==="/v1/settings/runtime"||req.url==="/v1/setup/status"||req.url==="/v1/setup/complete"){
        const result=req.url==="/v1/setup/complete"&&req.method==="POST"?await runtimeSettings.complete(await readJson()):req.url==="/v1/setup/status"&&req.method==="GET"?await runtimeSettings.status():req.url==="/v1/settings/runtime"&&req.method==="GET"?runtimeSettings.public():req.url==="/v1/settings/runtime"&&req.method==="POST"?await runtimeSettings.save(await readJson()):undefined;
        if(!result)throw new Error("运行配置请求方法无效");res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify(result));return;
      }
      if(req.url==="/v1/auth/local"){
        await ensureGateway();let result:any;
        if(req.method==="GET"){result=embeddedGatewayStatus();result.available=Boolean(result.available&&localCapability);}
        else if(req.method==="POST"){try{const session=await activateEmbeddedDevice(await readJson());await activationSessions.save(session);result={session};}catch(error){gatewayReady=undefined;throw error;}}
        else throw new Error("本机身份请求方法无效");
        res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify(result));return;
      }
      if(req.url?.split("?")[0]==="/v1/auth/session"){
        const url=new URL(req.url,"http://127.0.0.1");let result:any;
        if(req.method==="GET")result={session:await activationSessions.read(url.searchParams.get("deviceFingerprint")??"")};
        else if(req.method==="DELETE"){const body=await readJson();result=await activationSessions.remove(body.deviceFingerprint);}
        else if(req.method==="POST"){
          const session=activationSessions.validate(await readJson());await ensureGateway();const port=Number(process.env.STUDIO_GATEWAY_PORT??4310);
          const verified=await fetch("http://127.0.0.1:"+port+"/v1/account/"+encodeURIComponent(session.accountId)+"/jobs",{headers:{Authorization:"Bearer "+session.token},signal:AbortSignal.timeout(10000)});
          if(!verified.ok)throw Object.assign(new Error("会话未通过本机网关验证，请重新激活设备"),{statusCode:401});result=await activationSessions.save(session);
        }else throw new Error("会话请求方法无效");
        res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify(result));return;
      }
      if(req.url==="/v1/runtime/gateway"&&req.method==="POST"){
        await ensureGateway();res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({ready:true,port:Number(process.env.STUDIO_GATEWAY_PORT??4310)}));return;
      }
      if (
        await handleCompatibilityApi(req, res, readJson, {
          records: () => (records ??= new StudioRecordStore()),
          stock,trends,
          batch: () => (batch ??= new BatchRenderer()),
          scheduler,
          media:()=>media??=new ProjectMediaService(records??=new StudioRecordStore(),options.mediaExecutor),
          ai:()=>ai??=new ExternalMediaTasks(),
          mastering:()=>mastering??=new MasteringService(),
          mediaSettings,
          shotBatches:getShotBatches,
          storyboards:getStoryboards,
          neowow:()=>neowow??=new NeowowCompatibility(options.neowowTransport,undefined,options.neowowCatalog),
        })
      )
        return;
      if (req.url === "/v1/schedules") {
        const result =
          req.method === "GET"
            ? scheduler.list()
            : req.method === "DELETE"
              ? scheduler.remove(await readJson())
              : req.method === "PATCH"
                ? await scheduler.action(await readJson())
                : scheduler.save(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.url?.startsWith("/v1/media/library")) {
        const lane = new URL(req.url, "http://127.0.0.1").searchParams.get(
          "lane",
        );
        const result =
          req.method === "GET"
            ? { roots: localLibraryRoots(lane) }
            : req.method === "DELETE"
              ? removeLocalLibraryRoot(await readJson())
              : await searchLocalLibrary(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (
        req.url === "/v1/settings/stock" &&
        (req.method === "GET" || req.method === "POST")
      ) {
        const result =
          req.method === "GET"
            ? stock.status()
            : stock.saveSettings(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.method === "GET" && req.url?.startsWith("/v1/insights?")) {
        records ??= new StudioRecordStore();
        const lane = new URL(req.url, "http://127.0.0.1").searchParams.get(
          "lane",
        );
        const result = projectInsights({ lane }, records.projectData({ lane }));
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.url?.startsWith("/v1/storage/")) {
        records ??= new StudioRecordStore();
        const url = new URL(req.url, "http://127.0.0.1");
        const location = {
          lane: url.searchParams.get("lane"),
          key: url.searchParams.get("key"),
        };
        let result;
        if (req.method === "GET" && url.pathname === "/v1/storage/projects")
          result = records.projectHeaders({ lane: location.lane });
        else if (
          req.method === "POST" &&
          url.pathname === "/v1/storage/project"
        )
          result = records.saveProject(await readJson());
        else if (
          req.method === "GET" &&
          url.pathname === "/v1/storage/record"
        ) {
          result = records.get(location);
          if (
            result &&
            !result.deleted &&
            result.key !== null &&
            !result.key.startsWith(result.lane + "/library/")
          )
            result = {
              ...result,
              value: withProjectDeliveries(
                records,
                result.lane as "commerce" | "topic",
                result.value,
              ),
            };
          if (!result) {
            res
              .writeHead(404, { "Content-Type": "application/json" })
              .end(JSON.stringify({ error: "存储记录不存在" }));
            return;
          }
        } else if (
          req.method === "GET" &&
          url.pathname === "/v1/storage/list"
        ) {
          result = records.list({
            lane: location.lane,
            prefix: url.searchParams.get("prefix") ?? location.lane,
          });
        } else if (
          req.method === "POST" &&
          url.pathname === "/v1/storage/records"
        )
          result = records.write(await readJson());
        else if (
          req.method === "DELETE" &&
          url.pathname === "/v1/storage/record"
        )
          result = records.remove(location);
        else {
          res.writeHead(405).end();
          return;
        }
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.method === "GET" && req.url === "/v1/system/status") {
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(await runtimeStatus()));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/tts/free") {
        const result = await synthesizeFreeSpeech(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/reference/analyze") {
        const result = await analyzeReference(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (
        req.method === "POST" &&
        ["/v1/media/analyze", "/v1/media/edit"].includes(req.url ?? "")
      ) {
        const result =
          req.url === "/v1/media/analyze"
            ? await analyzeLocalMedia(await readJson())
            : await editLocalMedia(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (
        req.method === "POST" &&
        [
          "/v1/delivery/qc",
          "/v1/delivery/repair",
          "/v1/delivery/native",
        ].includes(req.url ?? "")
      ) {
        const result =
          req.url === "/v1/delivery/native"
            ? await createNativeFeel(await readJson())
            : req.url === "/v1/delivery/qc"
              ? await qualityCheck(await readJson())
              : await repairDelivery(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (
        (req.method === "GET" || req.method === "HEAD") &&
        req.url?.startsWith("/v1/delivery/video?")
      ) {
        await streamDeliveryVideo(req, res);
        return;
      }
      if (req.method === "POST" && req.url === "/v1/media/transcript") {
        const result = await transcribeLocalMedia(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/media/preview") {
        const result = await previewLocalMedia(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (
        req.method === "POST" &&
        ["/v1/stock/search", "/v1/stock/download", "/v1/stock/fill"].includes(
          req.url ?? "",
        )
      ) {
        const result =
          req.url === "/v1/stock/search"
            ? await stock.search(await readJson())
            : req.url === "/v1/stock/fill"
              ? await stock.fillTimeline(await readJson())
              : await stock.download(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/production/element") {
        const result = await renderMotionElement(await readJson());
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/production/asset") {
        const result = await createProductionAsset(await readJson());
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if(req.method==="POST"&&req.url==="/v1/delivery/mastering"){
        const controller=new AbortController();res.once("close",()=>{if(!res.writableEnded)controller.abort();});
        const result=await masterVideo(await readJson(),controller.signal);res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(result));return;
      }
      if (req.method === "POST" && req.url === "/v1/delivery/asset") {
        const controller=new AbortController();res.once("close",()=>{if(!res.writableEnded)controller.abort();});
          const result = await createDeliveryAsset(await readJson(),controller.signal);
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.url === "/v1/batch") {
        batch ??= new BatchRenderer();
        const result =
          req.method === "GET"
            ? batch.list()
            : req.method === "POST"
              ? batch.add(await readJson())
              : req.method === "PATCH"
                ? batch.update(await readJson())
                : undefined;
        if (!result) {
          res.writeHead(405).end();
          return;
        }
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }
      if (req.method === "GET" && requestPath === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({ status: "ok", pid:process.pid, instanceId:process.env.STUDIO_NATIVE_INSTANCE, preferredEncoder:await detectPreferredH264EncoderAsync().catch(()=>"unavailable"), ...(ciWebviewProbe?{ciWebviewReady}:{}), ...(()=>{const challenge=new URL(req.url!,"http://127.0.0.1").searchParams.get("challenge");return localCapability&&challenge&&/^[a-f0-9]{64}$/.test(challenge)?{connectionProof:connectionProof(localCapability,challenge)}:{};})() }),
        );
        return;
      }

      if (req.method === "POST" && req.url === "/v1/topic/plan") {
        const body = await readJson();
        const result = PLATFORM_TOOLS.planTopic(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (req.method === "POST" && req.url === "/v1/commerce/plan") {
        const body = await readJson();
        const result = PLATFORM_TOOLS.planCommerceMultiSpec(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (
        req.method === "POST" &&
        (req.url === "/v1/render/platform" ||
          req.url === "/v1/render/platform/preview")
      ) {
        const render = req.url.endsWith("/preview")
          ? previewPlatformCopy
          : exportPlatformCopy;
        const controller=new AbortController();res.once("close",()=>{if(!res.writableEnded)controller.abort(new Error("用户取消平台导出"));});
          const result = await render(await readJson(),controller.signal);
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(result));
        return;
      }

      if (req.method === "POST" && req.url === "/v1/render/mp4") {
        const result = await exportLocalVideo(await readJson());
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (req.method === "POST" && req.url === "/v1/draft/export") {
        const body = await readJson();
        const result = PLATFORM_TOOLS.exportDraft(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Route not found" }));
    } catch (err) {
      res.writeHead(Number((err as any)?.statusCode)||400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : String(err),
          ...((err as any)?.proposal ? {proposal:(err as any).proposal}:{}),
          ...((err as any)?.projectId ? {projectId:(err as any).projectId}:{}),
        }),
      );
    }
  });
  let removeConnection:Promise<()=>Promise<void>>|undefined;
  server.on("listening",()=>{if(localCapability&&process.env.STUDIO_NATIVE_INSTANCE){const address=server.address();if(address&&typeof address!=="string"){removeConnection=publishNativeConnection("http://127.0.0.1:"+address.port,localCapability,process.env.STUDIO_NATIVE_INSTANCE);void removeConnection.catch(()=>process.stderr.write("[sidecar] 系统加密连接记录未能保存，CLI/MCP自动连接不可用\n"));}}mediaPoller.start();getShotBatches().start();getStoryboards().start(options.storyboardIntervalMs??5000);});
  server.on("close", () => {
    void removeConnection?.then(remove=>remove()).catch(()=>{});
    mediaPoller.close();
    shotBatches?.close();
    storyboards?.close();
    scheduler.close();
    stock.close();
    batch?.close();
    media?.close();
    ai?.close();
    mastering?.close();
    neowow?.close();
    void closeRequestedGateway?.();
    records?.close();
  });
  return server;
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule || process.argv.includes("--serve")) {
  const port = Number(process.env.SIDECAR_PORT ?? 4320);
  let closeGateway:(()=>Promise<void>)|undefined;
  if(process.env.STUDIO_AUTO_GATEWAY==="1"){
    try{closeGateway=await startEmbeddedGateway();}catch(error){process.stderr.write("[sidecar] 本机模型网关未启动："+String(error)+"\n");}
  }
  const server = createSidecarHttpServer();
  server.on("close",()=>{void closeGateway?.();});
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(
      `[sidecar] Local studio sidecar listening on http://127.0.0.1:${port}\n`,
    );
  });
}
