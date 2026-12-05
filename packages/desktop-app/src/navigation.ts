import type { Lane } from "./workspace";
export const WORKBENCH_PANELS = [
  "分镜",
  "项目资料",
  "素材与音轨",
  "生成工具",
  "导出记录",
  "批量任务",
  "人物管理",
  "素材转写",
  "素材剪辑",
  "参考复刻",
  "运行设置",
  "项目分析",
  "脚本工具",
  "生产工具",
  "定时日更",
] as const;
export type StudioPanel = (typeof WORKBENCH_PANELS)[number];
export type StudioRoute = {
  kind:
    | "home"
    | "projects"
    | "new"
    | "topic"
    | "clone"
    | "showcase"
    | "workbench"
    | "missing"
    | "presenters"
    | "settings"
    | "products";
  lane?: Lane;
  projectId?: string;
  panel?: StudioPanel;
  auto?: boolean;
  stage?: string;
  tool?:"neowow"|"media-lab"|"schedule";
};
const stages: Record<string, StudioPanel> = {
  script: "脚本工具",
  assets: "素材与音轨",
  production: "生成工具",
  video: "导出记录",
  export: "导出记录",
  transcript: "素材转写",
  reference:"参考复刻",
};
export function readStudioRoute(value = location.href): StudioRoute {
  const url = new URL(value),
    path = url.pathname.replace(/\/$/, "") || "/",
    lane =
      url.searchParams.get("lane") === "topic"
        ? "topic"
        : url.searchParams.get("lane") === "commerce"
          ? "commerce"
          : undefined;
  const pages: Record<string, StudioRoute["kind"]> = {
    "/": "home",
    "/start": "home",
    "/projects": "projects",
    "/project/new": "new",
    "/project/topic": "topic",
    "/project/clone": "clone",
    "/examples/showcase": "showcase",
    "/presenters":"presenters",
    "/settings":"settings",
    "/products":"products",
  };
  if (pages[path])
    return {
      kind: pages[path],
      lane: pages[path] === "topic" ? "topic" : lane,
    };
  const tools: Record<string, StudioPanel> = {
    "/batch": "批量任务",
    "/presenters": "人物管理",
    "/products": "项目资料",
    "/media-lab": "素材剪辑",
    "/neowow": "生成工具",
    "/settings": "运行设置",
    "/schedule": "定时日更",
  };
  if (tools[path]) return { kind: "workbench", lane, panel: tools[path],...(["/neowow","/media-lab","/schedule"].includes(path)?{tool:path.slice(1) as "neowow"|"media-lab"|"schedule",projectId:url.searchParams.get("projectId")||undefined,stage:"tool"}:{}) };
  const match = /^\/project\/([^/]+)(?:\/([^/]+))?$/.exec(path);
  if (match) {
    let projectId: string;
    try { projectId = decodeURIComponent(match[1]); } catch { return { kind: "missing", lane }; }
    return {
      kind: "workbench",
      lane,
      projectId,
      stage:match[2]??(url.searchParams.has("panel")?"advanced":"script"),
      panel:WORKBENCH_PANELS.includes(url.searchParams.get("panel") as StudioPanel)?url.searchParams.get("panel") as StudioPanel:stages[match[2]??"script"]??"分镜",
      auto: url.searchParams.get("auto") === "free",
    };
  }
  if (path === "/workbench") {
    const panel = url.searchParams.get("panel");
    return {
      kind: "workbench",
      lane,
      panel: WORKBENCH_PANELS.includes(panel as StudioPanel)
        ? (panel as StudioPanel)
        : undefined,
    };
  }
  return { kind: "missing", lane };
}
export function navigateStudio(path: string) {
  history.pushState({}, "", path);
  window.dispatchEvent(new Event("studio:navigation"));
}
