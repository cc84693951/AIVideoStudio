import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE,GATEWAY_BASE} from "./runtime-endpoints";
import {useStudioSession,StudioSessionPanel} from "./StudioSession";
import {ToolWorkspace} from "./ToolWorkspace";
import {MonitorVisual} from "./MonitorVisual";
import {StoryboardFilmPanel} from "./StoryboardFilmPanel";
import {BatchWorkspace} from "./BatchWorkspace";
import { uiText } from "./ui-text";
import { DirectorVideoWorkspace } from "./DirectorVideoWorkspace";
import { StudioSidebar } from "./StudioSidebar";
import { BasicWorkflow } from "./BasicWorkflow";
import { useStudioPreferences } from "./studio-preferences";
import { BuyingTools } from "./BuyingTools";
import { NeowowCanvasPanel } from "./NeowowCanvasPanel";
import { MediaGenerationPanel } from "./MediaGenerationPanel";
import { WORKBENCH_PANELS, navigateStudio, type StudioRoute, type StudioPanel, } from "./navigation";
import { SchedulePanel } from "./SchedulePanel";
import { ProductionTools } from "./ProductionTools";
import { DubScriptPanel, BackgroundMusicUpload } from "./AudioWorkflow";
import { ScriptReviewPanel } from "./ScriptReviewPanel";
import { AssetReviewPanel } from "./AssetReviewPanel";
import { ScriptImportPanel } from "./ScriptImportPanel";
import { retimeShots } from "../../agent-interface/src/script-import";
import { MetricsPanel } from "./MetricsPanel";
import { InsightsPanel } from "./InsightsPanel";
import { QuickProduce } from "./QuickProduce";
import { applyGeneratedScript } from "./generated-script";
import { ScriptVersions } from "./ScriptVersions";
import { RevealFileButton } from "./RevealFileButton";
import { RuntimeStatus } from "./RuntimeStatus";
import type { PublishMaterial } from "@platform/contracts";
import { ReferencePanel } from "./ReferencePanel";
import { MediaEditor } from "./MediaEditor";
import { QualityPanel } from "./QualityPanel";
import { AbRenderPanel } from "./AbRenderPanel";
import { ImportedMediaPanel } from "./ImportedMediaPanel";
import { TranscriptPanel } from "./TranscriptPanel";
import type { CaptionCue } from "@platform/contracts";
import { PresenterPanel } from "./PresenterPanel";
import { CameraPanel } from "./CameraPanel";
import { visualPrompt } from "@platform/contracts";
import { TemplateLibrary, type EditingTemplate } from "./TemplateLibrary";
import { ModelSettings } from "./ModelSettings";
import { BrandPanel } from "./BrandPanel";
import { BrandSettingsSchema } from "@platform/contracts";
import { AssetTakes } from "./AssetTakes";
import { StockPanel } from "./StockPanel";
import { TaskHistory } from "./TaskHistory";
import { DeliveryAssets } from "./DeliveryAssets";
import { ProductLibrary } from "./ProductLibrary";
import { baseProjectTimeline, projectVariants, shotEditKey, assertProjectCopy, editTimeline, applyProjectProductCard, } from "./project-timeline";
import { ProjectBackup } from "./ProjectBackup";
import { BatchPanel } from "./BatchPanel";
import { StylePanel } from "./StylePanel";
import { SPEECH_VOICES, STYLE_RECIPES, type RenderStyle } from "@platform/contracts";
import { ScriptDirectionPanel } from "./ScriptDirectionPanel";
import type { ScriptDirection } from "@platform/contracts";
import { PlatformExport } from "./PlatformExport";
import { PublishCopy } from "./PublishCopy";
import React, { useEffect, useMemo, useState, useRef } from "react";
import type { BillingQuoteResponse, TimelineSpec } from "@platform/contracts";
import { ProjectForm } from "./ProjectForm";
import { dataUrl, deleteProject, exportPicture, projectLibrary, projectStorage, saveLibraryRecord, timecode, type Delivery, type Lane, type ShotEdit, type Stems, type Picture, type SavedProject, } from "./workspace";
import "./studio.css";
import { invoke } from "@tauri-apps/api/core";
import { computeShotCameraTransform } from "@platform/core-renderer/motion";
import { scanCommerceCompliance, type SkuFactContract, } from "@platform/engine-commerce";
import { auditTopicNumericClaims, type TopicBrief, } from "@platform/engine-topic";


const DEFAULT_SKU: SkuFactContract = {
    skuId: "SKU01_POCKET4",
    brandName: "DJI",
    productName: "Osmo Pocket 4",
    officialPriceText: "官方指导价 ¥3199",
    promoConditionDisclaimer: "具体活动价以店铺实时页面为准",
    verifiedNumbers: ["4", "1", "240", "107", "18", "80", "3199"],
    aigcDisclosureEnabled: true,
    golden3sHook: {
        headline: "出门，轻装一点",
        narration: "口袋里掏出1英寸云台相机，Osmo Pocket 4开机就能拍。",
        durationSec: 2.6,
    },
    sellingPoints: [
        {
            key: "4k240_slowmo",
            headline: "4K 240帧慢动作",
            specBadge: "1英寸CMOS · 4K/240fps",
            narration: "支持4K 240帧慢动作录制，暗光细节依然扎实。",
            durationSec: 3.2,
            useControlledI2v: false,
        },
        {
            key: "storage_107gb",
            headline: "内置 107GB 存储",
            specBadge: "忘带卡也能直录 · 107GB",
            narration: "机身内置107GB可用空间，出门忘带存储卡也不耽误。",
            durationSec: 3.0,
            useControlledI2v: false,
        },
        {
            key: "fast_charge",
            headline: "18分钟疾速补电",
            specBadge: "18分钟充至80% · 实验室条件",
            narration: "实验室条件下18分钟即可补电至80%，碎片时间快速回血。",
            durationSec: 3.0,
            useControlledI2v: false,
        },
    ],
    closingCta: {
        headline: "标准套装 · 立即选购",
        narration: "官方指导价3199元，点击下方商品卡了解详情。",
        durationSec: 2.8,
    },
};
const DEFAULT_TOPIC: TopicBrief = {
    projectId: "EP01_MODEL_GUIDE",
    topicTitle: "2026主流AI模型对比与分工指南",
    aspectRatio: "16:9",
    fps: 30,
    verifiedFactsCorpus: ["2026", "6", "720", "14"],
    openingHook: {
        headline: "别再一个模型干所有活",
        narration: "2026年6大主流模型同台实测，按任务分工比盲目追新省一半成本。",
        durationSec: 3.4,
    },
    chapters: [
        {
            chapterKey: "coding_route",
            chapterTitle: "复杂工程重构路由",
            evidenceBadge: "Terminal-Bench 实证",
            narration: "长上下文代码重构优先锁定高推理档，一次定位跨14个文件的依赖。",
            durationSec: 3.6,
        },
        {
            chapterKey: "video_route",
            chapterTitle: "多模态试片先走720p",
            evidenceBadge: "720p 试片成本最优",
            narration: "视频试片统一用720p校验构图与运镜，定稿后再做母版输出。",
            durationSec: 3.4,
        },
    ],
    closingCta: {
        headline: "保存这份分工路由表",
        narration: "按场景切模型，让每一分算力都花在刀刃上。",
        durationSec: 2.8,
    },
};
const sampleProduct = new URL("./media/pocket.png", import.meta.url).href;
const sampleBackdrop = new URL("./media/studio.jpg", import.meta.url).href;
const panels = WORKBENCH_PANELS;
const motions = {
    static_locked: "固定镜头",
    parallax_push_in: "缓推",
    parallax_pull_out: "拉远",
    detail_pan_right: "横移特写",
    hero_float: "轻浮动",
    controlled_i2v: "受控动态",
};
const roles = {
    hook: "开场",
    selling_point: "卖点",
    evidence: "论据",
    scene: "场景",
    cta: "收尾",
};
function snapshotSignature(value: unknown) {
    return JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}
export function App({ route, onHome, }: {
    route?: StudioRoute;
    onHome?: () => void;
} = {}) {
    const [lane, setLane] = useState<Lane>(route?.lane ?? "commerce");
    useEffect(() => {
        if (route?.lane)
            setLane(route.lane);
    }, [route?.lane]);
    return (<>
      {(["commerce", "topic"] as const).map((id) => (<div key={id} hidden={id !== lane}>
          <Workbench workbench={id} visible={id === lane} route={route} onHome={onHome} switchLane={(next) => {
                setLane(next);
                if (route)
                    navigateStudio("/workbench?lane=" + next);
            }}/>
        </div>))}
    </>);
}
function Workbench({ workbench, visible, switchLane, route, onHome, }: {
    workbench: Lane;
    visible: boolean;
    switchLane: (lane: Lane) => void;
    route?: StudioRoute;
    onHome?: () => void;
}) {
    const preferences = useStudioPreferences();
    const [timelineOverride, setTimelineOverride] = useState<SavedProject["timelineOverride"]>();
    const loadedProject = useRef<string | undefined>(undefined);
    const loadedSnapshot = useRef<string | undefined>(undefined);
    const [targetDurationSec, setTargetDurationSec] = useState<number>();
    const [pipeline, setPipeline] = useState<SavedProject["pipeline"]>();
    const [scriptReview,setScriptReview]=useState<SavedProject["scriptReview"]>();
    const [publish, setPublish] = useState<Record<string, PublishMaterial>>({});
    const [captionOverrides, setCaptionOverrides] = useState<CaptionCue[]>();
    const [scriptQuality, setScriptQuality] = useState("fast");
    const [scriptModel, setScriptModel] = useState("gpt-6-mini");
    const [brand, setBrand] = useState(BrandSettingsSchema.parse({}));
    const [style, setStyle] = useState<RenderStyle>(STYLE_RECIPES[3].style);
    const [direction, setDirection] = useState<ScriptDirection>({});
    const commerce = workbench === "commerce";
    const [panel, setPanel] = useState<(typeof panels)[number]>("分镜");
    const [playing, setPlaying] = useState(false);
    const {activation,activationRequired,deviceFingerprint,gateway,request:gatewayFetch}=useStudioSession();
    const [ready, setReady] = useState(false);
    const [stems, setStems] = useState<Stems>({});
    const [volume, setVolume] = useState(0.18);
    const [deliveries, setDeliveries] = useState<Delivery[]>([]);
    const [prompt, setPrompt] = useState(commerce
        ? "摄影棚柔光，纯净桌面，画面无文字"
        : "编辑室自然光，留出章节标题空间，画面无文字");
    const [kind, setKind] = useState<"video_i2v" | "image" | "tts_clone">("video_i2v");
    const [imageModel, setImageModel] = useState("gpt-image-2.6-flare");
    const [job, setJob] = useState<{
        jobId: string;
        status: string;
        resultUrls: string[];
        errorMessage?: string;
    }>();
    const [reference, setReference] = useState("");
    const [clipSeconds, setClipSeconds] = useState(5);
    const [foreground, setForeground] = useState<Picture | undefined>(commerce ? { url: sampleProduct, name: "Pocket 4 商品原图" } : undefined);
    const [background, setBackground] = useState<Picture | undefined>(commerce ? { url: sampleBackdrop, name: "摄影棚背景" } : undefined);
    const [edits, setEdits] = useState<Record<string, ShotEdit>>({});
    const [aspectRatio, setAspectRatio] = useState<"9:16" | "3:4" | "1:1" | "16:9">("9:16");
    const [videoModelId, setVideoModelId] = useState<string>("neo-video-2-0");
    const [videoResolution, setVideoResolution] = useState<"720p" | "1080p">("720p");
    const [sku, setSku] = useState<SkuFactContract>(DEFAULT_SKU);
    const [topicBrief, setTopicBrief] = useState<TopicBrief>(DEFAULT_TOPIC);
    const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(-1);
    const [playheadFrame, setPlayheadFrame] = useState<number>(0);
    const [pendingQuote, setPendingQuote] = useState<BillingQuoteResponse | null>(null);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [assetRefresh, setAssetRefresh] = useState(0);
    const [statusBanner, setStatusBanner] = useState("就绪");
    useEffect(() => {
        const target = visible ? route?.projectId : undefined;
        if (loadedProject.current && !target)
            return;
        const unchanged = loadedSnapshot.current === snapshotSignature(snapshot());
        if (loadedProject.current && loadedProject.current === target && !unchanged)
            return;
        let alive = true;
        let loaded = false;
        setReady(false);
        (async () => {
            const identity = snapshot().sku?.skuId ?? snapshot().topic?.projectId;
            if (target && loadedProject.current && loadedProject.current !== target && !unchanged && identity) {
                await saveLibraryRecord(workbench, "script-versions-" + identity, { id: crypto.randomUUID(), name: "切换项目前的未保存版本", value: snapshot() });
            }
            return projectStorage(workbench, undefined, target ? workbench + "/" + encodeURIComponent(target) : workbench);
        })()
            .then((saved) => {
            if (!alive)
                return;
            if (saved) {
                restoreProject(saved);
                loaded = true;
                loadedProject.current =
                    target ?? saved.sku?.skuId ?? saved.topic?.projectId ?? "workspace";
            }
            else if (target) {
                setStatusBanner("项目不存在或已移除，请返回项目列表");
                loadedProject.current = undefined;
                loadedSnapshot.current = undefined;
            }
            else {
                loaded = true;
                loadedProject.current = "workspace";
                loadedSnapshot.current = snapshotSignature(snapshot());
            }
        })
            .catch((error) => {
            if (alive)
                setStatusBanner("项目读取失败：" + (error as Error).message);
        })
            .finally(() => {
            if (alive)
                setReady(loaded);
        });
        return () => {
            alive = false;
        };
    }, [workbench, commerce, visible, route?.projectId]);
    useEffect(() => {
        if (visible && route?.panel)
            setPanel(route.panel);
    }, [visible, route?.panel]);
    const [library, setLibrary] = useState<{
        key: string;
        name: string;
    }[]>([]);
    useEffect(() => {
        if (panel === "项目资料")
            void projectLibrary(workbench)
                .then(setLibrary)
                .catch(() => setStatusBanner("项目列表读取失败"));
    }, [workbench, panel]);
    function restoreProject(saved: SavedProject) {
        loadedSnapshot.current = snapshotSignature({
            ...saved, publish: saved.publish ?? {}, brand: saved.brand ?? BrandSettingsSchema.parse({}),
            style: saved.style ?? STYLE_RECIPES[3].style, direction: saved.direction ?? {},
        });
        setTargetDurationSec(saved.targetDurationSec);
        setTimelineOverride(saved.timelineOverride);
        setPipeline(saved.pipeline);
        setScriptReview(saved.scriptReview);
        setPublish(saved.publish ?? {});
        setCaptionOverrides(saved.captions);
        setBrand(saved.brand ?? BrandSettingsSchema.parse({}));
        setStyle(saved.style ?? STYLE_RECIPES[3].style);
        setDirection(saved.direction ?? {});
        if (commerce && saved.sku)
            setSku(saved.sku);
        if (!commerce && saved.topic)
            setTopicBrief(saved.topic);
        setAspectRatio(commerce ? saved.aspect : saved.topic?.aspectRatio ?? saved.aspect);
        setSelectedVariantIdx(saved.variant);
        setEdits(saved.edits);
        setStems(saved.stems);
        setVolume(saved.volume);
        setForeground(saved.foreground);
        setBackground(saved.background);
        setDeliveries(saved.deliveries);
        seek(0);
        setJob(undefined);
        setReference("");
    }
    function snapshot(): SavedProject {
        return {
            timelineOverride,
            targetDurationSec,
            pipeline,
            scriptReview,
            publish,
            captions: captionOverrides,
            brand,
            style,
            direction,
            sku: commerce ? sku : undefined,
            topic: commerce ? undefined : topicBrief,
            aspect: aspectRatio,
            variant: selectedVariantIdx,
            edits,
            stems,
            volume,
            foreground,
            background,
            deliveries,
        };
    }
    async function saveProject() {
        try {
            await projectStorage(workbench, snapshot());
            loadedSnapshot.current = snapshotSignature(snapshot());
            loadedProject.current = activeTimeline.projectId;
            setLibrary(await projectLibrary(workbench));
            setStatusBanner("项目已保存在本机，下次打开会恢复");
            return true;
        }
        catch (error) {
            setStatusBanner("保存失败：" +
                (error instanceof Error ? error.message : "请检查本机存储空间"));
            return false;
        }
    }
    async function refreshCurrentProject(expectedId: string) {
        const saved = await projectStorage(workbench, undefined, workbench + "/" + encodeURIComponent(expectedId));
        if (saved && loadedProject.current === expectedId)
            restoreProject(saved);
    }
    async function reloadDynamicProject() {
        if (loadedSnapshot.current !== snapshotSignature(snapshot()))
            await saveLibraryRecord(workbench, "script-versions-" + activeTimeline.projectId, { id: crypto.randomUUID(), name: "载入动态镜头前的未保存编辑", value: snapshot() });
        await refreshCurrentProject(activeTimeline.projectId);
    }
    async function selectPicture(file: File | undefined, front: boolean) {
        if (!file)
            return;
        try {
            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                file.size > 8 * 1024 * 1024)
                throw new Error("请选择 8 MB 以内的 PNG、JPEG 或 WebP");
            const url = await dataUrl(file);
            const preview = new Image();
            preview.src = url;
            await preview.decode();
            (front ? setForeground : setBackground)({ url, name: file.name });
            setStatusBanner("已导入 " + file.name);
        }
        catch (error) {
            setStatusBanner((error as Error).message);
        }
    }
    const variants = useMemo(() => projectVariants(snapshot(), workbench), [workbench, sku, topicBrief, aspectRatio, timelineOverride]);
    const baseTimeline: TimelineSpec = useMemo(() => variants[selectedVariantIdx]?.timeline ??
        baseProjectTimeline(snapshot(), workbench), [
        variants,
        selectedVariantIdx,
        workbench,
        sku,
        topicBrief,
        aspectRatio,
        timelineOverride,
    ]);
    const editKey = (id: string) => shotEditKey(workbench, baseTimeline, id, Boolean(timelineOverride));
    function editShot(id: string, patch: ShotEdit) {
        if (patch.narration !== undefined || patch.durationSec !== undefined)
            setCaptionOverrides(undefined);
        const key = editKey(id);
        setEdits((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    }
    const activeTimeline = applyProjectProductCard(editTimeline(baseTimeline, workbench, edits, stems, style, volume, brand, captionOverrides, Boolean(timelineOverride)),commerce?sku:undefined,style);
    const currentToolProject=useRef(activeTimeline.projectId);currentToolProject.current=activeTimeline.projectId;
    async function adoptToolFile(file:string,kind:"image"|"video"|"audio"="video"){
        const owner=activeTimeline.projectId,selectedShot=shot.shotId;
        if(currentToolProject.current!==owner)return;
        const next=snapshot();if(kind==="audio")next.stems={...next.stems,bgmFilePath:file};else next.edits={...next.edits,[shotEditKey(workbench,baseTimeline,selectedShot,Boolean(timelineOverride))]:{...next.edits[shotEditKey(workbench,baseTimeline,selectedShot,Boolean(timelineOverride))],visualAssetPath:file}};
        await projectStorage(workbench,next);if(currentToolProject.current===owner){restoreProject(next);setStatusBanner("素材已保存到所选工程");}
    }
    function openPanel(next: StudioPanel) {
        setPanel(next);
        if (!route)
            return;
        const stage: Partial<Record<StudioPanel, string>> = {
            脚本工具: "script",
            素材与音轨: "assets",
            生成工具: "production",
            导出记录: "export",
            素材转写: "transcript",
        };
        const bound = (route.projectId ?? loadedProject.current) === activeTimeline.projectId;
        const location = bound ? "/project/" + encodeURIComponent(activeTimeline.projectId) + (stage[next] ? "/" + stage[next] : "") + "?" + new URLSearchParams({ lane: workbench, ...(stage[next] ? {} : { panel: next }) }) : "/workbench?" + new URLSearchParams({ lane: workbench, panel: next });
        navigateStudio(location);
    }
    const shots = activeTimeline.shots;
    const totalFrames = Math.max(1, Math.round(activeTimeline.totalDurationSec * activeTimeline.fps));
    const currentFrame = Math.min(playheadFrame, totalFrames - 1);
    const seconds = currentFrame / activeTimeline.fps;
    const shot = shots.find((s) => seconds < s.startSec + s.durationSec - 1e-8) ??
        shots[shots.length - 1];
    const shotIndex = shots.indexOf(shot);
    const [visualPreview, setVisualPreview] = useState<{file:string;image:string}>();
    useEffect(() => {
        setVisualPreview(undefined);
        if (!shot.visualAssetPath || !visible)
            return;
        const abort = new AbortController();
        const timer = window.setTimeout(() => {
            void fetch(SIDECAR_BASE + "/v1/media/preview", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: abort.signal,
                body: JSON.stringify({ file: shot.visualAssetPath }),
            })
                .then(async (response) => {
                const result = await response.json();
                if (!response.ok)
                    throw new Error(result.error);
                if (!abort.signal.aborted)
                    setVisualPreview({file:shot.visualAssetPath!,image:result.image});
            })
                .catch((error) => {
                if (!abort.signal.aborted)
                    setStatusBanner("素材预览失败：" + error.message);
            });
        }, 300);
        return () => {
            abort.abort();
            clearTimeout(timer);
        };
    }, [shot.visualAssetPath, visible]);
    const camera = computeShotCameraTransform({
        preset: shot.motionPreset,
        localFrame: Math.round((seconds - shot.startSec) * activeTimeline.fps),
        durationFrames: Math.round(shot.durationSec * activeTimeline.fps),
        fps: activeTimeline.fps,
    });
    const title = timelineOverride?.title ??
        (commerce ? sku.productName : topicBrief.topicTitle);
    const seek = (value: number) => {
        setPlaying(false);
        setPlayheadFrame(value);
    };
    useEffect(() => {
        if (!visible)
            setPlaying(false);
    }, [visible]);
    useEffect(() => {
        if (!playing || !visible)
            return;
        const start = performance.now();
        const begin = playheadFrame >= totalFrames - 1 ? 0 : playheadFrame;
        let id = 0;
        function tick(now: number) {
            const next = begin + Math.floor(((now - start) * activeTimeline.fps) / 1000);
            setPlayheadFrame(Math.min(next, totalFrames - 1));
            if (next >= totalFrames - 1)
                setPlaying(false);
            else
                id = requestAnimationFrame(tick);
        }
        id = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(id);
    }, [playing, visible, totalFrames, activeTimeline.fps]);
    async function rewriteScriptViaLocalLlm() {
        setBusyAction("llm");
        setStatusBanner("正在根据创作方向生成分镜脚本…");
        try {
            const settingsResponse = await gatewayFetch("/v1/settings/models", {});
            const settings = settingsResponse.ok
                ? await settingsResponse.json()
                : undefined;
            const chosenModel = (scriptQuality === "high"
                ? settings?.localDefaultScriptModel
                : settings?.localFastScriptModel) ?? scriptModel;
            const res = await gatewayFetch("/v1/llm/script", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    scenario: workbench,
                    modelId: chosenModel,
                    productOrTopicName: title,
                    coreFacts: commerce
                        ? [
                            sku.factsText ?? "",
                            sku.brandName,
                            sku.officialPriceText,
                            ...sku.sellingPoints.map((p) => p.specBadge),
                            ...sku.verifiedNumbers,
                        ]
                        : topicBrief.verifiedFactsCorpus,
                    direction,
                    targetDurationSec: activeTimeline.totalDurationSec,
                }),
            });
            const data = await res.json();
            if (!res.ok)
                throw new Error(data.error || "脚本生成失败");
            const updated = applyGeneratedScript(snapshot(), workbench, data);
            restoreProject({ ...updated, pipeline: undefined });
            if (preferences.mode !== "basic" || !route?.projectId)
                openPanel("分镜");
            setStatusBanner("已更新完整脚本，导出时将生成对应旁白");
        }
        catch (e) {
            setStatusBanner(`脚本网关提示：${(e as Error).message}`);
        }
        finally {
            setBusyAction(null);
        }
    }
    async function generateBgViaLocalImageModel() {
        setBusyAction("img");
        setStatusBanner("正在调用本地网关 127.0.0.1:3000/v1 (gpt-image-2.6) 生成商业背景图…");
        try {
            const res = await gatewayFetch("/v1/images/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    provider: "local-openai",
                    modelId: "gpt-image-2.6",
                    returnImageData: true,
                    prompt: visualPrompt(prompt, undefined, style.look, commerce),
                    size: activeTimeline.aspectRatio === "16:9"
                        ? "1536x1024"
                        : activeTimeline.aspectRatio === "1:1"
                            ? "1024x1024"
                            : "1024x1536",
                }),
            });
            const data = await res.json();
            if (!res.ok)
                throw new Error(data.error || "本地生图失败");
            if (data.imageDataUrl)
                setBackground({ url: data.imageDataUrl, name: "GPT Image 2.6 背景" });
            setStatusBanner(`本地 gpt-image-2.6 生图完成（0 Neowow 积分）：${data.savedFilePath ?? data.imageUrl}`);
        }
        catch (e) {
            setStatusBanner(`本地生图提示：${(e as Error).message}`);
        }
        finally {
            setBusyAction(null);
        }
    }
    async function requestNeowowDryRunQuote() {
        setBusyAction("quote");
        setStatusBanner(`正在向 Neowow 发起真实 --dry-run 积分预估 (${videoModelId} · ${videoResolution})…`);
        try {
            const res = await gatewayFetch("/v1/billing/quote", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    accountId: activation?.accountId ?? "acc_demo_001",
                    deviceFingerprint,
                    provider: "neowow",
                    kind,
                    modelId: kind === "image"
                        ? imageModel
                        : kind === "tts_clone"
                            ? "seed-audio-1.0"
                            : videoModelId,
                    aspectRatio: activeTimeline.aspectRatio,
                    resolution: kind === "image" ? "2K" : videoResolution,
                    durationSec: kind === "video_i2v" ? clipSeconds : undefined,
                    referenceImageUrls: kind !== "tts_clone" && reference.trim() ? [reference.trim()] : [],
                    referenceImageCount: kind !== "tts_clone" && reference.trim() ? 1 : 0,
                    prompt: kind === "tts_clone"
                        ? shots.map((s) => s.narration).join(" ")
                        : visualPrompt([shot.description, prompt, direction.presenter?.appearance]
                            .filter(Boolean)
                            .join("\n"), shot.camera, style.look, commerce),
                }),
            });
            const data = await res.json();
            if (!res.ok)
                throw new Error(data.error || "报价请求失败");
            setPendingQuote(data);
            setStatusBanner(`✅ 已拉取真实 --dry-run 报价单 (${data.quoteId})，等待确认（未扣任何积分）`);
        }
        catch (e) {
            setStatusBanner(`报价网关提示：${(e as Error).message}`);
        }
        finally {
            setBusyAction(null);
        }
    }
    async function confirmAndDispatchQuote(quote: BillingQuoteResponse) {
        if (quote.pricingSource !== "neowow_live_dry_run" ||
            !quote.sufficientBalance ||
            quote.upstreamAccountPoints == null)
            return;
        setBusyAction("dispatch");
        try {
            const res = await gatewayFetch("/v1/jobs/dispatch", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    accountId: activation?.accountId ?? "acc_demo_001",
                    quoteId: quote.quoteId,
                    userConfirmed: true,
                    confirmedPoints: quote.estimatedPoints,
                    idempotencyKey: `ui_${quote.quoteId}`,
                }),
            });
            const data = await res.json();
            if (!res.ok)
                throw new Error(data.error || "派发已拦截");
            setJob(data);
            setStatusBanner(`🚀 任务已冻结积分并派发：jobId=${data.jobId}, taskId=${data.taskId}`);
        }
        catch (e) {
            setStatusBanner(`🛡️ 安全门禁响应：${(e as Error).message}`);
        }
        finally {
            setPendingQuote(null);
            setBusyAction(null);
        }
    }
    async function exportLocalDelivery() {
        try {
            assertProjectCopy(snapshot(), activeTimeline);
        }
        catch (error) {
            setStatusBanner((error as Error).message);
            return;
        }
        setBusyAction("export");
        setStatusBanner("正在连接本机渲染服务…");
        try {
            const deadline = Date.now() + 20000;
            while (true) {
                try {
                    const ready = await fetch(SIDECAR_BASE + "/health", {
                        method: "OPTIONS",
                        signal: AbortSignal.timeout(1500),
                    });
                    if (ready.ok)
                        break;
                }
                catch {
                    /* The native host starts the renderer alongside the window. */
                }
                if (Date.now() > deadline)
                    throw new Error("本机渲染服务未启动，请关闭工作台并从桌面入口重新打开");
                await new Promise((resolve) => setTimeout(resolve, 400));
            }
            setStatusBanner("正在合成口播、视频和剪映草稿…");
            const res = await fetch(`${SIDECAR_BASE}/v1/render/mp4`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    timeline: activeTimeline,
                    foreground: await exportPicture(foreground),
                    background: await exportPicture(background),
                }),
            });
            const data = await res.json();
            if (!res.ok)
                throw new Error(data.error || "导出失败");
            setDeliveries((prev) => [
                {
                    title,
                    mp4Path: data.mp4Path,
                    zipArchivePath: data.zipArchivePath ?? data.draftDir,
                },
                ...prev,
            ]);
            openPanel("导出记录");
            setStatusBanner("MP4 与可编辑剪映草稿已导出");
        }
        catch (e) {
            setStatusBanner("导出失败：" + (e as Error).message);
        }
        finally {
            setBusyAction(null);
        }
    }
    function newProject() {
        if (!window.confirm(uiText("新建将替换当前工作区内容。要继续吗？")))
            return;
        resetProject();
    }
    function resetProject() {
        const newIdentity = crypto.randomUUID();
        loadedProject.current = newIdentity;
        setTargetDurationSec(undefined);
        setTimelineOverride(undefined);
        setPipeline(undefined);
        setScriptReview(undefined);
        setPublish({});
        setCaptionOverrides(undefined);
        setBrand(BrandSettingsSchema.parse({}));
        setStyle(STYLE_RECIPES[3].style);
        setDirection({});
        if (commerce)
            setSku({
                skuId: newIdentity,
                brandName: "品牌",
                productName: "未命名商品",
                officialPriceText: "以商品页为准",
                promoConditionDisclaimer: "具体优惠以商品页面为准",
                verifiedNumbers: [],
                aigcDisclosureEnabled: true,
                golden3sHook: {
                    headline: "开场标题",
                    narration: "介绍你的商品。",
                    durationSec: 2.6,
                },
                sellingPoints: [
                    {
                        key: "feature",
                        headline: "核心卖点",
                        specBadge: "商品细节",
                        narration: "填写已经核实的卖点。",
                        durationSec: 3,
                        useControlledI2v: false,
                    },
                ],
                closingCta: {
                    headline: "查看商品详情",
                    narration: "点击商品卡了解详情。",
                    durationSec: 2.5,
                },
            });
        else
            setTopicBrief({
                projectId: newIdentity,
                topicTitle: "未命名主题",
                aspectRatio: "16:9",
                fps: 30,
                verifiedFactsCorpus: [],
                openingHook: {
                    headline: "开场标题",
                    narration: "提出本期的问题。",
                    durationSec: 3,
                },
                chapters: [
                    {
                        chapterKey: "chapter",
                        chapterTitle: "主要观点",
                        narration: "填写这一章的观点和证据。",
                        durationSec: 3,
                    },
                ],
                closingCta: {
                    headline: "本期结论",
                    narration: "填写本期结论。",
                    durationSec: 2.5,
                },
            });
        setForeground(undefined);
        setBackground(undefined);
        setStems({});
        setVolume(0.18);
        setEdits({});
        setDeliveries([]);
        setAspectRatio("9:16");
        setSelectedVariantIdx(-1);
        setJob(undefined);
        setReference("");
        seek(0);
        setPanel("项目资料");
        if (route)
            navigateStudio("/workbench?" +
                new URLSearchParams({ lane: workbench, panel: "项目资料" }));
        setStatusBanner("已新建项目");
    }
    function moveScene(direction: number) {
        setCaptionOverrides(undefined);
        if (timelineOverride) {
            const index = timelineOverride.shots.findIndex((scene) => scene.shotId === shot.shotId);
            const target = index + direction;
            if (target < 0 || target >= timelineOverride.shots.length)
                return;
            const scenes = [...timelineOverride.shots];
            [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
            setTimelineOverride(retimeShots(timelineOverride, scenes));
            seek(0);
            return;
        }
        const move = <T,>(items: T[], index: number) => {
            const next = [...items];
            const target = index + direction;
            if (index < 0 || target < 0 || target >= next.length)
                return next;
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        };
        if (commerce)
            setSku({
                ...sku,
                sellingPoints: move(sku.sellingPoints, sku.sellingPoints.findIndex((x) => x.key === shot.sellingPointKey)),
            });
        else
            setTopicBrief({
                ...topicBrief,
                chapters: move(topicBrief.chapters, topicBrief.chapters.findIndex((x) => x.chapterKey === shot.sellingPointKey)),
            });
        seek(0);
    }
    function applyEditingTemplate(template: EditingTemplate) {
        setDirection(previous => ({ ...previous, ...template.direction }));
        setStyle(template.style);
        setVolume(template.style.bgmVolume);
        const offsets: Record<string, number> = {};
        const patch: Record<string, ShotEdit> = {};
        for (const scene of activeTimeline.shots) {
            const candidates = template.shots.filter((item) => item.role === scene.role);
            const index = offsets[scene.role] ?? 0;
            const chosen = candidates[index % candidates.length];
            offsets[scene.role] = index + 1;
            if (chosen)
                patch[editKey(scene.shotId)] = {
                    durationSec: chosen.durationSec,
                    motionPreset: chosen.motionPreset,
                    camera: chosen.camera,
                    voice: chosen.voice,
                    speaker: chosen.speaker,
                };
        }
        setCaptionOverrides(undefined);
        setEdits((previous) => {
            const next = { ...previous };
            for (const [key, value] of Object.entries(patch))
                next[key] = { ...next[key], ...value };
            return next;
        });
        seek(0);
        setStatusBanner("已套用剪辑模板");
    }
    function addScene() {
        setCaptionOverrides(undefined);
        if (timelineOverride) {
            const index = timelineOverride.shots.at(-1)?.role === "cta"
                ? timelineOverride.shots.length - 1
                : timelineOverride.shots.length;
            const scenes = [...timelineOverride.shots];
            scenes.splice(index, 0, {
                shotId: crypto.randomUUID(),
                role: "scene",
                headline: "新镜头",
                narration: "请填写这段口播。",
                durationSec: 3,
                startSec: 0,
                motionPreset: "parallax_push_in",
                preserveOriginalPixels: commerce,
            });
            setTimelineOverride(retimeShots(timelineOverride, scenes));
            setSelectedVariantIdx(-1);
            openPanel("分镜");
            seek(0);
            return;
        }
        const id = crypto.randomUUID();
        if (commerce)
            setSku((prev) => ({
                ...prev,
                sellingPoints: [
                    ...prev.sellingPoints,
                    {
                        key: id,
                        headline: "新卖点",
                        specBadge: "商品细节",
                        narration: "请填写这段商品介绍。",
                        durationSec: 3,
                        useControlledI2v: false,
                    },
                ],
            }));
        else
            setTopicBrief((prev) => ({
                ...prev,
                chapters: [
                    ...prev.chapters,
                    {
                        chapterKey: id,
                        chapterTitle: "新章节",
                        narration: "请填写这段章节口播。",
                        durationSec: 3,
                    },
                ],
            }));
        setSelectedVariantIdx(-1);
        openPanel("分镜");
        setPlaying(false);
    }
    async function browseTrack(key: keyof Stems) {
        try {
            const file = await invoke<string>("pick_local_media", {
                kind: key === "plateVideoPath" ? "video" : "audio",
            });
            if (file)
                setStems((prev) => ({ ...prev, [key]: file }));
        }
        catch {
            setStatusBanner("可直接粘贴本机文件的完整路径");
        }
    }
    const blocked = !!busyAction || !ready;
    const actualText = shots.map((s) => s.headline + " " + s.narration).join(" ");
    const issues = commerce
        ? scanCommerceCompliance({
            ...sku,
            golden3sHook: { ...sku.golden3sHook, narration: actualText },
        }).issues.map((x) => x.matchedToken)
        : auditTopicNumericClaims({
            ...topicBrief,
            openingHook: { ...topicBrief.openingHook, narration: actualText },
        }).unverifiedNumbers;
    const formats = commerce && !timelineOverride
        ? (["9:16", "3:4", "1:1"] as const)
        : (["16:9", "9:16", "1:1", "3:4"] as const);
    const aspect = activeTimeline.aspectRatio;
    const tabNames = {
        生产工具: "生产工具",
        定时日更: "日更",
        分镜: "剪辑",
        项目资料: "项目",
        素材与音轨: "素材",
        生成工具: "生成",
        导出记录: "交付",
        批量任务: "批量",
        人物管理: "人物",
        素材转写: "转写",
        素材剪辑: "剪片",
        参考复刻: "复刻",
        运行设置: "设置",
        项目分析: "分析",
        脚本工具: "脚本",
    };
    if(visible&&route?.tool)return <ToolWorkspace route={route} ready={ready&&activeTimeline.projectId===route.projectId} busy={!!busyAction} status={statusBanner}>
      {route.projectId&&ready&&activeTimeline.projectId===route.projectId&&<>
        <div className="tool-shot"><label>{uiText("当前分镜")}<select aria-label={uiText("工具当前分镜")} disabled={!!busyAction} value={shot.shotId} onChange={event=>{const selected=shots.find(item=>item.shotId===event.target.value);if(selected)seek(Math.round(selected.startSec*activeTimeline.fps));}}>{shots.map((item,index)=><option key={item.shotId} value={item.shotId}>{index+1} · {item.headline||item.narration}</option>)}</select></label></div>
        {route.tool==="neowow"&&<NeowowCanvasPanel key={activeTimeline.projectId+":"+shot.shotId} lane={workbench} projectId={activeTimeline.projectId} shotId={shot.shotId} prompt={visualPrompt([shot.description,shot.headline,direction.presenter?.appearance].filter(Boolean).join("\n"),shot.camera,style.look,commerce)} narration={shots.map(item=>item.narration).join(" ")} accountId={activation?.accountId??"acc_demo_001"} deviceFingerprint={deviceFingerprint} token={activation?.token} initialAspect={activeTimeline.aspectRatio} presenterReferences={direction.presenter?.referenceImages} prepare={saveProject} begin={()=>setBusyAction("neowow-canvas")} finish={()=>setBusyAction(null)} apply={(file,kind)=>{void adoptToolFile(file,kind).catch(error=>setStatusBanner(error.message));}}/>}
        {route.tool==="media-lab"&&<><ImportedMediaPanel key={"import:"+activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} apply={file=>{void adoptToolFile(file).catch(error=>setStatusBanner(error.message));}}/><details className="tool-quick-edit"><summary>{uiText("本机素材快速剪辑")}</summary><MediaEditor key={"editor:"+activeTimeline.projectId} apply={file=>{void adoptToolFile(file).catch(error=>setStatusBanner(error.message));}}/></details></>}
        {route.tool==="schedule"&&<SchedulePanel key={activeTimeline.projectId} lane={workbench} snapshot={snapshot} token={activation?.token} openBatch={()=>navigateStudio("/batch?lane="+workbench)}/>}
        <output role="status">{uiText(statusBanner)}</output>
      </>}
    </ToolWorkspace>;
    if(visible&&preferences.mode==="basic"&&route?.projectId&&route.stage==="production")return <div className="project-shell ai-film-workspace"><StudioSidebar/><main className="ai-film-main">{activationRequired&&!activation&&<StudioSessionPanel/>}<header><h1>{activeTimeline.title}</h1><button onClick={()=>navigateStudio("/project/"+encodeURIComponent(activeTimeline.projectId)+"/script?lane="+workbench)}>{uiText("返回脚本")}</button></header>{ready&&activeTimeline.projectId===route.projectId?<StoryboardFilmPanel managed lane={workbench} projectId={activeTimeline.projectId} accountId={activation?.accountId??"acc_demo_001"} deviceFingerprint={deviceFingerprint} token={activation?.token} prepare={saveProject} refresh={reloadDynamicProject} begin={()=>setBusyAction("storyboard-ai")} finish={()=>setBusyAction(null)}/>:<p>{uiText("正在打开项目…")}</p>}</main></div>;
    if(visible&&route?.panel==="批量任务"&&!route.projectId)return <BatchWorkspace lane={workbench} token={activation?.token}/>;
    if (visible && route?.projectId && (((preferences.mode === "basic" || route.auto) && ["script", "assets", "video", "export"].includes(route.stage ?? "script")) || (preferences.mode === "director" && route.stage === "export")))
        return <BasicWorkflow token={activation?.token} key={activeTimeline.projectId} route={route} project={snapshot()} timeline={activeTimeline} ready={ready && activeTimeline.projectId === route.projectId} busy={!!busyAction} status={uiText(statusBanner)} save={saveProject} edit={editShot} refresh={reloadDynamicProject} generate={rewriteScriptViaLocalLlm}/>;
    if (visible && preferences.mode === "director" && route?.projectId && route.stage === "video")
        return <DirectorVideoWorkspace key={activeTimeline.projectId} timeline={activeTimeline} project={snapshot()} ready={ready && activeTimeline.projectId === route.projectId} busy={!!busyAction} status={uiText(statusBanner)} save={saveProject} changeStyle={next => { setStyle(next); setVolume(next.bgmVolume); }} changeAspect={next => {
                setAspectRatio(next);
                if (timelineOverride)
                    setTimelineOverride(previous => previous ? { ...previous, aspectRatio: next } : previous);
                if (!commerce)
                    setTopicBrief(previous => ({ ...previous, aspectRatio: next }));
            }} editShot={index => { seek(Math.round(shots[index].startSec * activeTimeline.fps)); openPanel("素材与音轨"); }}/>;
    return (<div className="project-shell director-workspace"><StudioSidebar disabled={!!busyAction}/>
    <div className={"studio" + (panel === "素材转写" ? " media-workspace" : "")}>
      <header className="topbar">
        <div className="director-project-title"><strong>{ready ? title : preferences.t("正在打开项目…", "Opening project…")}</strong><small>{preferences.t("导演工作台", "Director workspace")}</small></div>
        <div hidden className="brand">
          <i aria-hidden="true">
            <b />
            <b />
            <b />
          </i>{uiText("映作")}<span>{uiText("剪辑工作台")}</span>
        </div>
        <div className="lane-switch" aria-label={uiText("制作管线")}>
          {(["commerce", "topic"] as const).map((id) => (<button key={id} disabled={!!busyAction} aria-pressed={workbench === id} onClick={() => switchLane(id)}>
              {id === "commerce" ? uiText("商品视频") : uiText("主题视频")}
            </button>))}
        </div>
        {route?.projectId && <nav className="director-steps" aria-label={preferences.t("制作步骤", "Production steps")}>{[["script", preferences.t("脚本", "Script")], ["assets", preferences.t("素材", "Assets")], ["video", preferences.t("视频", "Video")], ["export", preferences.t("导出", "Export")]].map(([step, label], index) => <button key={step} disabled={blocked} aria-current={route.stage === step ? "step" : undefined} onClick={async () => {
                    if (await saveProject())
                        navigateStudio("/project/" + encodeURIComponent(activeTimeline.projectId) + "/" + step + "?lane=" + workbench);
                }}><span>{index + 1}</span>{uiText(label)}</button>)}</nav>}
        <div className="header-actions">
          {onHome && <button disabled={!!busyAction} onClick={onHome}>{uiText("项目首页")}</button>}
          <button onClick={saveProject} disabled={blocked}>{uiText("保存项目")}</button>
          <button className="primary" disabled={blocked} onClick={exportLocalDelivery}>
            {busyAction === "export" ? uiText("正在导出…") : uiText("导出成片")}
          </button>
        </div>
      </header>
      <main className="desk" inert={busyAction !== null || !ready ? true : undefined}>
        <nav className="rail" aria-label={uiText("工作区")}>
          {panels.map((item, i) => (<button aria-pressed={panel === item} key={item} onClick={() => openPanel(item)}>
              <span className={"nav-icon icon" + i} aria-hidden="true"/>
              {uiText(tabNames[item])}
            </button>))}
        </nav>
        <aside className="left pane">
          <div className="pane-header">
            <h2>{uiText(panel === "分镜" ? "分镜列表" : panel)}</h2>
            {panel === "分镜" && (<button className="small" onClick={addScene}>{uiText("＋ 添加")}</button>)}
          </div>
          {panel === "定时日更" && (<SchedulePanel lane={workbench} snapshot={snapshot} token={activation?.token} openBatch={() => openPanel("批量任务")}/>)}
          {panel === "生产工具" && (<ProductionTools timeline={activeTimeline} foreground={foreground} apply={(file) => editShot(shot.shotId, { visualAssetPath: file })} delivered={(result) => setDeliveries((previous) => [result, ...previous])}/>)}
          {panel === "分镜" && (<>
              <div className="variant">
                <label>{uiText("剪辑版本")}<select aria-label={uiText("剪辑版本")} value={selectedVariantIdx} onChange={(e) => {
                seek(0);
                setSelectedVariantIdx(Number(e.target.value));
            }}>
                    <option value={-1}>{uiText("原始剪辑")}</option>
                    {variants.map((v, i) => (<option key={v.variantCode} value={i}>{uiText("方案 ")}{String.fromCharCode(65 + i)} ·{" "}
                        {v.timeline.shots[0].headline}
                      </option>))}
                  </select>
                </label>
              </div>
              <div className="shotlist">
                {shots.map((s, i) => (<button key={s.shotId} aria-current={s.shotId === shot.shotId ? "step" : undefined} className="shotrow" onClick={() => seek(Math.round(s.startSec * activeTimeline.fps))}>
                    <span className="index">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>
                      <small>
                        {uiText(roles[s.role])} · {s.durationSec.toFixed(1)}{uiText(" 秒")}</small>
                      <strong>{s.headline || uiText("未命名镜头")}</strong>
                    </span>
                  </button>))}
              </div>
            </>)}
          {panel === "项目资料" && (<>
              <div className="project-tools">
                {library.length > 0 && (<label>{uiText("已保存的项目")}<select aria-label={uiText("打开项目")} value="" onChange={async (e) => {
                    const key = e.target.value;
                    if (!key ||
                        !window.confirm(uiText("打开保存版本会替换当前未保存的修改，继续吗？")))
                        return;
                    try {
                        const saved = await projectStorage(workbench, undefined, key);
                        if (saved) {
                            restoreProject(saved);
                            setStatusBanner("已打开本机项目");
                        }
                    }
                    catch {
                        setStatusBanner("打开项目失败");
                    }
                }}>
                      <option value="">{uiText("选择本机项目…")}</option>
                      {library.map((item) => (<option key={item.key} value={item.key}>
                          {item.name}
                        </option>))}
                    </select>
                  </label>)}
                <button onClick={newProject} disabled={blocked}>{uiText("新建空白项目")}</button>
                <button disabled={blocked} onClick={async () => {
                if (!window.confirm(uiText("确认删除当前工程记录？")))
                    return;
                try {
                    await deleteProject(workbench, activeTimeline.projectId);
                    resetProject();
                    setLibrary(await projectLibrary(workbench));
                    setStatusBanner("已删除工程记录");
                }
                catch (error) {
                    setStatusBanner((error as Error).message);
                }
            }}>{uiText("删除当前工程")}</button>
              </div>
              <ProjectForm key={title} commerce={commerce} sku={sku} topic={topicBrief} apply={(nextSku, nextTopic) => {
                setSku(nextSku);
                setTopicBrief(nextTopic);
                setStatusBanner("已应用项目资料");
            }}/>
              {commerce && (<ProductLibrary sku={sku} picture={foreground} open={(product) => {
                    setSku(product.sku);
                    setForeground(product.picture);
                    setCaptionOverrides(undefined);
                    setEdits({});
                    setSelectedVariantIdx(-1);
                    seek(0);
                    setStatusBanner("已载入商品");
                }}/>)}
              <TemplateLibrary lane={workbench} title={title} productName={commerce?sku.productName:undefined} timeline={activeTimeline} style={{ ...style, bgmVolume: volume }} direction={direction} apply={applyEditingTemplate}/>
              <BrandPanel value={brand} change={setBrand}/>
              <ProjectBackup lane={workbench} snapshot={snapshot} restore={restoreProject}/>
              <div className={"audit " + (issues.length ? "warn" : "")}>
                {issues.length
                ? uiText("待核实内容 · ") + [...new Set(issues)].join("、")
                : uiText("当前文案已通过项目规则检查")}
              </div>
            </>)}
          {panel === "素材与音轨" && (<div className="fields">
              {stems.voiceBinding && !activeTimeline.voiceStemPath && <p role="status" className="hint">{uiText("口播或时长已修改，合成时将重新配音并对齐字幕。")}</p>}
              {([
                ["主体图", foreground, true],
                ["背景图", background, false],
            ] as const).map(([label, img, front]) => (<section className="media-slot" key={uiText(label)}>
                  <div>
                    <b>{uiText(label)}</b>
                    {img && (<button className="link" onClick={() => (front ? setForeground : setBackground)(undefined)}>{uiText("移除")}</button>)}
                  </div>
                  {img && (<div className="asset">
                      <img src={img.url} alt=""/>
                      {img.name}
                    </div>)}
                  <label className="filepick">{uiText("选择图片")}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
                    void selectPicture(e.target.files?.[0], front);
                    e.target.value = "";
                }}/>
                  </label>
                </section>))}
              {([
                ["voiceStemPath", "旁白", "留空时通过 TTS 生成"],
                ["bgmFilePath", "背景音乐", "选择音频或粘贴路径"],
                ["sfxStemPath", "音效", "选择音频或粘贴路径"],
                ["plateVideoPath", "整片视频底片", "替代静态布景与主体图"],
            ] as const).map(([key, label, hint]) => (<label key={key}>
                  {uiText(label)}
                  <span className="path-control">
                    <input value={stems[key] ?? ""} placeholder={hint} onChange={(e) => setStems({
                    ...stems,
                    [key]: e.target.value.trim().replace(/^"|"$/g, "") ||
                        undefined,
                })}/>
                    <button onClick={() => browseTrack(key)} type="button">{uiText("浏览")}</button>
                  </span>
                </label>))}
              {ready && <BackgroundMusicUpload key={"BackgroundMusicUpload:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} prepare={saveProject} refresh={() => refreshCurrentProject(activeTimeline.projectId)} begin={() => setBusyAction("bgm-upload")} finish={() => setBusyAction(null)}/>}
              <AssetTakes refreshKey={assetRefresh} key={"AssetTakes:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} shotId={shot.shotId} currentFile={shot.visualAssetPath} apply={file => editShot(shot.shotId, { visualAssetPath: file })}/>
              {ready&&<details className="ai-storyboard-tools"><summary>{uiText("AI九宫格与整片制作")}</summary><StoryboardFilmPanel lane={workbench} projectId={activeTimeline.projectId} accountId={activation?.accountId??"acc_demo_001"} deviceFingerprint={deviceFingerprint} token={activation?.token} prepare={saveProject} refresh={reloadDynamicProject} begin={()=>setBusyAction("storyboard-ai")} finish={()=>setBusyAction(null)}/></details>}
              {ready && <MediaGenerationPanel key={"MediaGenerationPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} shotId={shot.shotId} currentFile={shot.visualAssetPath} prompt={shot.description || shot.headline} presenterReferences={direction.presenter?.referenceImages} prepare={saveProject} reload={reloadDynamicProject} begin={() => setBusyAction("media-generate")} finish={() => setBusyAction(null)} apply={file => { editShot(shot.shotId, { visualAssetPath: file }); setAssetRefresh(value => value + 1); }}/>}
              {ready && <AssetReviewPanel key={"AssetReviewPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId}/>}
              <StockPanel timeline={activeTimeline} applyAssignments={(items) => {
                setEdits((previous) => {
                    const next = { ...previous };
                    for (const item of items)
                        if (item.file)
                            next[editKey(item.shotId)] = {
                                ...next[editKey(item.shotId)],
                                visualAssetPath: item.file,
                            };
                    return next;
                });
            }} select={(file, type) => {
                if (type === "audio")
                    setStems((previous) => ({
                        ...previous,
                        bgmFilePath: file,
                    }));
                else
                    editShot(shot.shotId, { visualAssetPath: file });
            }}/>
              <label>{uiText("配乐音量 · ")}{Math.round(volume * 100)}%
                <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))}/>
              </label>
            </div>)}
          {panel === "生成工具" && (<div className="fields">
              <div className="service">
                <b>{gateway ? uiText("生成网关已连接") : uiText("生成网关待连接")}</b>
                <small>{GATEWAY_BASE}</small>
              </div>
              {!gateway && (<p className="hint">{uiText("在工程目录运行 npm run dev:gateway 后，可使用脚本、生图与积分试算。")}</p>)}
              {activationRequired && !activation && <StudioSessionPanel/>}
              {ready && <NeowowCanvasPanel key={"NeowowCanvasPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} shotId={shot.shotId} prompt={visualPrompt([shot.description, prompt, direction.presenter?.appearance].filter(Boolean).join("\n"), shot.camera, style.look, commerce)} narration={shots.map(s => s.narration).join(" ")} accountId={activation?.accountId ?? "acc_demo_001"} deviceFingerprint={deviceFingerprint} token={activation?.token} initialAspect={activeTimeline.aspectRatio} presenterReferences={direction.presenter?.referenceImages} prepare={saveProject} begin={() => setBusyAction("neowow-canvas")} finish={() => setBusyAction(null)} apply={(file, kind) => {
                    if (kind === "audio") {
                        setStems(previous => ({ ...previous, voiceStemPath: file }));
                        setCaptionOverrides(undefined);
                    }
                    else {
                        editShot(shot.shotId, { visualAssetPath: file });
                        setAssetRefresh(value => value + 1);
                    }
                }}/>}
              <QuickProduce token={activation?.token} key={"QuickProduce:" + activeTimeline.projectId} autoStart={Boolean(route?.auto &&
                ready &&
                route.projectId === activeTimeline.projectId)} onBusy={(busy) => setBusyAction(busy ? "pipeline" : null)} lane={workbench} snapshot={snapshot} apply={restoreProject} request={gatewayFetch} queued={() => openPanel("批量任务")}/>
              <TaskHistory accountId={activation?.accountId ?? "acc_demo_001"} request={gatewayFetch} apply={(file, kind) => {
                if (kind === "audio") {
                    setStems((previous) => ({
                        ...previous,
                        voiceStemPath: file,
                    }));
                    setCaptionOverrides(undefined);
                }
                else
                    editShot(shot.shotId, { visualAssetPath: file });
            }}/>
              <ScriptDirectionPanel commerce={commerce} value={direction} change={setDirection}/>
              <label>{uiText("脚本质量")}<select aria-label={uiText("脚本质量")} value={scriptQuality} onChange={(event) => setScriptQuality(event.target.value)}>
                  <option value="fast">{uiText("快速脚本模型")}</option>
                  <option value="high">{uiText("高质量脚本模型")}</option>
                </select>
              </label>
              <button disabled={blocked} onClick={rewriteScriptViaLocalLlm}>{uiText("根据项目资料重写全片脚本")}</button>
              <label>{uiText("画面提示词")}<textarea aria-label={uiText("画面提示词")} value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}/>
              </label>
              <button disabled={blocked || !prompt.trim()} onClick={generateBgViaLocalImageModel}>{uiText("本地 GPT Image 2.6 生图")}</button>
              <label>{uiText("NeoWoW 生成类型")}<select aria-label={uiText("NeoWoW 生成类型")} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                  <option value="video_i2v">{uiText("视频")}</option>
                  <option value="image">{uiText("背景图")}</option>
                  <option value="tts_clone">{uiText("全片普通话配音")}</option>
                </select>
              </label>
              {kind === "image" && (<label>{uiText("2K 生图模型")}<select aria-label={uiText("2K 生图模型")} value={imageModel} onChange={(e) => setImageModel(e.target.value)}>
                    <option value="gpt-image-2.6-flare">
                      GPT Image 2.6 Flare
                    </option>
                    <option value="gpt-image-2.6-sunburst">
                      GPT Image 2.6 Sunburst
                    </option>
                  </select>
                </label>)}
              {kind === "tts_clone" && (<p className="hint">{uiText("SeedAudio 1.0 将朗读当前版本全部分镜的口播。")}</p>)}
              {kind === "video_i2v" && (<>
                  <label>{uiText("NeoWoW 视频模型")}<select aria-label={uiText("NeoWoW 视频模型")} value={videoModelId} onChange={(e) => setVideoModelId(e.target.value)}>
                      <option value="neo-video-2-0">Seedance 2.0</option>
                      <option value="doubao-seedance-2-5-260628">
                        Seedance 2.5
                      </option>
                      <option value="wan3.0-video">Wan 3.0</option>
                    </select>
                  </label>
                  <div className="pair">
                    <label>{uiText("分辨率")}<select aria-label={uiText("分辨率")} value={videoResolution} onChange={(e) => setVideoResolution(e.target.value as typeof videoResolution)}>
                        <option>720p</option>
                        <option>1080p</option>
                      </select>
                    </label>
                    <label>{uiText("时长（秒）")}<input type="number" min={1} max={15} value={clipSeconds} onChange={(e) => setClipSeconds(Number(e.target.value))}/>
                    </label>
                  </div>
                </>)}
              {kind !== "tts_clone" && (<label>{uiText("参考图地址（可选）")}<input type="url" value={reference} placeholder="https://…" onChange={(e) => setReference(e.target.value)}/>
                </label>)}
              <button disabled={blocked ||
                (kind !== "tts_clone" && !prompt.trim()) ||
                (kind === "video_i2v" &&
                    (clipSeconds < 1 || clipSeconds > 15)) ||
                (kind !== "tts_clone" &&
                    !!reference &&
                    !/^https:\/\//i.test(reference.trim()))} onClick={requestNeowowDryRunQuote}>{uiText("试算生成积分")}</button>
              {job && (<section className="delivery">
                  <b>{uiText("生成任务 · ")}{job.status}</b>
                  <small>{job.jobId}</small>
                  <button disabled={blocked} onClick={async () => {
                    setBusyAction("poll");
                    try {
                        const res = await gatewayFetch("/v1/jobs/" + encodeURIComponent(job.jobId) + "/poll", {});
                        const d = await res.json();
                        if (!res.ok)
                            throw new Error(d.error);
                        setJob(d);
                    }
                    catch (e) {
                        setStatusBanner("查询失败：" + (e as Error).message);
                    }
                    finally {
                        setBusyAction(null);
                    }
                }}>{uiText("查询生成结果")}</button>
                  {job.errorMessage && <p>{job.errorMessage}</p>}
                  {job.resultUrls?.map((url) => (<input key={url} value={url} readOnly onFocus={(e) => e.target.select()} aria-label={uiText("生成素材地址")}/>))}
                </section>)}
            </div>)}
          {panel === "脚本工具" && (<>
              <ScriptImportPanel key={"ScriptImportPanel:" + activeTimeline.projectId} lane={workbench} title={title} snapshot={snapshot} apply={(project) => {
                restoreProject(project);
                openPanel("分镜");
            }}/>
              {ready && <DubScriptPanel key={"DubScriptPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} prepare={saveProject} refresh={() => refreshCurrentProject(activeTimeline.projectId)} begin={() => setBusyAction("dub")} finish={() => setBusyAction(null)}/>}
              {ready && <ScriptReviewPanel key={"ScriptReviewPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} timeline={activeTimeline} prepare={saveProject} apply={patches => {
                    setEdits(previous => {
                        const next = { ...previous };
                        for (const patch of patches) {
                            const key = editKey(patch.shotId);
                            next[key] = { ...next[key], ...(patch.narration !== undefined ? { narration: patch.narration } : {}), ...(patch.description !== undefined ? { description: patch.description } : {}) };
                        }
                        return next;
                    });
                    if (patches.some(patch => patch.narration !== undefined))
                        setCaptionOverrides(undefined);
                }}/>}
              <ScriptVersions lane={workbench} projectId={activeTimeline.projectId} snapshot={snapshot} restore={restoreProject}/>
            </>)}
          {panel === "项目分析" && (<>
              <InsightsPanel lane={workbench}/>
              <MetricsPanel key={"MetricsPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} direction={direction}/>
            </>)}
          {panel === "运行设置" && (<>
              <RuntimeStatus />
              <div className="fields">
                <ModelSettings request={gatewayFetch} select={setScriptModel}/>
              </div>
            </>)}
          {ready && panel === "参考复刻" && (<ReferencePanel key={"ReferencePanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} prepare={saveProject} refresh={() => refreshCurrentProject(activeTimeline.projectId)} begin={() => setBusyAction("reference-edit")} finish={() => setBusyAction(null)} apply={(referenceStructure) => setDirection((previous) => ({
                ...previous,
                referenceStructure,
            }))}/>)}
          {panel === "素材剪辑" && (<MediaEditor apply={(file) => editShot(shot.shotId, { visualAssetPath: file })}/>)}
          {ready && panel === "素材转写" && <ImportedMediaPanel key={"ImportedMediaPanel:" + activeTimeline.projectId} lane={workbench} projectId={activeTimeline.projectId} apply={file => { editShot(shot.shotId, { visualAssetPath: file }); openPanel("分镜"); }}/>}
          {panel === "素材转写" && (<details className="legacy-transcript"><summary>{uiText("采用独立音频作为旁白")}</summary><TranscriptPanel apply={(result) => {
                const ratio = result.duration / activeTimeline.totalDurationSec;
                const nextEdits = { ...edits };
                let cursor = 0;
                const total = Math.max(activeTimeline.shots.length, Math.ceil(result.duration * activeTimeline.fps));
                for (const [index, scene] of activeTimeline.shots.entries()) {
                    const end = index === activeTimeline.shots.length - 1
                        ? total
                        : Math.max(cursor + 1, Math.min(total - (activeTimeline.shots.length - index - 1), Math.round((scene.startSec + scene.durationSec) *
                            ratio *
                            activeTimeline.fps)));
                    nextEdits[editKey(scene.shotId)] = {
                        ...nextEdits[editKey(scene.shotId)],
                        durationSec: (end - cursor) / activeTimeline.fps,
                    };
                    cursor = end;
                }
                setEdits(nextEdits);
                setStems((previous) => ({
                    ...previous,
                    voiceStemPath: result.voiceFile,
                }));
                setCaptionOverrides(result.captions);
                seek(0);
                setStatusBanner("已应用转写旁白与字幕");
            }}/></details>)}
          {panel === "人物管理" && (<PresenterPanel key={"PresenterPanel:" + activeTimeline.projectId} lane={workbench} value={direction.presenter} change={(presenter) => {
                setDirection((previous) => ({ ...previous, presenter }));
                if (presenter)
                    setStyle((previous) => ({
                        ...previous,
                        voice: presenter.voice,
                        voiceRate: presenter.voiceProfile?.speed ?? 1,
                    }));
            }}/>)}
          {panel === "批量任务" && (<div className="fields">
              <BatchPanel token={activation?.token} lane={workbench} open={(delivery) => {
                setDeliveries((previous) => previous.some((item) => item.mp4Path === delivery.mp4Path)
                    ? previous
                    : [delivery, ...previous]);
                openPanel("导出记录");
            }}/>
            </div>)}
          {panel === "导出记录" && (<div className="fields">
              <AbRenderPanel verify={() => assertProjectCopy(snapshot(), activeTimeline)} timeline={activeTimeline} foreground={foreground} background={background}/>
              <StylePanel style={{ ...style, bgmVolume: volume }} change={(next) => {
                setStyle(next);
                setVolume(next.bgmVolume);
            }}/>
              <PublishCopy key={"PublishCopy:" + activeTimeline.projectId} title={title} timeline={activeTimeline} value={publish} request={gatewayFetch} change={(platform, material) => setPublish((previous) => ({
                ...previous,
                [platform]: material,
            }))}/>
              {!deliveries.length && (<p className="hint">{uiText("点击右上角“导出成片”，这里会显示 MP4 和剪映草稿的位置。")}</p>)}
              {deliveries.map((d) => (<section className="delivery" key={d.mp4Path}>
                  <b>{d.title}</b>
                  <RevealFileButton file={d.mp4Path}/>
                  <video className="delivery-video" controls preload="metadata" src={SIDECAR_BASE +
                    "/v1/delivery/video?source=" +
                    encodeURIComponent(d.mp4Path)}/>
                  <PlatformExport source={d.mp4Path}/>
                  <BuyingTools source={d.mp4Path} projectId={activeTimeline.projectId} lane={workbench}/>
                  <DeliveryAssets source={d.mp4Path} title={d.title}/>
                  <QualityPanel source={d.mp4Path}/>
                  {[
                    ["MP4 成片", d.mp4Path],
                    ["剪映草稿", d.zipArchivePath],
                ].filter(([, path]) => !!path).map(([label, path]) => (<label key={uiText(label)}>
                      {uiText(label)}
                      <input value={path} readOnly onFocus={(e) => e.target.select()}/>
                    </label>))}
                </section>))}
            </div>)}
        </aside>
        <section className="monitor">
          <div className="monitor-head">
            <div>
              <small>{commerce ? uiText("商品视频") : uiText("主题视频")}</small>
              <h1>{title}</h1>
            </div>
            <label className="ratio">{uiText("画幅")}<select aria-label={uiText("画幅")} value={aspect} onChange={(e) => {
            setAspectRatio(e.target.value as typeof aspectRatio);
            if (timelineOverride)
                setTimelineOverride({
                    ...timelineOverride,
                    aspectRatio: e.target
                        .value as TimelineSpec["aspectRatio"],
                });
            else if (commerce)
                setAspectRatio(e.target.value as typeof aspectRatio);
            else
                setTopicBrief({
                    ...topicBrief,
                    aspectRatio: e.target.value as typeof aspect,
                });
        }}>
                {formats.map((a) => (<option key={a}>{a}</option>))}
              </select>
            </label>
          </div>
          <div className="stage">
            <div className="frame" style={{
            aspectRatio: aspect.replace(":", "/"),
            "--ratio": Number(aspect.split(":")[0]) / Number(aspect.split(":")[1]),
        } as React.CSSProperties}>
              {background && (<img className="back" src={background.url} alt=""/>)}
              <MonitorVisual file={shot.visualAssetPath} preview={visualPreview&&visualPreview.file===shot.visualAssetPath?visualPreview.image:undefined} fallback={foreground?.url} alt={shot.visualAssetPath ?? foreground?.name} localTime={Math.max(0,seconds-shot.startSec)} segmentOffset={shot.referenceCut?.segment&&shot.referenceCut.segment.path===shot.visualAssetPath?shot.referenceCut.segment.offset:undefined} playing={playing&&visible} cover={shot.visualFit==="cover"} style={{
                transform: "translate(-50%,-50%) translate(" +
                    camera.translateX * 0.2 +
                    "px," +
                    camera.translateY * 0.2 +
                    "px) scale(" +
                    camera.scale +
                    ")",
            }}/>
              <span className="poster-head">{shot.headline}</span>
              <span className="poster-caption">{shot.narration}</span>
            </div>
          </div>
          <div className="transport">
            <button aria-label={playing ? uiText("暂停") : uiText("播放分镜")} onClick={() => setPlaying(!playing)}>
              {playing ? "Ⅱ" : "▶"}
            </button>
            <b>{timecode(seconds)}</b>
            <span>/ {timecode(activeTimeline.totalDurationSec)}</span>
            <small>
              {stems.plateVideoPath
            ? uiText("分镜示意 · 底片在导出时合成") : uiText("分镜预览")}{" "}
              · {activeTimeline.fps} fps
            </small>
          </div>
        </section>
        <aside className="inspect pane">
          <div className="pane-header">
            <h2>{uiText("镜头编辑")}</h2>
            <span className="count">
              {String(shotIndex + 1).padStart(2, "0")} /{" "}
              {String(shots.length).padStart(2, "0")}
            </span>
          </div>
          <div className="fields">
            <div className="role">{uiText(roles[shot.role])}{uiText("镜头")}</div>
            <label>{uiText("镜头素材")}<span className="path-control">
                <input aria-label={uiText("镜头素材路径")} value={shot.visualAssetPath ?? ""} placeholder={uiText("本机图片或视频路径")} onChange={(event) => editShot(shot.shotId, {
            visualAssetPath: event.target.value.trim() || undefined,
        })}/>
                <button onClick={async () => {
            try {
                const file = await invoke<string>("pick_local_media", {
                    kind: "visual",
                });
                if (file)
                    editShot(shot.shotId, { visualAssetPath: file });
            }
            catch {
                setStatusBanner("请粘贴本机素材的完整路径");
            }
        }}>{uiText("浏览")}</button>
              </span>
            </label>
            <label>{uiText("画面动作描述")}<textarea aria-label={uiText("画面动作描述")} value={shot.description ?? ""} maxLength={2000} onChange={e => editShot(shot.shotId, { description: e.target.value })}/></label>
            <label>{uiText("画面标题")}<input value={shot.headline} onChange={(e) => editShot(shot.shotId, { headline: e.target.value })}/>
            </label>
            <label>{uiText("本镜口播音色")}<select aria-label={uiText("本镜口播音色")} value={shot.voice ?? ""} onChange={(event) => editShot(shot.shotId, {
            voice: (event.target.value as TimelineSpec["voice"]) ||
                undefined,
        })}>
                <option value="">{uiText("跟随全片")}</option>
                {SPEECH_VOICES.map(voice => <option key={voice.id} value={voice.id}>{uiText(voice.label)} · {uiText(voice.name)}</option>)}
                {shot.voice && !SPEECH_VOICES.some(voice => voice.id === shot.voice) && <option value={shot.voice}>{shot.voice}</option>}
              </select>
            </label>
            <label>{uiText("口播与字幕")}<textarea aria-label={uiText("口播与字幕")} rows={4} value={shot.narration} onChange={(e) => editShot(shot.shotId, { narration: e.target.value })}/>
            </label>
            <div className="pair">
              <label>{uiText("时长（秒）")}<input key={shot.shotId + "-" + shot.durationSec} defaultValue={+shot.durationSec.toFixed(2)} type="number" min={0.5} max={60} step={0.1} onBlur={(e) => {
            const n = e.target.valueAsNumber;
            if (n >= 0.5 && n <= 60)
                editShot(shot.shotId, { durationSec: n });
            else
                e.target.value = String(shot.durationSec);
        }}/>
              </label>
              <label>{uiText("运镜")}<select aria-label={uiText("运镜")} value={shot.motionPreset} onChange={(e) => editShot(shot.shotId, {
            motionPreset: e.target.value as typeof shot.motionPreset,
        })}>
                  {Object.entries(motions).map(([key, label]) => (<option key={key} value={key}>
                      {uiText(label)}
                    </option>))}
                </select>
              </label>
            </div>
            <label>{uiText("素材检索词")}<input aria-label={uiText("素材检索词")} value={shot.stockQuery ?? ""} placeholder="English visual keywords" maxLength={160} onChange={(event) => editShot(shot.shotId, { stockQuery: event.target.value })}/>
            </label>
            <CameraPanel value={shot.camera} change={(camera) => editShot(shot.shotId, { camera })}/>
            {(shot.sellingPointKey || timelineOverride) && (<label>{uiText("真实参数或证据标注")}<input key={shot.shotId + "-" + shot.badgeText} defaultValue={shot.badgeText ?? ""} onBlur={(event) => {
                if (commerce && !event.target.value.trim()) {
                    event.target.value = shot.badgeText ?? "";
                    return;
                }
                if (timelineOverride) {
                    editShot(shot.shotId, { badgeText: event.target.value });
                    return;
                }
                if (commerce)
                    setSku((previous) => ({
                        ...previous,
                        sellingPoints: previous.sellingPoints.map((point) => point.key === shot.sellingPointKey
                            ? { ...point, specBadge: event.target.value }
                            : point),
                    }));
                else
                    setTopicBrief((previous) => ({
                        ...previous,
                        chapters: previous.chapters.map((chapter) => chapter.chapterKey === shot.sellingPointKey
                            ? { ...chapter, evidenceBadge: event.target.value }
                            : chapter),
                    }));
            }}/>
              </label>)}
            {selectedVariantIdx === -1 &&
            (shot.sellingPointKey || timelineOverride) && (<div className="pair">
                  <button disabled={timelineOverride ? shotIndex === 0 : shotIndex <= 1} onClick={() => moveScene(-1)}>{uiText("前移一镜")}</button>
                  <button disabled={timelineOverride
                ? shotIndex >= shots.length - 1
                : shotIndex >= shots.length - 2} onClick={() => moveScene(1)}>{uiText("后移一镜")}</button>
                </div>)}
            {timelineOverride && shots.length > 1 && (<button onClick={() => {
                setTimelineOverride(retimeShots(timelineOverride, timelineOverride.shots.filter((scene) => scene.shotId !== shot.shotId)));
                setCaptionOverrides(undefined);
                seek(0);
            }}>{uiText("移除此镜头")}</button>)}
            {!timelineOverride &&
            shot.sellingPointKey &&
            (commerce ? sku.sellingPoints : topicBrief.chapters).length >
                1 && (<button onClick={() => {
                if (commerce)
                    setSku({
                        ...sku,
                        sellingPoints: sku.sellingPoints.filter((x) => x.key !== shot.sellingPointKey),
                    });
                else
                    setTopicBrief({
                        ...topicBrief,
                        chapters: topicBrief.chapters.filter((x) => x.chapterKey !== shot.sellingPointKey),
                    });
                seek(0);
            }}>{uiText("移除此镜头")}</button>)}
          </div>
        </aside>
        <section className="timeline">
          <div className="timeline-title">
            <h2>{uiText("剪辑时间线")}</h2>
            <small>
              {shots.length}{uiText(" 镜头 · ")}{activeTimeline.totalDurationSec.toFixed(1)}{" "}{uiText("秒")}</small>
          </div>
          <div className="track">
            <span>{uiText("画面")}</span>
            <div className="clips">
              {shots.map((s, i) => (<button key={s.shotId} style={{ flex: s.durationSec }} aria-pressed={i === shotIndex} onClick={() => seek(Math.round(s.startSec * activeTimeline.fps))}>
                  {String(i + 1).padStart(2, "0")}　{s.headline}
                </button>))}
            </div>
          </div>
          <div className="track">
            <span>{uiText("定位")}</span>
            <input type="range" aria-label={uiText("时间线定位")} min={0} max={totalFrames - 1} value={currentFrame} onChange={(e) => seek(Number(e.target.value))}/>
          </div>
        </section>
      </main>
      <footer role="status">
        <b>{uiText("映作 Studio")}</b>
        <span>{uiText(statusBanner)}</span>
        <small>v0.3.0</small>
      </footer>
      {pendingQuote && (<div className="scrim">
          <section className="dialog" role="dialog" aria-modal="true" aria-label={uiText("确认生成报价")}>
            <h2>{uiText("确认生成报价")}</h2>
            <p>
              {pendingQuote.modelDisplayName}（{pendingQuote.modelId}）
            </p>
            {pendingQuote.kind !== "tts_clone" && (<p>
                {pendingQuote.resolution} · {pendingQuote.aspectRatio}
                {pendingQuote.durationSec
                    ? " · " + pendingQuote.durationSec + uiText(" 秒")
                    : ""}
              </p>)}
            <p>{pendingQuote.referenceSummary}</p>
            <p>{uiText("预计 ")}{pendingQuote.estimatedPoints}{uiText(" 积分 · NeoWoW 余额")}{" "}
              {pendingQuote.upstreamAccountPoints ?? "未知"}{uiText(" · 钱包")}{" "}
              {pendingQuote.currentBalancePoints}
            </p>
            {pendingQuote.warnings.map((w) => (<p key={w}>{w}</p>))}
            <div className="header-actions">
              <button disabled={blocked} onClick={() => setPendingQuote(null)}>{uiText("取消")}</button>
              <button className="primary" disabled={blocked ||
                pendingQuote.pricingSource !== "neowow_live_dry_run" ||
                !pendingQuote.sufficientBalance ||
                pendingQuote.upstreamAccountPoints == null} onClick={() => confirmAndDispatchQuote(pendingQuote)}>{uiText("确认积分并生成")}</button>
            </div>
          </section>
        </div>)}
    </div></div>);
}
