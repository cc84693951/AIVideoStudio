import {previewLocalMedia} from "./media-preview.js";
import {loadImage} from '@napi-rs/canvas';
import type {StoryboardGeneration} from "./storyboard-generation.js";
import type {ShotGenerationBatches} from "./shot-batches.js";
import {assertShotCondition,type ShotCondition} from "./shot-condition.js";
import {showcaseCatalog,showcaseExample,showcaseFile,showcaseSnapshot} from "./showcase.js";
import {createShopQr,applyBuyingEnding} from "./buying-assets.js";
import type {TrendsService} from "./trends.js";
import {masterVideo} from "./mastering.js";
import type {MasteringService} from "./mastering-service.js";
import {compositionTimeline} from "./compose-options.js";
import {productsApi,storedProduct} from "./products-api.js";
import {charactersApi,characterRows} from "./characters-api.js";
import {referenceCutsApi} from "./reference-cuts-api.js";
import {saveReplicatedClip} from "./replicate-save.js";
import {importNeowowReference} from "./neowow-reference-upload.js";
import type {NeowowCompatibility} from "./neowow-compatibility.js";
import type {MediaProviderSettings} from "./media-provider-settings.js";
import {MediaProviderClient,mediaConnection,mediaPlanDigest} from "./media-provider.js";
import {ExternalMediaTasks,type TaskBinding} from "./external-media-tasks.js";
import { importBackgroundAudio } from "./background-audio.js";
import { freePreviewAudio,configuredSpeechAudio } from "./speech-audio.js";
import { createDubbedSnapshot } from "./dub-script.js";
import { adTemplateApi } from "./ad-template-api.js";
import { listLlmModels,testLlmConnection,generatePublishPack,generateScriptVariants,publicScript } from "./llm-api.js";
import { ProjectMediaService } from "./project-media-service.js";
import { importProjectFile } from "./project-file-import.js";
import { projectSupportApi } from "./project-support-api.js";
import { analyzeReference } from "./reference-analyze.js";
import { ingestProduct } from "./ingest-product.js";
import {
  uploadMedia,
  uploadedPicture,
  persistPictureSource,
} from "./media-ingest.js";
import {
  recordProjectDelivery,
  withProjectDeliveries,
  allProjectDeliveries,
} from "./project-deliveries.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { readFile, realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ProjectSnapshotSchema,
  STYLE_RECIPES,
  VoiceIdSchema,
  SPEECH_VOICES,
  type ProjectSnapshot,
  type ScenarioType,
} from "@platform/contracts";
import { StudioRecordStore } from "./project-store.js";
import {
  savedTimeline,
  shotEditKey,
  assertProjectCopy,
} from "./project-timeline.js";
import { importScript } from "./script-import.js";
import { projectInsights } from "./project-insights.js";
import { StockMediaService } from "./stock-media.js";
import { BatchRenderer } from "./batch-render.js";
import { ScheduleRunner } from "./schedule-runner.js";
import { exportLocalVideo } from "./render-local.js";
import { createProductionAsset } from "./production-assets.js";
import { createDeliveryAsset, subtitleSrt } from "./delivery-assets.js";
import { qualityCheck, repairDelivery } from "./quality-check.js";
import { createNativeFeel } from "./native-feel.js";
import {exportPlatformCopy,previewPlatformCopy} from "./export-platform.js";
import { synthesizeFreeSpeech } from "./free-speech.js";
import { analyzeLocalMedia } from "./media-edit.js";
import {
  registerStudioOutput,
  registeredStudioOutput,
  registerStudioAsset,
  registeredStudioAsset,
} from "./output-registry.js";
import { streamDeliveryVideo, streamLocalFile } from "./delivery-stream.js";

type Context = {
  records: () => StudioRecordStore;
  stock: StockMediaService;
  trends:TrendsService;
  batch: () => BatchRenderer;
  scheduler: ScheduleRunner;
  media:()=>ProjectMediaService;
  ai:()=>ExternalMediaTasks;
  mastering:()=>MasteringService;
  mediaSettings:MediaProviderSettings;
  neowow:()=>NeowowCompatibility;
  shotBatches:()=>ShotGenerationBatches;
  storyboards:()=>StoryboardGeneration;
};
type Project = {
  lane: ScenarioType;
  id: string;
  snapshot: ProjectSnapshot;
  version: number;
  key: string;
};
async function seedProject(body: Record<string, any>, lane: ScenarioType) {
  if (body.snapshot) {
    const snapshot = ProjectSnapshotSchema.parse(body.snapshot),
      id = randomUUID(),
      old = snapshot.sku?.skuId ?? snapshot.topic?.projectId;
    if (snapshot.sku) snapshot.sku.skuId = id;
    if (snapshot.topic) snapshot.topic.projectId = id;
    if (snapshot.timelineOverride) snapshot.timelineOverride.projectId = id;
    snapshot.edits = Object.fromEntries(
      Object.entries(snapshot.edits).map(([key, value]) => [
        key.replace(lane + "/" + old + "/", lane + "/" + id + "/"),
        value,
      ]),
    );
    snapshot.deliveries = [];
    return snapshot;
  }
  const id = randomUUID(),
    title =
      body.productName ??
      body.name ??
      (lane === "commerce" ? "未命名商品" : "未命名主题");
  const base = {
    aspect: "9:16",
    targetDurationSec: body.targetDurationSec,
    variant: -1,
    edits: {},
    stems: {},
    volume: 0.18,
    deliveries: [],
    style: STYLE_RECIPES[3].style,
    direction: {
      category: body.productCategory,
      style: body.style,
      audience: body.audience,
      platform: body.platform,
      referenceStructure: body.referenceStructure,
      videoMode: (
        {
          product_closeup: "product",
          graphic_montage: "mixed",
          scene_demo: "scenario",
          live_presenter: "presenter",
        } as Record<string, string>
      )[body.videoMode],
    },
  };
  const snapshot = ProjectSnapshotSchema.parse(
    lane === "commerce"
      ? {
          ...base,
          sku: {
            skuId: id,
            brandName: body.brandName ?? "未填写品牌",
            productName: title,
            factsText: body.productDescription ?? "",
            officialPriceText: body.price ?? "价格以详情页为准",
            golden3sHook: { headline: title, narration: "请填写开场口播" },
            sellingPoints: [
              {
                key: "point0",
                headline: "请填写真实卖点",
                specBadge: "请补充事实资料",
                narration: "请填写经过核实的卖点内容",
              },
            ],
            closingCta: {
              headline: "查看详情",
              narration: "查看详情再做选择。",
            },
            verifiedNumbers:
              body.verifiedNumbers ??
              (
                title +
                " " +
                (body.productDescription ?? "") +
                " " +
                (body.price ?? "")
              ).match(/[0-9]+(?:[.][0-9]+)?/g) ??
              [],
            aigcDisclosureEnabled: true,
          },
        }
      : {
          ...base,
          topic: {
            projectId: id,
            topicTitle: title,
            verifiedFactsCorpus:body.verifiedFactsCorpus??[body.productDescription??""].filter(Boolean),
            aspectRatio: "9:16",
            openingHook: { headline: title, narration: "请填写开场口播" },
            chapters: [
              {
                chapterKey: "chapter0",
                chapterTitle: "主题内容",
                narration: "请填写主题内容",
                durationSec: 3,
              },
            ],
            closingCta: {
              headline: "了解更多",
              narration: "了解更多相关内容。",
            },
          },
        },
  );
  if (
    snapshot.sku &&
    (Array.isArray(body.productImages) || Array.isArray(body.images))
  ) {
    const sources = z
      .array(
        z.union([
          z.string(),
          z.object({ file: z.string(), name: z.string().optional() }),
        ]),
      )
      .max(5)
      .parse(body.images ?? body.productImages);
    const images = [];
    for (const item of sources) {
      let file = typeof item === "string" ? item : item.file;
      if (file.startsWith("/api/files/"))
        file = decodeURIComponent(file.slice("/api/files/".length));
      else if (
        file.startsWith("http://127.0.0.1:4320/api/files/") ||
        file.startsWith("http://localhost:4320/api/files/")
      )
        file = decodeURIComponent(
          new URL(file).pathname.slice("/api/files/".length),
        );
      else if (/^data:|^https?:/.test(file))
        file = await persistPictureSource(file, lane);
      if (!registeredStudioAsset(file)) throw new Error("请先上传商品图片");
      images.push({
        name:
          typeof item === "object"
            ? (item.name ?? path.basename(file))
            : path.basename(file),
        file,
      });
    }
    snapshot.sku.images = images;
    if (images[0]) {
      snapshot.sku.heroAlphaPngPath = images[0].file;
      snapshot.foreground = {
        ...(await uploadedPicture(images[0].file)),
        name: images[0].name,
      };
    }
  }
  return snapshot;
}
export async function handleCompatibilityApi(
  req: IncomingMessage,
  res: ServerResponse,
  readJson: () => Promise<any>,
  context: Context,
) {
  const url = new URL(req.url ?? "/", "http://127.0.0.1"),
    route = url.pathname,
    method = req.method;
  if (!route.startsWith("/api/")) return false;
  const records = context.records();
  const laneParam = url.searchParams.get("lane");
  const lane = laneParam
    ? z.enum(["commerce", "topic"]).parse(laneParam)
    : "commerce";
  const respond = (value: unknown, status = 200) => {
    res
      .writeHead(status, { "Content-Type": "application/json" })
      .end(JSON.stringify(value));
    return true;
  };
  const key = (lane: ScenarioType, id: string) =>
    lane + "/" + encodeURIComponent(id);
  const libraryKey = (p: Project, kind: string, id = "latest") =>
    kind === "scripts"
      ? p.lane +
        "/library/script-versions-" +
        p.id +
        "/" +
        encodeURIComponent(id)
      : p.lane +
        "/library/project-" +
        encodeURIComponent(p.id) +
        "/" +
        kind +
        "/" +
        encodeURIComponent(id);
  const getEntry = (p: Project, kind: string, id = "latest") =>
    records.get({ lane: p.lane, key: libraryKey(p, kind, id) });
  const get = (p: Project, kind: string, id = "latest") =>
    getEntry(p, kind, id)?.value?.value;
  const put = (p: Project, kind: string, value: unknown, id = "latest") => {
    const location = libraryKey(p, kind, id),
      existing = records.get({ lane: p.lane, key: location });
    records.write({
      records: [
        {
          lane: p.lane,
          key: location,
          expectedVersion: existing?.version ?? 0,
          value: {
            id,
            name: kind === "scripts" ? "接口脚本版本" : kind,
            value,
          },
        },
      ],
    });
    return value;
  };
  const entries = (p: Project, kind: string) =>
    records
      .list({ lane: p.lane, prefix: libraryKey(p, kind, "") })
      .filter((row) => !row.deleted)
      .map((row) =>
        kind === "scripts"
          ? { id: row.value.id, name: row.value.name, project: row.value.value }
          : row.value.value,
      );
  const lookup = (id: string): Project => {
    const lanes: ScenarioType[] = laneParam ? [lane] : ["commerce", "topic"];
    const found = lanes.flatMap((lane) => {
      const row = records.get({ lane, key: key(lane, id) });
      return row && !row.deleted
        ? [
            {
              lane,
              id,
              snapshot: withProjectDeliveries(
                records,
                lane,
                ProjectSnapshotSchema.parse(row.value),
              ),
              version: row.version,
              key: key(lane, id),
            },
          ]
        : [];
    });
    if (found.length !== 1)
      throw new Error(
        found.length ? "项目标识重复，请指定 lane" : "项目不存在",
      );
    return found[0];
  };
  const update = (p: Project, snapshot: ProjectSnapshot) => {
    const current = records.get({ lane: p.lane, key: p.lane });
    const rows = [
      { lane: p.lane, key: p.key, value: snapshot, expectedVersion: p.version },
    ];
    if (
      current &&
      !current.deleted &&
      (current.value.sku?.skuId ?? current.value.topic?.projectId) === p.id
    )
      rows.push({
        lane: p.lane,
        key: p.lane,
        value: snapshot,
        expectedVersion: current.version,
      });
    const saved = records.write({ records: rows });
    p.snapshot = snapshot;
    p.version = saved[0].version;
    return p;
  };
  const summary = (p: Project) => ({
    ...get(p, "metadata"),
    id: p.id,
    lane: p.lane,
    name:
      get(p, "metadata")?.name ??
      p.snapshot.sku?.productName ??
      p.snapshot.topic?.topicTitle,
    productName: p.snapshot.sku?.productName ?? p.snapshot.topic?.topicTitle,
    productDescription:
      p.snapshot.sku?.factsText ??
      p.snapshot.topic?.verifiedFactsCorpus.join("\n"),
    productCategory: p.snapshot.direction?.category,
    videoMode: {
      product: "product_closeup",
      mixed: "graphic_montage",
      scenario: "scene_demo",
      presenter: "live_presenter",
    }[p.snapshot.direction?.videoMode ?? "product"],
    status:
      get(p, "metadata")?.status ??
      (p.snapshot.deliveries.length ? "done" : "draft"),
    videoUrl: p.snapshot.deliveries[0]
      ? "/api/output/" + encodeURIComponent(p.snapshot.deliveries[0].mp4Path)
      : undefined,
    snapshot: p.snapshot,
    updatedAt:records.get({lane:p.lane,key:p.key})?.updatedAt||get(p,"metadata")?.createdAt,
  });
  const delivery = (p: Project, body: any = {}) => {
    const source =
      body.source ??
      (body.compositionId
        ? entries(p, "compositions").find(
            (item: any) => item.id === body.compositionId,
          )?.filePath
        : p.snapshot.deliveries[0]?.mp4Path);
    if (!source) throw new Error("请先合成成片");
    return source as string;
  };
  const fileResult = (result: any) => {
    if (result.file) {
      registerStudioOutput(result.file);
      registerStudioAsset(result.file);
    }
    return {
      ...result,
      filePath: result.file,
      url: result.file
        ? "/api/files/" + encodeURIComponent(result.file)
        : undefined,
      videoUrl: result.mp4Path
        ? "/api/output/" + encodeURIComponent(result.mp4Path)
        : undefined,
    };
  };
  let verifiedShotCondition:ShotCondition|undefined;
  const generationBinding=(body:any):TaskBinding=>{
      if(!body.projectId)return {};
      const p=lookup(z.string().min(1).parse(body.projectId)),selected=String(get(p,"metadata")?.selectedScriptId??"current");
      const scriptId=body.scriptId?String(body.scriptId):selected;
      const archived=scriptId===selected?undefined:entries(p,"scripts").find((item:any)=>item.id===scriptId);
      if(scriptId!==selected&&!archived)throw new Error("脚本版本不属于该工程");
      const timeline=savedTimeline(archived?.project??p.snapshot,p.lane);
      const shot=body.shotId===undefined?undefined:timeline.shots.find(item=>item.shotId===String(body.shotId))??timeline.shots[Number(body.shotId)-1];
      if(body.shotId!==undefined&&!shot)throw new Error("生成任务的分镜不存在");
      if(shot?.referenceCut?.locked&&(route==="/api/ai/image"||route==="/api/ai/video"||route==="/api/neowow"&&body.action==="preview"))throw new Error("当前参考镜头已锁定，请先解锁再生成");
      return {projectId:p.id,lane:p.lane,scriptId,...(verifiedShotCondition?{shotCondition:verifiedShotCondition}:{}),...(shot?{shotId:shot.shotId}:{}),...(body.purpose?{purpose:String(body.purpose).slice(0,100)}:{})};
    };
  if(route==="/api/neowow"){
    if(method==="GET"){
      if(url.searchParams.get("kind")==="text-receipts"){const p=lookup(z.string().parse(url.searchParams.get("projectId")));return respond({texts:context.neowow().listTexts(p.id,p.lane)});}
      if(url.searchParams.get("kind")==="receipts"){const p=lookup(z.string().parse(url.searchParams.get("projectId")));return respond({receipts:context.neowow().list(p.id,p.lane)});}
      return respond(await context.neowow().models(url.searchParams.get("kind")??"",url.searchParams.get("language")??undefined,url.searchParams.get("videoMode")??undefined));
    }
    if(method!=="POST")throw new Error("NeoWoW请求方法无效");
    const auth=typeof req.headers.authorization==="string"?req.headers.authorization:undefined;
    if(url.searchParams.get("upload")==="reference"){
      const projectId=url.searchParams.get("projectId"),targetLane=projectId?lookup(projectId).lane:lane;
      const imported=await importNeowowReference(req,targetLane,url.searchParams.get("ext")??"");
      const result=await context.neowow().upload(imported.file,auth);
      return respond({url:result.url,mediaType:imported.mediaType});
    }
    const body=await readJson();
    if(body.action==="write-text")return respond(await context.neowow().writeText(body,generationBinding(body)));
    if(body.action==="recover-text")return respond(await context.neowow().recoverText(z.string().uuid().parse(body.id),z.string().uuid().parse(body.nodeKey),generationBinding(body)));
    if(body.action==="preview")return respond(await context.neowow().preview(body,generationBinding(body),auth));
    const token=z.string().uuid().parse(body.token);
    if(body.action==="recover")return respond(await context.neowow().recover(token,z.string().min(1).parse(body.taskId),generationBinding(body),auth));
    if(body.action==="submit")return respond(await context.neowow().submit(token,body.confirmed,auth));
    if(body.action==="status")return respond(await context.neowow().status(token,auth));
    throw new Error("NeoWoW操作无效");
  }
  if(route.startsWith("/api/ai/")){
    let body=method==="GET"?{}:await readJson();
    if(route==="/api/ai/settings"){
      if(method==="GET")return respond(await context.mediaSettings.list());
      if(method==="POST")return respond(await context.mediaSettings.save(body));
      if(method==="DELETE")return respond(await context.mediaSettings.remove(z.string().parse(body.id)));
    }
    body=await context.mediaSettings.resolve(body);
    if(body.conditionId){
      const p=lookup(z.string().parse(body.projectId)),condition=get(p,"shot-conditions",z.string().uuid().parse(body.conditionId)) as ShotCondition|undefined;
      if(!condition)throw new Error("链式镜头条件不存在，请重新编译");
      const selected=String(get(p,"metadata")?.selectedScriptId??"current");
      await assertShotCondition(condition,p.snapshot,p.lane,selected,String(body.shotId));
      if(body.kind&&body.kind!=="video"||route==="/api/ai/image")throw new Error("链式首尾帧用于视频生成");
      if(condition.referenceImages?(Boolean(body.imageUrl||body.lastImageUrl)||body.referenceImageUrls&&JSON.stringify(body.referenceImageUrls)!==JSON.stringify(condition.referenceImages)):(body.imageUrl&&body.imageUrl!==condition.firstFrame||body.lastImageUrl&&body.lastImageUrl!==condition.lastFrame||body.referenceImageUrls?.length))throw new Error("当前参考与已编译接缝不一致，请重新编译");
      for(const key of ["firstFrameUrl","lastFrameUrl","referenceImageUrl","referenceImageUrls","referenceVideoUrls","referenceAudioUrls"])if(body.options?.[key]!==undefined)throw new Error("链式条件已管理帧锚点，请移除重复的options参考参数");
      if(body.imageUrls?.length||body.referenceVideoUrls?.length||body.referenceAudioUrls?.length)throw new Error("首尾帧接缝不能混入其他参考模式，请分别核对");
      for(const key of Object.keys(body.options?.input??{}))if(/^(?:(?:first|last|start|end)[_-]?(?:frame|image)|image(?:s|_urls|_url)?$|reference_(?:image|video|audio)|content$)/i.test(key))throw new Error("Input."+key+"与链式帧条件冲突，请移除后核对");
      verifiedShotCondition=condition;body={...body,mode:"image-to-video",imageUrl:condition.referenceImages?undefined:condition.firstFrame,lastImageUrl:condition.referenceImages?undefined:condition.lastFrame,referenceImageUrls:condition.referenceImages};
    }

    const binding=()=>generationBinding(body);
    if(route==="/api/ai/models"&&method==="POST"){
      const providers=z.array(z.object({name:z.string(),connectionId:z.string().optional(),apiKey:z.string().max(4096).optional(),baseUrl:z.string().max(2048).optional()})).max(16).parse(body.providers??[]);
      const results=await Promise.all(providers.map(async provider=>{
        try{const resolved=await context.mediaSettings.resolve({...provider,connectionId:(provider as any).connectionId});const client=new MediaProviderClient(mediaConnection(resolved));const data=await client.models(body.mediaType);return {...data,name:provider.name,status:data.manual?"manual":"ok"};}
        catch(error){return {name:provider.name,status:"error",models:[],message:(error as Error).message};}
      }));
      return respond({models:results.flatMap(result=>result.models),providers:results.map(({models,...status})=>status)});
    }
    if(route==="/api/ai/test-provider"&&method==="POST"){
      try{const data=await new MediaProviderClient(mediaConnection(body)).models();return respond({status:data.manual?"unknown":"ok",message:data.manual?data.message:"已读取平台目录",models:data.models.length});}
      catch(error){const status=(error as any).statusCode;return respond({status:[401,403].includes(status)?"invalid":"unknown",message:(error as Error).message});}
    }
    if(route==="/api/ai/tasks"&&method==="GET"){
      const projectId=url.searchParams.get("projectId")??undefined;
      const p=projectId?lookup(projectId):undefined;
      return respond({tasks:context.ai().list(projectId,url.searchParams.get("active")==="1"||!projectId&&url.searchParams.get("all")!=="1",p?.lane??(laneParam?lane:undefined))});
    }
    if(route==="/api/ai/tasks"&&method==="POST")return respond(context.ai().bind(z.string().parse(body.rowId),binding()));
    if((route==="/api/ai/image"||route==="/api/ai/video")&&method==="POST")return respond(await context.ai().submit(body,route.endsWith("/image")?"image":"video",binding()));
    if((route==="/api/ai/status"||route==="/api/ai/video/task")&&method==="POST"){
      if(body.attach===true||body.attachReplica===true)context.ai().attach(body,binding());
      return respond(await context.ai().poll(body));
    }
    if(route==="/api/ai/recover"&&method==="POST")return respond(context.ai().attach(body,binding()));
    if(route==="/api/ai/plan"&&method==="POST"){
      binding();const client=new MediaProviderClient(mediaConnection(body));const prepared=await client.prepare(body,body.kind==="video"?"video":"image");
      return respond({...prepared,shotCondition:verifiedShotCondition,schemaDocument:undefined,planDigest:mediaPlanDigest(prepared),paidSubmission:false});
    }
    throw Object.assign(new Error("AI接口或请求方法不存在"),{statusCode:404});
  }
  if(route!=="/api/characters/upload"&&(route==="/api/characters"||route.startsWith("/api/characters/"))){
    const body=method==="GET"?{}:await readJson();
    const result=await charactersApi(route,method,body,{lane,records,ai:context.ai,settings:context.mediaSettings});
    return respond(result,result.pending?202:200);
  }
  if(route.startsWith("/api/ad-template/")){
    const body=method==="GET"?{}:await readJson();
    const result=await adTemplateApi(route,method,body,lane,records);
    if(result!==undefined)return respond(result);
  }
  if(method==="POST"&&["/api/llm/models","/api/llm/test","/api/llm/publish","/api/llm/script","/api/topic/script"].includes(route)){
    const body=await readJson();
    if(route==="/api/llm/models")return respond(await listLlmModels(body));
    if(route==="/api/llm/test")return respond(await testLlmConnection(body));
    if(route==="/api/llm/publish"){
      const owner=body.projectId?lookup(body.projectId):undefined,pack=await generatePublishPack(body);
      const project=owner?.snapshot??await seedProject({...body,productName:body.productName??body.title},"commerce");
      const current=savedTimeline(project,owner?.lane??"commerce");
      const copy=[...pack.titles,pack.caption,pack.description,pack.coverText,...pack.hashtags,pack.commentKit.pinned,...pack.commentKit.objections.flatMap(item=>[item.q,item.a])].join("\n");
      assertProjectCopy(project,{...current,shots:current.shots.map((shot,index)=>index?shot:{...shot,narration:copy})});
      if(owner){
        put(owner,"publish-packs",pack,randomUUID());
        update(owner,{...owner.snapshot,publish:{...owner.snapshot.publish,[body.platform??"抖音"]:pack}});
      }
      return respond(pack);
    }
    const targetLane=route==="/api/topic/script"?"topic":"commerce";
    let owner=body.projectId?lookup(body.projectId):undefined;
    if(owner&&owner.lane!==targetLane)throw Object.assign(new Error("项目管线不匹配，不能覆盖另一类业务"),{statusCode:409});
    if(!owner&&targetLane==="topic"){
      const topic=z.string().trim().min(1).max(3000).parse(body.topic);
      const snapshot=await seedProject({productName:topic.slice(0,200),productDescription:body.facts??topic,targetDurationSec:body.targetDuration},"topic");
      records.saveProject({lane:"topic",value:snapshot});
      owner=lookup(snapshot.topic!.projectId);
    }
    let project=owner?.snapshot??await seedProject(body,targetLane);
    if(project.sku){
      project={...project,sku:{...project.sku,productName:body.productName??project.sku.productName,factsText:body.productDescription??project.sku.factsText,
        verifiedNumbers:[...new Set([...project.sku.verifiedNumbers,...(String(body.productDescription??"").match(/[0-9]+(?:[.][0-9]+)?/g)??[])])]}};
    }
    if(project.topic)project={...project,topic:{...project.topic,topicTitle:body.topic??project.topic.topicTitle,verifiedFactsCorpus:body.facts?[String(body.facts)]:project.topic.verifiedFactsCorpus}};
    let result;
    try{result=await generateScriptVariants(project,targetLane,body);}
    catch(error){throw Object.assign(new Error((error as Error).message),{statusCode:502,projectId:owner?.id});}
    const ids=result.variants.map(()=>randomUUID());
    if(owner){
      const versionRows=result.variants.map((value,index)=>({lane:owner!.lane,key:libraryKey(owner!,"scripts",ids[index]),expectedVersion:0,value:{id:ids[index],name:String.fromCharCode(65+index)+" · "+(value.direction?.style??"脚本版本"),value}}));
      const writes=[...versionRows,{lane:owner.lane,key:owner.key,expectedVersion:owner.version,value:result.variants[0]}] as any[];
      const workspace=records.get({lane:owner.lane,key:owner.lane});
      if(workspace&&!workspace.deleted&&(workspace.value.sku?.skuId??workspace.value.topic?.projectId)===owner.id)writes.push({lane:owner.lane,key:owner.lane,expectedVersion:workspace.version,value:result.variants[0]});
      const metaKey=libraryKey(owner,"metadata"),metaRow=records.get({lane:owner.lane,key:metaKey});
      writes.push({lane:owner.lane,key:metaKey,expectedVersion:metaRow?.version??0,value:{id:"latest",name:"metadata",value:{...get(owner,"metadata"),selectedScriptId:ids[0],status:"scripting"}}});
      try{records.write({records:writes});}catch(error){
        if(!(error instanceof Error)||!error.message.includes("其他窗口更新"))throw error;
        records.write({records:versionRows});
        throw Object.assign(new Error("项目已变化；生成结果已保存为脚本版本，请刷新后选择"),{statusCode:409,projectId:owner.id});
      }
    }
    return respond({projectId:owner?.id,scripts:result.variants.map((value,index)=>publicScript(value,targetLane,ids[index],index,index===0)),analysis:{productName:project.sku?.productName,providedFacts:project.sku?.factsText??project.topic?.verifiedFactsCorpus,source:"user-provided"},modelUsed:result.model});
  }
  if (route === "/api/replicate/analyze" && method === "POST")
    return respond(await analyzeReference({...await readJson(),lane}));
  if (route === "/api/ingest/product" && method === "POST")
    return respond(await ingestProduct(await readJson()));
  if (route === "/api/tasks" && method==="GET")return respond({tasks:context.media().queue.list()});
  if(route==="/api/trends"&&method==="GET")return respond(await context.trends.get(url.searchParams));
  if (route === "/api/health")
    return respond({ status: "ok", service: "studio", version: "0.3.0" });
  if (
    /^\/api\/(?:files|output)\//.test(route) &&
    ["GET", "HEAD"].includes(method ?? "")
  ) {
    const source = await realpath(
      decodeURIComponent(route.replace(/^\/api\/(?:files|output)\//, "")),
    );
    if (!registeredStudioOutput(source) && !registeredStudioAsset(source)){
      const normalize=(file:string)=>process.platform==="win32"?path.resolve(file).toLowerCase():path.resolve(file);
      const known=(value:any):boolean=>!!value&&typeof value==="object"&&Object.entries(value).some(([key,item])=>typeof item==="string"&&["visualAssetPath","assetPath","heroAlphaPngPath","file","plateVideoPath"].includes(key)?path.isAbsolute(item)&&normalize(item)===normalize(source):typeof item==="object"&&known(item));
      const referenced=(["commerce","topic"] as const).some(lane=>records.projectData({lane}).some(row=>known(row.value)));
      if(!referenced||!/[.](png|jpe?g|webp|mp4|mov|mkv|webm|m4v)$/i.test(source))throw new Error("文件尚未登记在此工作台");
      await previewLocalMedia({file:source});
    }
    const types: Record<string, string> = {
      ".json":"application/json; charset=utf-8",
      ".srt":"application/x-subrip; charset=utf-8",
      ".zip":"application/zip",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".svg": "image/svg+xml",
      ".webp": "image/webp",
      ".wav": "audio/wav",
      ".aac": "audio/aac",
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
      ".ogg": "audio/ogg",
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mov": "video/quicktime",
      ".mkv": "video/x-matroska",
    };
    if(path.extname(source).toLowerCase()===".svg"){res.setHeader("Content-Security-Policy","sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");res.setHeader("Content-Disposition","attachment; filename=original.svg");}
    await streamLocalFile(
      req,
      res,
      source,
      types[path.extname(source).toLowerCase()] ?? "application/octet-stream",
    );
    return true;
  }
  if (
    ["/api/upload", "/api/products/upload", "/api/characters/upload"].includes(route) &&
    method === "POST"
  ) {
    const result = await uploadMedia(req, readJson, {
      imagesOnly: route !== "/api/upload",
      characterReferences: route === "/api/characters/upload",
      resolveLane: (fields) => {
        if (laneParam) return lane;
        if (fields.projectId) {
          try {
            return lookup(fields.projectId).lane;
          } catch {}
        }
        return "commerce";
      },
    });
    return respond(result, 201);
  }
  if(route==="/api/products"||route.startsWith("/api/products/")){
    const body=method==="GET"?{}:await readJson();
    return respond(await productsApi(route,method,body,lane,records),method==="POST"?201:200);
  }
  if(route==="/api/examples"&&method==="GET")return respond(showcaseCatalog());
  const exampleRoute=/^\/api\/examples\/([^/]+)\/(thumbnail|preview|create)$/.exec(route);
  if(exampleRoute){
    const item=showcaseExample(exampleRoute[1]);
    if(exampleRoute[2]!=="create"&&(method==="GET"||method==="HEAD")){
      const kind=exampleRoute[2] as "thumbnail"|"preview";
      await streamLocalFile(req,res,await showcaseFile(item.id,kind),kind==="preview"?"video/mp4":item.image.endsWith("png")?"image/png":"image/jpeg");return true;
    }
    if(exampleRoute[2]==="create"&&method==="POST"){
      const body=await readJson();
      if(body.lane&&body.lane!==item.lane)throw new Error("示例属于另一条制作管线");
      const seed=await seedProject({productName:item.title,productDescription:item.facts,verifiedFactsCorpus:[item.facts]},item.lane);
      const snapshot=await showcaseSnapshot(item.id,seed),saved=records.saveProject({lane:item.lane,value:snapshot});
      const id=snapshot.sku?.skuId??snapshot.topic!.projectId,p={lane:item.lane,id,snapshot,key:key(item.lane,id),version:saved[1].version};
      put(p,"metadata",{name:item.title,sourceType:"example",exampleId:item.id,createdAt:new Date().toISOString()});
      put(p,"scripts",snapshot,randomUUID());return respond(summary(p),201);
    }
    throw new Error("不支持的示例操作");
  }
  if (route === "/api/project") {
    if (method === "GET")
      return respond(
        records.projectData({ lane }).map((row) =>
          summary({
            lane,
            id: row.value.sku?.skuId ?? row.value.topic!.projectId,
            snapshot: withProjectDeliveries(records, lane, row.value),
            key: row.key,
            version: row.version,
          }),
        ),
      );
    if (method === "POST") {
      const body = await readJson(),
        requested = z.enum(["commerce", "topic"]).parse(body.lane ?? lane),
        snapshot = await seedProject(body, requested);
      if(body.productId){
        if(requested!=="commerce")throw new Error("商品资料不能绑定主题工程");
        const product=storedProduct(records,z.string().parse(body.productId)).value.value;
        snapshot.sku={...product.sku,skuId:snapshot.sku!.skuId};
        snapshot.foreground=product.picture;
        snapshot.direction={...snapshot.direction,category:product.category,audience:body.audience??product.targetAudience};
      }
      const actor=body.characterId?characterRows({lane:requested,records}).find(item=>item.id===body.characterId):body.videoMode==="live_presenter"?characterRows({lane:requested,records}).find(item=>item.isDefault):undefined;
      if(body.characterId&&!actor)throw new Error("请选择当前管线的人物");
      if(actor){snapshot.direction={...snapshot.direction,presenter:actor};snapshot.style={...(snapshot.style??STYLE_RECIPES[3].style),voice:actor.voice,voiceRate:actor.voiceProfile?.speed??1};}
      const saved = records.saveProject({ lane: requested, value: snapshot }),
        id = snapshot.sku?.skuId ?? snapshot.topic!.projectId,
        p = {
          lane: requested,
          id,
          snapshot,
          key: key(requested, id),
          version: saved[1].version,
        };
      put(p, "metadata", {
        name: body.name,
        characterId:actor?.id,
        productId:body.productId,
        sourceType: body.sourceType,
        sourceVideoUrl: body.sourceVideoUrl,
        shopUrl: body.shopUrl,
        createdAt: new Date().toISOString(),
      });
      return respond(summary(p), 201);
    }
  }
  if (route === "/api/works" && method === "GET")
    return respond(
      allProjectDeliveries(records, lane).map((item) => ({
        ...item,
        videoUrl: "/api/output/" + encodeURIComponent(item.mp4Path),
      })),
    );
  if (route === "/api/stock/search") {
    const body =
      method === "GET"
        ? Object.fromEntries(url.searchParams)
        : await readJson();
    const source = body.provider ?? body.source ?? "openverse",
      query = body.query ?? body.q;
    if (source !== "all")
      return respond(
        await context.stock.search({
          query,
          provider: source,
          type: body.type ?? "image",
          creator: body.creator,
        }),
      );
    return respond(await context.stock.searchAll({query, type: body.type ?? "image", creator: body.creator, limit: body.limit}));
  }
  if (route === "/api/media/analyze" && method === "POST")
    return respond(await analyzeLocalMedia(await readJson()));
  if(route==="/api/tts/free"||route==="/api/tts"){
    if(method==="GET"&&route==="/api/tts/free")return respond({voices:SPEECH_VOICES,default:"zh-CN-XiaoxiaoNeural",defaultVoice:"zh-CN-XiaoxiaoNeural"});
    if(method==="POST"){
      const body=await readJson(),result=route==="/api/tts/free"?await freePreviewAudio(body):await configuredSpeechAudio(body);
      res.writeHead(200,{"Content-Type":result.contentType,"Content-Length":result.bytes.length,"Cache-Control":"no-store"}).end(result.bytes);return true;
    }
  }
  if (route === "/api/batch"){
    const productionView=(batch:any)=>{
      const jobs=context.batch().list(),items=batch.items.map((item:any)=>{
        const rendered=jobs.filter(job=>item.result?.jobs?.includes(job.id)),status=item.status!=="queued"?item.status:rendered.length&&rendered.every(job=>job.status==="succeeded")?"done":rendered.find(job=>["failed","interrupted","cancelled"].includes(job.status))?.status??"rendering";
        return {...item,status,jobs:rendered,delivery:rendered.find(job=>job.result?.mp4Path)?.result};
      });
      return {...batch,items,completed:items.filter((item:any)=>item.status==="done").length,status:batch.stopped||items.every((item:any)=>["done","cancelled"].includes(item.status))&&items.some((item:any)=>item.status==="cancelled")?"cancelled":items.every((item:any)=>item.status==="done")?"done":items.some((item:any)=>["failed","interrupted"].includes(item.status))?"attention":"running"};
    };
    if(method==="GET")return respond(url.searchParams.get("kind")==="production"?context.scheduler.productionBatches(lane).map(productionView):context.batch().list());
    const body=await readJson(),token=req.headers.authorization?.replace(/^Bearer /,"");
    if(method==="POST"&&body.projectKeys)return respond(productionView(context.scheduler.createProductionBatch({...body,lane:body.lane??lane},token)),202);
    if(method==="PATCH"&&body.kind==="production"){
      const batch=context.scheduler.productionBatches(lane).find(item=>item.id===body.id);if(!batch)throw new Error("批次不属于当前管线");
      for(const job of context.batch().list().filter(job=>batch.items.some((item:any)=>item.result?.jobs?.includes(job.id)))){
        if(body.action==="cancel"&&job.status==="pending")context.batch().update({id:job.id,action:"cancel"});
      }
      return respond(productionView(context.scheduler.productionBatchAction(body,token)));
    }
    return respond(method==="PATCH"?context.batch().update(body):context.batch().add(body));
  }
  if (route.startsWith("/api/insights/") && method === "GET")
    return respond(projectInsights({ lane }, records.projectData({ lane })));
  const match = /^\/api\/project\/([^/]+)(?:\/(.+))?$/.exec(route);
  if (!match) return false;
  const p = lookup(decodeURIComponent(match[1])),
    action = match[2] ?? "",
    body =
      (["media","materials","bgm"].includes(action)&&method==="POST"&&!req.headers["content-type"]?.startsWith("application/json")) ||
      method === "GET" ||
      method === "HEAD" ||
      (method === "DELETE" && !req.headers["content-type"])
        ? {}
        : await readJson();
  const timeline = () => savedTimeline(p.snapshot, p.lane);
  const supportContext=()=>({id:p.id,lane:p.lane,snapshot:p.snapshot,records,timeline,get:(kind:string,id?:string)=>get(p,kind,id),put:(kind:string,value:any,id?:string)=>put(p,kind,value,id),entries:(kind:string)=>entries(p,kind),update:(snapshot:ProjectSnapshot)=>update(p,snapshot)});
  if(["storyboard-grid","storyboard-film"].includes(action)&&(method==="GET"||body.local!==true)){
    const service=context.storyboards(),auth=typeof req.headers.authorization==="string"?req.headers.authorization:undefined;
    if(method==="GET")return respond({plans:service.list(p.lane,p.id)});
    if(method!=="POST")throw new Error("AI分镜操作仅支持GET或POST");
    const film=action==="storyboard-film",implicit=body.action===undefined,operation=body.action??(body.confirmed===true?"confirm":"preview");
    Object.assign(body,{action:operation,planId:body.planId??body.storyboardPlanId??body.gridId});
    if(implicit&&operation==="confirm")z.string().uuid().parse(body.quoteToken);
    if(film){
      const id=z.string().uuid().parse(body.planId);
      if(operation==="preview")return respond(await service.previewVideo(p.lane,p.id,id,body,auth));
      if(operation==="confirm")return respond(await service.confirmVideo(p.lane,p.id,id,body.confirmed,auth,body.quoteToken));
      if(operation==="status")return respond(await service.queryVideo(p.lane,p.id,id,auth));
      if(operation==="adopt")return respond(await service.adoptVideo(p.lane,p.id,id));
      if(operation==="resume")return respond(await service.resume(p.lane,p.id,id,auth));
      if(operation==="recover")return respond(await service.recover(p.lane,p.id,id,"video",z.string().min(1).max(200).parse(body.taskId),auth));
      throw new Error("整片操作无效，请使用preview、confirm、status、adopt、recover或resume");
    }
    if(body.action==="preview"){await projectSupportApi("script-judge","POST",{scriptId:"current",autoApply:true},url,supportContext());return respond(await service.prepare(p.lane,p.id,body,auth));}
    const id=z.string().uuid().parse(body.planId);
    if(body.action==="image-preview")return respond(await service.refreshImageQuote(p.lane,p.id,id,auth));
    if(body.action==="resume")return respond(await service.resume(p.lane,p.id,id,auth));
      if(body.action==="confirm")return respond(await service.confirm(p.lane,p.id,id,body.confirmed,auth,body.quoteToken));
    if(body.action==="status")return respond(await service.query(p.lane,p.id,id,auth));
    if(body.action==="adopt")return respond(await service.adopt(p.lane,p.id,id));
    if(body.action==="video-preview")return respond(await service.previewVideo(p.lane,p.id,id,body,auth));
    if(body.action==="video-confirm")return respond(await service.confirmVideo(p.lane,p.id,id,body.confirmed,auth,body.quoteToken));
    if(body.action==="video-status")return respond(await service.queryVideo(p.lane,p.id,id,auth));
    if(body.action==="recover")return respond(await service.recover(p.lane,p.id,id,z.enum(["actor","image","video"]).parse(body.kind),z.string().min(1).max(200).parse(body.taskId),auth));
    if(body.action==="adopt-video")return respond(await service.adoptVideo(p.lane,p.id,id));
    throw new Error("AI分镜操作无效");
  }
  if(action==="dynamic-batches"){
    if(method==="GET")return respond({batches:context.shotBatches().list(p.lane,p.id)});
    if(method==="POST"){await projectSupportApi("script-judge","POST",{scriptId:"current",autoApply:true},url,supportContext());return respond(await context.shotBatches().prepare(p.id,p.lane,body),201);}
  }
  const shotBatchAction=/^dynamic-batches\/([^/]+)(?:\/(confirm|resume|cancel))?$/.exec(action);
  if(shotBatchAction){
    const id=z.string().uuid().parse(shotBatchAction[1]),service=context.shotBatches(),batch=service.get(p.lane,id);
    if(batch.projectId!==p.id)throw new Error("逐镜批次属于其他工程");
    if(method==="GET")return respond(batch);
    if(method==="POST"&&shotBatchAction[2]==="confirm")return respond(service.confirm(p.lane,id,body));
    if(method==="POST"&&shotBatchAction[2]==="resume")return respond(await service.resume(p.lane,id));
    if(method==="POST"&&shotBatchAction[2]==="cancel")return respond(service.cancel(p.lane,id));
    throw new Error("逐镜批次操作无效");
  }
  if (!action) {
    if (method === "GET") return respond(summary(p));
    if (method === "DELETE") {
      records.remove({ lane: p.lane, key: p.key });
      return respond({ success: true });
    }
    if (method === "PATCH") {
      const next = body.snapshot
        ? ProjectSnapshotSchema.parse(body.snapshot)
        : structuredClone(p.snapshot);
      if (next.sku) {
        if (body.productName) next.sku.productName = String(body.productName);
        if (body.productDescription !== undefined)
          next.sku.factsText = String(body.productDescription);
      }
      if (next.topic && body.productName)
        next.topic.topicTitle = String(body.productName);
      if(body.characterId!==undefined){
        const actor=body.characterId===null||body.characterId===""?undefined:characterRows({lane:p.lane,records}).find(item=>item.id===body.characterId);
        if(body.characterId&&!actor)throw new Error("人物不存在或属于另一管线");
        next.direction={...next.direction,presenter:actor?actor:undefined};
        if(actor)next.style={...(next.style??STYLE_RECIPES[3].style),voice:actor.voice,voiceRate:actor.voiceProfile?.speed??1};
      }
      if (body.productCategory)
        next.direction = {
          ...next.direction,
          category: String(body.productCategory),
        };
      update(p, next);
      const meta = { ...get(p, "metadata") };
      for (const field of [
        "name",
        "shopUrl",
        "affiliateCode",
        "productId",
        "brandId",
        "templateId",
        "sourceType",
        "sourceVideoUrl",
        "characterId",
        "status",
      ])
        if (body[field] !== undefined) meta[field] = body[field];
      put(p, "metadata", meta);
      return respond(summary(p));
    }
  }
  if(action==="bgm"&&method==="POST"){
    const result=await importBackgroundAudio(req,body,p.lane);put(p,"bgm",result,randomUUID());
    const volume=typeof body.volume==="number"?Math.max(0,Math.min(1,body.volume)):(p.snapshot.volume||.18);
    update(p,{...p.snapshot,stems:{...p.snapshot.stems,bgmFilePath:result.file},volume,style:{...(p.snapshot.style??STYLE_RECIPES[3].style),bgmMood:p.snapshot.style?.bgmMood==="none"?"warm_lifestyle":p.snapshot.style?.bgmMood??"warm_lifestyle",bgmVolume:volume}});
    return respond(result);
  }
  if(["media","materials"].includes(action)){
    if(method==="POST"){
      if(action==='materials'&&req.headers['content-type']?.startsWith('multipart/form-data')){
        const uploaded=await uploadMedia(req,readJson,{projectId:p.id,resolveLane:fields=>{if(fields.projectId!==p.id||fields.lane&&fields.lane!==p.lane)throw new Error('上传素材不属于当前工程或管线');return p.lane;},validateFile:async file=>{const metadata=await analyzeLocalMedia({file});if(/\.(png|jpe?g|webp)$/i.test(file)){const image=metadata.streams.find((stream:any)=>stream.codec_type==='video');if(!image?.width||!image.height||image.width*image.height>48*1024**2)throw new Error('图片尺寸无效或超过4800万像素');await loadImage(file);}}});
        const materials=uploaded.files.map(file=>({...file,projectId:p.id,originalName:file.name,sizeBytes:file.size,kind:file.type,status:'imported',tags:[],createdAt:new Date().toISOString()}));
        records.write({records:materials.map(material=>({lane:p.lane,key:libraryKey(p,'materials',material.id),expectedVersion:0,value:{id:material.id,name:material.name,value:material}}))});
        return respond({materials,uploaded:materials});
      }
      const source=await importProjectFile(req,body,p.lane,p.id,action as "media"|"materials");
      if(action==="media"){context.media().addSource(p,source);return respond({source},201);}
      put(p,"materials",source,source.id);return respond({materials:[source],uploaded:[source]});
    }
    if(action==="media"&&method==="GET")return respond(context.media().listSources(p));
    if(action==="materials"&&method==="GET")return respond({materials:entries(p,"materials")});
    if(action==="materials"&&method==="PATCH"){
      const existing=entries(p,"materials").find(item=>item.id===body.id||item.name===body.name);
      if(!existing)throw new Error("素材不存在");
      const tags=z.array(z.string().trim().min(1).max(32)).max(12).parse(body.tags??existing.tags??[]);
      const name=z.string().min(1).max(240).refine(value=>!/[\\/]/.test(value),"名称不能包含路径").parse(body.newName??body.displayName??existing.name);
      const material={...existing,name,tags,updatedAt:new Date().toISOString()};put(p,"materials",material,existing.id);return respond({material});
    }
  }
  const imported=/^media\/([^/]+)\/(audio|transcript|edit|clips|timeline|batch)$/.exec(action);
  if(imported){
    const media=context.media(),id=decodeURIComponent(imported[1]),operation=imported[2];
    if(operation==="audio"&&method==="GET"){const audio=await media.audio(p,id);await streamLocalFile(req,res,audio.file,audio.type);return true;}
    if(operation==="transcript"&&method==="POST")return respond(media.transcribe(p,id,body),202);
    if(operation==="edit"&&method==="GET")return respond(media.inspect(p,id,url));
    if(operation==="edit"&&method==="POST")return respond(media.edit(p,id,body),body.action==="preview"||body.action==="cancel"?200:202);
    if(operation==="clips"&&method==="GET")return respond(media.clips(p,id,url));
    if(operation==="batch"&&method==="POST")return respond(media.batch(p,id,body),body.action==="preview"?200:202);
    if(operation==="timeline"&&method==="POST"){
      const result=media.timeline(p,id,body);if(body.inline===true)return respond(result);
      res.writeHead(200,{"Content-Type":result.mimeType,"Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(result.fileName),"Cache-Control":"private, no-store"}).end(result.content);return true;
    }
  }

  if(action==="reference-cuts"){
    const metaRow=getEntry(p,"metadata"),oldMetadata=get(p,"metadata")??{};
    const result=await referenceCutsApi(method,body,{id:p.id,lane:p.lane,snapshot:p.snapshot,metadata:oldMetadata,versions:entries(p,"scripts"),assets:entries(p,"assets"),timeline:timeline(),
      commit:(snapshot,changes)=>{
        const changesByKey=new Map<string,{kind:string;id:string;name:string;value:any}>();
        for(const version of changes.versions)changesByKey.set(libraryKey(p,"scripts",version.id),{kind:"scripts",id:version.id,name:version.name,value:version.snapshot});
        for(const asset of changes.assets)changesByKey.set(libraryKey(p,"assets",asset.id),{kind:"assets",id:asset.id,name:"assets",value:asset});
        const writes:any[]=[{lane:p.lane,key:p.key,value:ProjectSnapshotSchema.parse(snapshot),expectedVersion:p.version},{lane:p.lane,key:libraryKey(p,"metadata"),value:{id:"latest",name:"metadata",value:changes.metadata},expectedVersion:metaRow?.version??0}];
        const cursor=records.get({lane:p.lane,key:p.lane});
        if(cursor&&!cursor.deleted&&(cursor.value.sku?.skuId??cursor.value.topic?.projectId)===p.id)writes.push({lane:p.lane,key:p.lane,value:snapshot,expectedVersion:cursor.version});
        for(const [key,item] of changesByKey)writes.push({lane:p.lane,key,value:{id:item.id,name:item.name,value:item.value},expectedVersion:getEntry(p,item.kind,item.id)?.version??0});
        const written=records.write({records:writes});p.snapshot=snapshot;p.version=written[0].version;
      }});
    return respond(result);
  }
  const supported=await projectSupportApi(action,method,body,url,supportContext());
  if(supported){
    if(supported.type){res.writeHead(200,{"Content-Type":supported.type}).end(supported.value);return true;}
    return respond(supported.value);
  }
  if(action==="dub"&&method==="POST"){
    const result=await createDubbedSnapshot(p.snapshot,p.lane,body),sourceId=randomUUID(),id=randomUUID();
    const title=typeof body.title==="string"&&body.title.trim()?body.title.trim().slice(0,80):"["+result.targetLang+"] "+timeline().title;
    records.write({records:[{lane:p.lane,key:libraryKey(p,"scripts",sourceId),expectedVersion:0,value:{id:sourceId,name:"翻译前的脚本",value:p.snapshot}},{lane:p.lane,key:libraryKey(p,"scripts",id),expectedVersion:0,value:{id,name:title,value:result.snapshot}}]});
    const sourceScript=get(p,"metadata")?.selectedScriptId??"current",originalTimeline=timeline();
    for(const asset of entries(p,"assets").filter((asset:any)=>asset.scriptId===sourceScript&&originalTimeline.shots.some(shot=>shot.shotId===asset.timelineShotId&&shot.visualAssetPath===asset.localFile))){
      const takeId=randomUUID();put(p,"assets",{...asset,id:takeId,scriptId:id,createdAt:new Date().toISOString()},takeId);
    }
    try{update(p,result.snapshot);}catch(error){throw Object.assign(new Error("项目已变化，翻译结果已保存为脚本版本，请刷新选择"),{statusCode:409});}
    put(p,"metadata",{...get(p,"metadata"),selectedScriptId:id});
    return respond({scriptId:id,version:entries(p,"scripts").length,targetLang:result.targetLang,shots:result.shots,recommendedVoice:result.recommendedVoice});
  }
  if (action === "import-script" && method === "POST") {
    const data = z
      .object({
        script: z.string().min(1),
        title: z.string().default("手写脚本"),
      })
      .parse(body);
    const id = randomUUID();
    put(p, "scripts", p.snapshot, id);
    update(p, importScript(p.snapshot, p.lane, data.script, data.title));
    return respond({ success: true, script: timeline(), project: summary(p) });
  }
  if (action === "scripts") {
    if (method === "GET")
      return respond([
        {...publicScript(p.snapshot,p.lane,"current",0,!get(p,"metadata")?.selectedScriptId),timeline:timeline()},
        ...entries(p,"scripts").map((entry:any,index:number)=>({...publicScript(entry.id===get(p,"metadata")?.selectedScriptId?p.snapshot:ProjectSnapshotSchema.parse(entry.project),p.lane,entry.id,index,entry.id===get(p,"metadata")?.selectedScriptId),title:entry.name})),
      ]);
    if (method === "PATCH") {
      if (body.selectedScriptId && body.selectedScriptId !== "current") {
        const version = get(p, "scripts", body.selectedScriptId);
        if (!version) throw new Error("脚本版本不存在");
        update(p, ProjectSnapshotSchema.parse(version.project ?? version));
        put(p,"metadata",{...get(p,"metadata"),selectedScriptId:body.selectedScriptId});
      } else if (Array.isArray(body.shotTexts)) {
        if(body.scriptId&&body.scriptId!=="current"&&body.scriptId!==get(p,"metadata")?.selectedScriptId)throw Object.assign(new Error("当前脚本版本已切换，请先选择目标脚本后再修改"),{statusCode:409});
        const current = timeline(),
          edits = { ...p.snapshot.edits };
        for (const patch of body.shotTexts) {
          const shot =
            current.shots.find((item) => item.shotId === patch.shotId) ??
            current.shots[Number(patch.shotId) - 1];
          if (!shot) throw new Error("分镜不存在");
          const key = shotEditKey(
            p.lane,
            current,
            shot.shotId,
            Boolean(p.snapshot.timelineOverride),
          );
          edits[key] = {
            ...edits[key],
            ...(typeof patch.narration === "string"
              ? { narration: patch.narration }
              : {}),
            ...(typeof patch.description === "string"?{description:patch.description}:{}),
            ...(typeof patch.camera==="string"?{description:[patch.description??shot.description,patch.camera].filter(Boolean).join("\n")}:{}),
            ...(typeof patch.headline === "string"
              ? { headline: patch.headline }
              : {}),
            ...(typeof patch.text === "string"
              ? { narration: patch.text }
              : {}),
          };
        }
        update(p, { ...p.snapshot, edits, captions: undefined });
      } else throw new Error("请选择脚本版本或提供逐镜修改");
      return respond({ success: true, script: timeline() });
    }
  }
  if (action === "stock-fill" && method === "POST") {
    const current = timeline(),
      result = await context.stock.fillTimeline({
        timeline: current,
        provider: body.provider ?? body.source ?? "all",
        preferredType: body.preferredType ?? body.footage ?? "auto",
        useLocal: body.useLocal ?? true,
      }),
      edits = { ...p.snapshot.edits };
    for (const item of result.assignments)
      if (item.file) {
        const key = shotEditKey(
          p.lane,
          current,
          item.shotId,
          Boolean(p.snapshot.timelineOverride),
        );
        edits[key] = { ...edits[key], visualAssetPath: item.file };
      }
    update(p, { ...p.snapshot, edits });
    return respond(result);
  }
  if(action==="replicate/save"&&method==="POST"){
    const result=await saveReplicatedClip(z.string().url().parse(body.videoUrl),p.lane,p.id);
    const existing=entries(p,"compositions").find((item:any)=>item.replicaSourceId===result.id);
    if(existing)return respond({compositionId:existing.id,url:existing.videoUrl,fileName:result.fileName});
    const id=randomUUID(),videoUrl="/api/output/"+encodeURIComponent(result.file);
    const record={...result,id,projectId:p.id,status:"done",filePath:result.file,mp4Path:result.file,videoUrl,replicaSourceId:result.id};
    put(p,"compositions",record,id);
    recordProjectDelivery(timeline(),{title:timeline().title,mp4Path:result.file,zipArchivePath:"",compositionId:id,aigcBadge:false,sourceType:"replicate"});
    return respond({compositionId:id,url:videoUrl,fileName:result.fileName});
  }
  const registerPipelineCompositions=()=>{
    const runId=get(p,"pipeline")?.runId,run=context.scheduler.list().runs.find(item=>item.id===runId);
    const existing=entries(p,"compositions");
    for(const job of context.batch().list().filter(item=>run?.result?.jobs?.includes(item.id))){
      if(existing.some((item:any)=>item.queueTaskId===job.id))continue;
      put(p,"compositions",{id:job.id,compositionId:job.id,projectId:p.id,scriptId:run!.id,status:job.status,queueTaskId:job.id,createdAt:job.created},job.id);
    }
  };
  const compositions=()=>{registerPipelineCompositions();return entries(p,"compositions").map((record:any)=>{
    if(!record.queueTaskId||record.status==="done")return record;
    const task=record.queueKind==="mastering"?context.mastering().get(record.queueTaskId):context.batch().list().find(item=>item.id===record.queueTaskId);if(!task)return record;
    const result=task.result??{},status=task.status==="succeeded"?"done":task.status;
    const next={...record,...result,status,error:task.error,...(result.mp4Path?{filePath:result.mp4Path,videoUrl:"/api/output/"+encodeURIComponent(result.mp4Path)}:{})};
    if(status!==record.status||result.mp4Path&&!record.filePath){put(p,"compositions",next,record.id);if(record.queueKind==="mastering"&&status==="done"&&result.mp4Path)recordProjectDelivery({...timeline(),title:result.label??"母版"},{title:result.label??"母版",mp4Path:result.mp4Path,zipArchivePath:"",compositionId:record.id,aigcBadge:record.aigcBadge,sourceType:"mastering"});}return next;
  }).sort((a:any,b:any)=>b.createdAt.localeCompare(a.createdAt))};
  if (action === "compose") {
    if (method === "GET")
      return respond({
        compositions: compositions(),
        project: summary(p),
      });
    if (method === "POST") {
      if(body.expectedVersion!==undefined&&z.number().int().nonnegative().parse(body.expectedVersion)!==p.version)throw Object.assign(new Error("工程已更新，请核对当前脚本和素材后重新合成"),{statusCode:409});
      const selectedScript=body.scriptId&&body.scriptId!=="current"&&body.scriptId!==get(p,"metadata")?.selectedScriptId?get(p,"scripts",body.scriptId):undefined;
      if(body.scriptId&&body.scriptId!=="current"&&body.scriptId!==get(p,"metadata")?.selectedScriptId&&!selectedScript)throw new Error("脚本版本不存在");
      const source=selectedScript?ProjectSnapshotSchema.parse(selectedScript.project??selectedScript):p.snapshot;
      const renderedTimeline=compositionTimeline(source,p.lane,body);
      if(body.wait===false){
        const batchId=body.operationId?z.string().uuid().parse(body.operationId):randomUUID();
        const tasks=context.batch().add({requestId:batchId,items:[{timeline:renderedTimeline,foreground:source.foreground?.url,background:source.background?.url}]}),task=tasks.find(item=>item.batchId===batchId)!;
        const existing=compositions().find((item:any)=>item.queueTaskId===task.id);if(existing)return respond(existing);
        const id=randomUUID(),record={id,compositionId:id,projectId:p.id,scriptId:body.scriptId??get(p,"metadata")?.selectedScriptId??"current",status:task.status,queueTaskId:task.id,createdAt:new Date().toISOString()};put(p,"compositions",record,id);return respond(record,202);
      }
      const result = await exportLocalVideo({
          timeline: renderedTimeline,
          foreground: source.foreground?.url,
          background: source.background?.url,
        }),
        id = randomUUID();
      update(p, {
        ...p.snapshot,
        deliveries: [
          {
            title: timeline().title,
            mp4Path: result.mp4Path,
            zipArchivePath: result.zipArchivePath ?? "",
          },
          ...p.snapshot.deliveries,
        ],
      });
      const record = {
        id,
        projectId: p.id,compositionId:id,
        status: "done",
        filePath: result.mp4Path,
        videoUrl: "/api/output/" + encodeURIComponent(result.mp4Path),
        ...result,
        createdAt: new Date().toISOString(),
      };
      put(p, "compositions", record, id);
      return respond(record);
    }
  }
  if (action === "compositions" && method === "GET")
    return respond(compositions());
  if (action === "subtitle" && method === "GET") {
    let captions = timeline().captions;
    if (p.snapshot.deliveries[0]) {
      try {
        captions = JSON.parse(
          await readFile(
            path.join(
              path.dirname(p.snapshot.deliveries[0].mp4Path),
              "timeline.json",
            ),
            "utf8",
          ),
        ).captions;
      } catch {}
    }
    const srt = subtitleSrt(captions),
      vtt = url.searchParams.get("format") === "vtt";
    const text = vtt
      ? "WEBVTT\n\n" +
        srt.replace(/([0-9]{2}:[0-9]{2}:[0-9]{2}),([0-9]{3})/g, "$1.$2")
      : srt;
    if(url.searchParams.get("download")==="1")res.setHeader("Content-Disposition",'attachment; filename="subtitles.'+(vtt?'vtt':'srt')+'"');
    res
      .writeHead(200, {
        "Content-Type": vtt
          ? "text/vtt; charset=utf-8"
          : "application/x-subrip; charset=utf-8",
      })
      .end(text);
    return true;
  }
  const assetKinds: Record<string, "cover" | "contact-sheet" | "gif"> = {
    cover: "cover",
    "contact-sheet": "contact-sheet",
    "preview-gif": "gif",
  };
  if (assetKinds[action] && method === "POST") {
    const result = fileResult(
      await createDeliveryAsset({
        source: delivery(p, body),
        kind: assetKinds[action],
        title: body.title ?? "",
        time: body.frameAt ?? body.time ?? (action==="cover"?1:0),position:body.position,frames:body.frames,thumbWidth:body.thumbWidth,mode:body.mode,proxy:body.proxy,startSec:body.startSec,durationSec:body.durationSec,width:body.width,
      }),
    );
    put(p, action, result);
    return respond(result);
  }
  if((action==="shop-qr"||action==="end-card")&&method==="POST"){
    const common={projectId:p.id,lane:p.lane,url:body.url??get(p,"metadata")?.shopUrl,platform:body.platform,size:body.size};
    if(action==="shop-qr"){const result=await createShopQr(common);put(p,"shop-qr",result,randomUUID());return respond(result);}
    const versions=compositions();let selected=body.compositionId?versions.find((item:any)=>item.id===body.compositionId):body.source?versions.find((item:any)=>item.filePath===body.source):versions.find((item:any)=>item.status==="done");
    if(body.source&&!selected&&!p.snapshot.deliveries.some(item=>item.mp4Path===body.source))throw new Error("所选成片不属于当前工程");
    if(selected?.endingSourceId)selected=versions.find((item:any)=>item.id===selected.endingSourceId)??selected;
    if(body.compositionId&&!selected?.filePath)throw new Error("所选成片版本不存在或尚未完成");
    const controller=new AbortController();res.once("close",()=>{if(!res.writableEnded)controller.abort();});
    const result=await applyBuyingEnding({...common,source:selected?.filePath??delivery(p,body),seconds:body.seconds,ctaText:body.ctaText,force:body.force},controller.signal),id=randomUUID();
    const record={...result,id,compositionId:id,projectId:p.id,sourceCompositionId:selected?.id,endingSourceId:selected?.id,aigcBadge:selected?.aigcBadge,status:"done",filePath:result.file,videoUrl:result.url,createdAt:new Date().toISOString()};
    put(p,"compositions",record,id);recordProjectDelivery(timeline(),{title:timeline().title+" · 购买片尾",mp4Path:result.file,zipArchivePath:"",compositionId:id,aigcBadge:selected?.aigcBadge,sourceType:"buying-ending"});return respond(record);
  }
  const productionKinds: Record<
    string,
    "shop-qr" | "end-card" | "storyboard-grid" | "storyboard-film" | "carousel-cards"
  > = {
    "shop-qr": "shop-qr",
    "end-card": "end-card",
    "storyboard-grid": "storyboard-grid",
    "storyboard-film": "storyboard-film",
    carousel: "carousel-cards",
  };
  if (productionKinds[action] && method === "POST") {
    const result = fileResult(
      await createProductionAsset({
        kind: productionKinds[action],
        timeline: timeline(),
        foreground: p.snapshot.foreground?.url,
        title: body.ctaText ?? body.title,
        subtitle: body.subtitle ?? "",
        width: body.width,
        height: body.height,
        theme: body.theme,
        shopUrl: body.url ?? get(p, "metadata")?.shopUrl,
        images:
          body.images ??
          timeline()
            .shots.map((shot) => shot.visualAssetPath)
            .filter(Boolean),
      }),
    );
    put(p, action, result);
    return respond(result);
  }
  if (action === "qc" && method === "POST") {
    const result = await qualityCheck({ source: delivery(p, body) });
    put(p, "qc", result);
    return respond(result);
  }
  if(action==="mastering"&&method==="POST"){
    const versions=compositions(),selected=body.compositionId?versions.find((item:any)=>item.id===body.compositionId):versions.find((item:any)=>item.status==="done");
    if(body.compositionId&&!selected?.filePath)throw new Error("所选成片版本尚未完成或不存在");
    const input={source:selected?.filePath??delivery(p,body),apply:body.apply===true,normalizeAudio:body.normalizeAudio===true,deflicker:body.deflicker===true,label:body.label};
    if(!input.apply)return respond({...await masterVideo(input),compositionId:selected?.id});
    if(!input.normalizeAudio&&!input.deflicker)throw new Error("请明确选择响度归一或去闪烁后应用");
    if(body.wait===false){const task=context.mastering().add(input,body.operationId),existing=versions.find((record:any)=>record.queueTaskId===task.id&&record.queueKind==="mastering");if(existing)return respond(existing);const id=randomUUID(),record={id,compositionId:id,projectId:p.id,sourceCompositionId:selected?.id,aigcBadge:selected?.aigcBadge,queueTaskId:task.id,queueKind:"mastering",status:task.status,createdAt:new Date().toISOString()};put(p,"compositions",record,id);return respond(record,202);}
    const result=await masterVideo(input);if(!("file" in result))throw new Error("母版未返回实际文件");const id=randomUUID(),record={...result,id,compositionId:id,projectId:p.id,sourceCompositionId:selected?.id,aigcBadge:selected?.aigcBadge,status:"done",filePath:result.file,videoUrl:result.url,createdAt:new Date().toISOString()};put(p,"compositions",record,id);recordProjectDelivery({...timeline(),title:result.label},{title:result.label,mp4Path:result.file,zipArchivePath:"",compositionId:id,aigcBadge:selected?.aigcBadge,sourceType:"mastering"});return respond(record);
  }
  if (
    ["repair", "native-feel"].includes(action) &&
    method === "POST"
  ) {
    const source = delivery(p, body),
      result =
        action === "native-feel"
          ? await createNativeFeel({ ...body, source })
          : await repairDelivery({ source, lane:p.lane });
    put(p, action, result);
    const selected=compositions().find((item:any)=>item.filePath===source);
    const id=randomUUID(),title=timeline().title+(action==="repair"?" · 修复副本":" · 原生质感");
    const record={...result,id,compositionId:id,projectId:p.id,sourceCompositionId:selected?.id,aigcBadge:selected?.aigcBadge,sourceType:action,status:"done",filePath:result.file,mp4Path:result.file,videoUrl:"/api/files/"+encodeURIComponent(result.file),createdAt:new Date().toISOString()};
    put(p,"compositions",record,id);
    recordProjectDelivery({...timeline(),title},{title,mp4Path:result.file,zipArchivePath:"",compositionId:id,aigcBadge:selected?.aigcBadge,sourceType:action});
    return respond(fileResult(record));
  }
  if(action==="export-platform"&&method==="POST"){
    const versions=compositions(),pinned=body.compositionId?versions.find((item:any)=>item.id===body.compositionId):versions.find((item:any)=>item.status==="done");
    if(body.compositionId&&!pinned?.filePath)throw new Error("所选成片版本尚未完成或不存在");
    const source=pinned?.filePath??delivery(p,body),selected=pinned??versions.find((item:any)=>item.filePath===source),platform=z.enum(["douyin","kuaishou","xiaohongshu","shipinhao","tiktok","reels","shorts"]).optional().parse(body.platform);
    const input={source,ratio:body.ratio??body.aspectRatio??(platform==="xiaohongshu"?"3:4":"9:16"),framing:body.framing??"blur",previewTime:body.previewTime??0};
    const controller=new AbortController();res.once("close",()=>{if(!res.writableEnded)controller.abort(new Error("用户取消平台导出"));});
    const result=body.preview===true?await previewPlatformCopy(input,controller.signal):await exportPlatformCopy(input,controller.signal);
    return respond({...result,compositionId:selected?.id??body.compositionId,platform});
  }
  if (action === "gate" && method === "POST") {
    const strict=z.boolean().default(false).parse(body.strict);
    const issues: string[] = [];
    try {
      assertProjectCopy(p.snapshot, timeline());
    } catch (error) {
      issues.push(String(error));
    }
    const activeScript=get(p,"metadata")?.selectedScriptId??"current";
    const aiAssets=entries(p,"assets").filter((asset:any)=>asset.type==="ai_generated"&&asset.scriptId===activeScript&&timeline().shots.some(shot=>shot.shotId===asset.timelineShotId&&shot.visualAssetPath===asset.localFile));
    const reviews=entries(p,"quality-reviews").sort((a:any,b:any)=>b.createdAt.localeCompare(a.createdAt));
    for(const asset of aiAssets){
      const review=reviews.find((review:any)=>review.assetId===asset.id);
      if(!review||review.disposition.action!=="accept")issues.push("镜头 "+asset.shotId+" 的AI素材"+(!review?"尚未评审":"尚未通过质量评审"));
    }
    const versions=compositions(),composition=body.compositionId?versions.find((item:any)=>item.id===body.compositionId):versions.find((item:any)=>item.status==="done"),selectedFile=composition?.filePath??delivery(p,body);
    if(composition?.aigcBadge===false)issues.push("外部复刻成片未嵌入AI生成标识");
    const qc = await qualityCheck({ source: selectedFile }),warnings:string[]=[];
    for(const warning of qc.warnings)(/响度|真峰值|建议|像素宽高比/.test(warning)?warnings:issues).push(warning);
    const credits=await projectSupportApi("credits","GET",{},new URL("http://127.0.0.1/credits"),{id:p.id,lane:p.lane,snapshot:p.snapshot,records,timeline,get:(kind,id)=>get(p,kind,id),put:(kind,value,id)=>put(p,kind,value,id),entries:kind=>entries(p,kind),update:snapshot=>update(p,snapshot)});
    if(credits?.value.needsReview)warnings.push("部分素材的授权资料待核实，请查看素材授权清单");
    const status=issues.length?"fail":warnings.length?"warn":"pass",passed=status==="pass"||status==="warn"&&!strict;
    const report = { passed,status,issues:[...issues,...warnings],errors:issues,warnings,qc };
    put(p, "gate", report);
    return respond(report, passed ? 200 : 409);
  }
  if (action === "production" && ["GET", "PATCH"].includes(method ?? "")) {
    if (method === "PATCH")
      put(p, "production", { ...get(p, "production"), ...body });
    return respond({
      project: summary(p),
      ...get(p, "production"),
      timeline: timeline(),
      snapshots: entries(p, "scripts"),
    });
  }
  if (action === "pipeline") {
    const latest = get(p, "pipeline");
    if (method === "GET"){
      const run=latest?context.scheduler.list().runs.find(item=>item.id===latest.runId):undefined;
      const jobs=run?.result?.jobs?context.batch().list().filter(item=>run.result.jobs.includes(item.id)):[];
      const renderStatus=!jobs.length?undefined:jobs.every(item=>item.status==="succeeded")?"done":jobs.find(item=>["failed","interrupted","cancelled"].includes(item.status))?.status??"running";
      return respond({run:run?{...run,jobs,renderStatus}:null});
    }
    if (method === "POST") {
      if(body.cancel&&latest?.runId){
        const run=context.scheduler.list().runs.find(item=>item.id===latest.runId);
        if(run?.status==="queued"){
          for(const job of context.batch().list().filter(item=>run.result?.jobs?.includes(item.id)&&item.status==="pending"))context.batch().update({id:job.id,action:"cancel"});
        }else await context.scheduler.action({id:latest.runId,action:"cancel"});
        return respond({runId:latest.runId,cancelled:true},202);
      }
      if (body.resume && latest?.runId) {
        const run=context.scheduler.list().runs.find(item=>item.id===latest.runId);
        if(run?.status==="queued"){
          for(const job of context.batch().list().filter(item=>run.result?.jobs?.includes(item.id)&&["failed","interrupted"].includes(item.status)))context.batch().update({id:job.id,action:"retry"});
        }else await context.scheduler.action({ id: latest.runId, action: "retry" });
        return respond({ runId: latest.runId, resumed: true }, 202);
      }
      const id = get(p, "pipeline-schedule")?.id ?? randomUUID();
      context.scheduler.save({
        id,
        lane: p.lane,
        projectKey: p.key,
        name: "全流程 · " + timeline().title,
        time: "09:00",
        timezone: "UTC",
        enabled: false,
        updateProject: true,
        regenerate: body.regenerate ?? true,
        judge: body.judge ?? true,
        stock: body.stock ?? true,
        stockProvider:body.stockProvider??"all",
        preferredType:body.preferredType??body.footage??"auto",
        composeOptions:body.composeOptions??{},
        gatewayToken: req.headers.authorization?.replace(/^Bearer /, ""),
      });
      put(p, "pipeline-schedule", { id });
      const before = new Set(
        context.scheduler.list().runs.map((item) => item.id),
      );
      const state = await context.scheduler.action({ id, action: "run",operationId:body.operationId }),
        run = state.runs.find(
          (item) => item.scheduleId === id && (body.operationId?item.id===body.operationId:!before.has(item.id)),
        );
      if (!run) throw new Error("流水线尚未登记");
      put(p, "pipeline", { runId: run.id });
      return respond({ runId: run.id, resumed: false }, 202);
    }
  }
  return false;
}
