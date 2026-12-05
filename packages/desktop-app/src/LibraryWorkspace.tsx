import {studioFetch as fetch} from "./runtime-endpoints";
import {PaidGenerationSettings} from "./PaidGenerationSettings";
import {DataBackupPanel} from './DataBackupPanel';
import {SIDECAR_BASE} from "./runtime-endpoints";
import {useStudioSession,StudioSessionPanel} from "./StudioSession";
import {RuntimeSettingsEditor} from "./RuntimeSettingsEditor";
import { uiText } from "./ui-text";
import { StudioSidebar } from "./StudioSidebar";
import { ExamplesWorkspace } from "./ExamplesWorkspace";
import { ProductsWorkspace } from "./ProductsWorkspace";
import { useEffect, useState } from "react";
import type { ScenarioType, Presenter } from "@platform/contracts";
import { navigateStudio } from "./navigation";
import { PresenterPanel } from "./PresenterPanel";
import { MediaConnectionsEditor } from "./MediaConnectionsEditor";
import { ModelSettings } from "./ModelSettings";
import { RuntimeStatus } from "./RuntimeStatus";
export function LibraryWorkspace({ kind, lane }: {
    kind: "presenters" | "settings" | "products" | "showcase";
    lane: ScenarioType;
}) {
    const session=useStudioSession();
    const [presenter, setPresenter] = useState<Presenter>(), [gatewayReady, setGatewayReady] = useState(false), [notice, setNotice] = useState("");
    const sidebar = [["工作台", "/"], ["参考片复刻", "/project/clone"], ["我的项目", "/projects"], ["制作示例", "/examples/showcase"], ["商品库", "/products"], ["主播库", "/presenters"], ["批量任务", "/batch"], ["素材实验室", "/media-lab"], ["NeoWoW", "/neowow"], ["设置", "/settings"]];
    async function ensureGateway() {
        try {
            const r = await fetch(SIDECAR_BASE + "/v1/runtime/gateway", { method: "POST" });
            const data = await r.json();
            if (!r.ok)
                throw new Error(data.error);
            setGatewayReady(true);
            setNotice("");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
    }
    useEffect(() => {
        if (kind === "settings")
            void ensureGateway();
    }, [kind]);
    return <div className="project-shell library-workspace"><StudioSidebar />
  <main className="library-main"><header><h1>{kind === "presenters" ? uiText("主播库") : kind === "products" ? uiText("商品库") : kind === "showcase" ? uiText("制作示例") : uiText("设置")}</h1><p>{kind === "presenters" ? uiText("管理可复用人物、外观参考与配音偏好。") : kind === "products" ? uiText("管理商品原图、真实卖点和目标人群。") : kind === "showcase" ? uiText("选择一个示例，预览后创建自己的制作工程。") : uiText("配置模型连接与本机运行环境。")}</p></header>
   {kind === "showcase" ? <ExamplesWorkspace /> : kind === "products" ? <ProductsWorkspace /> : kind === "presenters" ? <><label>{uiText("人物库所属管线")}<select aria-label={uiText("人物库所属管线")} value={lane} onChange={e => navigateStudio("/presenters?lane=" + e.target.value)}><option value="commerce">{uiText("商品视频")}</option><option value="topic">{uiText("主题视频")}</option></select></label><PresenterPanel key={lane} lane={lane} value={presenter} change={setPresenter}/></> : <>
    <StudioSessionPanel/><PaidGenerationSettings/><div className="library-settings-grid"><MediaConnectionsEditor /><section className="fields"><h2>{uiText("脚本与文本模型")}</h2>{gatewayReady&&session.ready&&(!session.activationRequired||session.activation) ? <ModelSettings key={session.activation?.accountId??"local"} request={session.request} select={model => setNotice("已选择脚本模型：" + model)}/> : <><p>{notice || uiText("正在连接本机模型服务…")}</p><button onClick={ensureGateway}>{uiText("重新连接本机模型服务")}</button></>}</section></div><RuntimeSettingsEditor/><DataBackupPanel/><RuntimeStatus /><button onClick={()=>window.dispatchEvent(new Event("studio:open-setup"))}>{uiText("打开首次配置")}</button>
   </>}
   <output role="status">{uiText(notice)}</output>
  </main>
 </div>;
}
