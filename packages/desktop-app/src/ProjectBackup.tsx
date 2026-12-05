import { uiText } from "./ui-text";
import { useState } from "react";
import { z } from "zod";
import { ProjectSnapshotSchema } from "@platform/contracts";
import { exportPicture, type Lane, type SavedProject } from "./workspace";
import {SIDECAR_BASE,studioFetch as fetch} from './runtime-endpoints';
import {DownloadLink} from './DownloadLink';
const backupSchema = z
    .object({
    version: z.literal(1),
    lane: z.enum(["commerce", "topic"]),
    project: ProjectSnapshotSchema,
})
    .strict();
export function ProjectBackup({ lane, snapshot, restore, }: {
    lane: Lane;
    snapshot: () => SavedProject;
    restore: (project: SavedProject) => void;
}) {
    const [notice, setNotice] = useState("");
    const [busy,setBusy]=useState(false);
    const [archive,setArchive]=useState<{url:string;assetCount:number;bytes:number}>();
    async function portableBackup(){
        setBusy(true);setArchive(undefined);
        try{
            const project=snapshot(),foreground=await exportPicture(project.foreground),background=await exportPicture(project.background);
            const response=await fetch(SIDECAR_BASE+'/v1/project-backup/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lane,project:{...project,foreground:foreground?{name:project.foreground!.name,url:foreground}:undefined,background:background?{name:project.background!.name,url:background}:undefined}})});
            const result=await response.json();if(!response.ok)throw new Error(result.error??'工程备份失败');setArchive(result);setNotice('完整备份已就绪，包含 {0} 个素材'.replace('{0}',String(result.assetCount)));
        }catch(error){setNotice((error as Error).message);}finally{setBusy(false);}
    }
    async function download() {
        try {
            const project = snapshot();
            const foreground = await exportPicture(project.foreground);
            const background = await exportPicture(project.background);
            const backup = backupSchema.parse({
                version: 1,
                lane,
                project: {
                    ...project,
                    foreground: foreground
                        ? { name: project.foreground!.name, url: foreground }
                        : undefined,
                    background: background
                        ? { name: project.background!.name, url: background }
                        : undefined,
                },
            });
            const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {
                type: "application/json",
            }));
            const link = document.createElement("a");
            link.href = url;
            link.download =
                (project.sku?.productName ??
                    project.topic?.topicTitle ??
                    "视频项目").replace(/[<>:"/\\|?*]/g, "_") + ".studio.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setNotice("已导出工程备份，音视频文件请随原路径保管");
        }
        catch {
            setNotice("备份失败，请检查项目资料与素材");
        }
    }
    async function importFile(file?: File) {
        if (!file)
            return;
        try {
            if(file.name.toLowerCase().endsWith('.zip')){
                if(file.size>2*1024**3)throw new Error('工程备份超过2GB');
                if(!window.confirm(uiText('恢复备份会替换当前未保存的内容，继续吗？')))return;
                setBusy(true);
                const response=await fetch(SIDECAR_BASE+'/v1/project-backup/import?lane='+lane,{method:'POST',headers:{'Content-Type':'application/zip'},body:file});
                const result=await response.json();if(!response.ok)throw new Error(result.error??'工程恢复失败');
                restore(backupSchema.parse({version:1,lane:result.lane,project:result.project}).project);
                setNotice('已恢复工程与素材，点击保存项目即可保存在本机');return;
            }
            if (file.size > 24 * 1024 * 1024)
                throw new Error("工程备份超过 24 MB");
            const backup = backupSchema.parse(JSON.parse(await file.text()));
            if (backup.lane !== lane)
                throw new Error("请切换到备份对应的商品或主题工作台");
            if (lane === "commerce"
                ? !backup.project.sku || !!backup.project.topic
                : !backup.project.topic || !!backup.project.sku) {
                throw new Error("备份的制作资料与工作台类型不匹配");
            }
            const identity = backup.project.sku?.skuId ?? backup.project.topic?.projectId;
            if (backup.project.timelineOverride &&
                (backup.project.timelineOverride.scenario !== lane ||
                    backup.project.timelineOverride.projectId !== identity)) {
                throw new Error("备份中的时间轴标识与工作台类型不匹配");
            }
            if (!window.confirm(uiText("恢复备份会替换当前未保存的内容，继续吗？")))
                return;
            restore(backup.project);
            setNotice("已恢复备份，点击保存项目即可保存在本机");
        }
        catch (error) {
            setNotice(error instanceof z.ZodError ? "备份格式无效" : (error as Error).message);
        }
        finally{setBusy(false);}
    }
    return (<section className="fields">
      <h2>{uiText("工程备份")}</h2>
      <button disabled={busy} onClick={()=>void portableBackup()}>{uiText(busy?'正在处理工程备份…':'备份工程与全部素材')}</button>
      <small>{uiText('ZIP 包含分镜图片、视频、独立音轨与交付文件；单个文件不超过1GB，完整工程不超过2GB。')}</small>
      {archive&&<DownloadLink href={SIDECAR_BASE+archive.url} download="project.studio.zip">{uiText('下载完整工程备份')} · {(archive.bytes/1024**2).toFixed(1)} MB</DownloadLink>}
      <button disabled={busy} onClick={download}>{uiText("导出工程备份")}{uiText('（仅 JSON）')}</button>
      <label className="filepick">{uiText("导入工程备份")}<input disabled={busy} type="file" accept=".json,.zip" onChange={(event) => {
            void importFile(event.target.files?.[0]);
            event.target.value = "";
        }}/>
      </label>
      {notice && <small role="status">{uiText(notice)}</small>}
    </section>);
}
