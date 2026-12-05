import { uiText } from "./ui-text";
import { AdRecipeLibrary } from "./AdRecipeLibrary";
import { useEffect, useState } from "react";
import { z } from "zod";
import { RenderStyleSchema, ScriptDirectionSchema, ShotSpecSchema, type RenderStyle, type ScriptDirection, type TimelineSpec, } from "@platform/contracts";
import { libraryRecords, saveLibraryRecord, type Lane } from "./workspace";
const templateSchema = z
    .object({
    version: z.literal(1),
    name: z.string().trim().min(1).max(100),
    direction: ScriptDirectionSchema,
    style: RenderStyleSchema,
    shots: z
        .array(ShotSpecSchema.pick({
        role: true,
        durationSec: true,
        motionPreset: true,
        camera: true,
        voice: true,
        speaker: true,
    }))
        .min(1)
        .max(100),
})
    .strict();
export type EditingTemplate = z.infer<typeof templateSchema>;
export function TemplateLibrary({ lane, title, productName, timeline, style, direction, apply, }: {
    lane: Lane;
    title: string;
    productName?: string;
    timeline: TimelineSpec;
    style: RenderStyle;
    direction: ScriptDirection;
    apply: (template: EditingTemplate) => void;
}) {
    const [items, setItems] = useState<{
        id: string;
        name: string;
        value: EditingTemplate;
    }[]>([]);
    const [name, setName] = useState(title + " 剪辑模板");
    const [notice, setNotice] = useState("");
    async function reload() {
        setItems(await libraryRecords<EditingTemplate>(lane, "templates"));
    }
    useEffect(() => {
        void reload().catch(() => setNotice("模板读取失败"));
    }, [lane]);
    async function save(template: EditingTemplate) {
        await saveLibraryRecord(lane, "templates", {
            id: crypto.randomUUID(),
            name: template.name,
            value: template,
        });
        await reload();
    }
    async function saveCurrent() {
        try {
            await save(templateSchema.parse({
                version: 1,
                name,
                direction,
                style,
                shots: timeline.shots.map((shot) => ({
                    role: shot.role,
                    durationSec: shot.durationSec,
                    motionPreset: shot.motionPreset,
                    camera: shot.camera,
                    voice: shot.voice,
                    speaker: shot.speaker,
                })),
            }));
            setNotice("已保存模板");
        }
        catch {
            setNotice("保存失败，请检查模板名称");
        }
    }
    async function importFile(file?: File) {
        if (!file)
            return;
        try {
            if (file.size > 65536)
                throw new Error("模板文件过大");
            await save(templateSchema.parse(JSON.parse(await file.text())));
            setNotice("已导入模板");
        }
        catch {
            setNotice("模板格式无效");
        }
    }
    function download(item: EditingTemplate) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(item, null, 2)], { type: "application/json" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "剪辑模板.json";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return (<section className="fields">
      <AdRecipeLibrary lane={lane} title={title} productName={productName} category={direction.category} timeline={timeline} apply={apply}/>
      <h2>{uiText("剪辑模板")}</h2>
      <label>{uiText("模板名称")}<input value={name} maxLength={100} onChange={(event) => setName(event.target.value)}/>
      </label>
      <button onClick={saveCurrent}>{uiText("保存当前剪辑为模板")}</button>
      <label className="filepick">{uiText("导入模板 JSON")}<input type="file" accept=".json" onChange={(event) => {
            void importFile(event.target.files?.[0]);
            event.target.value = "";
        }}/>
      </label>
      <small>{uiText("模板复用脚本方向、镜头时长、运镜与成片风格，文案采用当前项目内容。")}</small>
      {items.map((item) => (<div className="delivery" key={item.id}>
          <b>{item.name}</b>
          <div className="pair">
            <button onClick={() => {
                apply(templateSchema.parse(item.value));
                setNotice("已套用模板");
            }}>{uiText("套用模板")}</button>
            <button onClick={() => download(item.value)}>{uiText("导出模板")}</button>
          </div>
          <button onClick={async () => {
                if (!window.confirm(uiText("删除这个模板，继续吗？")))
                    return;
                try {
                    await saveLibraryRecord(lane, "templates", item, true);
                    await reload();
                }
                catch {
                    setNotice("删除失败");
                }
            }}>{uiText("删除模板")}</button>
        </div>))}
      {notice && <small role="status">{uiText(notice)}</small>}
    </section>);
}
