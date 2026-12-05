import { uiText } from "./ui-text";
import { useState } from "react";
import { importScript } from "../../agent-interface/src/script-import";
import { saveLibraryRecord, type Lane, type SavedProject } from "./workspace";
export function ScriptImportPanel({ lane, title, snapshot, apply, }: {
    lane: Lane;
    title: string;
    snapshot: () => SavedProject;
    apply: (project: SavedProject) => void;
}) {
    const [text, setText] = useState("");
    const [name, setName] = useState(title);
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState(false);
    async function importCopy() {
        setBusy(true);
        try {
            const current = snapshot();
            const next = importScript(current, lane, text, name.trim() || title);
            if (!window.confirm(uiText("采用导入脚本会替换当前剪辑内容，继续吗？")))
                return;
            const identity = current.sku?.skuId ?? current.topic?.projectId;
            await saveLibraryRecord(lane, "script-versions-" + identity, {
                id: crypto.randomUUID(),
                name: "导入脚本前版本",
                value: current,
            });
            apply(next);
            setNotice("已导入用户脚本");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields">
      <h2>{uiText("导入用户脚本")}</h2>
      <label>{uiText("脚本标题")}<input value={name} onChange={(event) => setName(event.target.value)}/>
      </label>
      <label>{uiText("完整口播或时间轴 JSON")}<textarea aria-label={uiText("完整口播或时间轴 JSON")} rows={8} value={text} onChange={(event) => setText(event.target.value)}/>
      </label>
      <label className="filepick">{uiText("读取 TXT / JSON 文件")}<input type="file" accept=".txt,.json" onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file)
                return;
            if (file.size > 24 * 1024 * 1024) {
                setNotice("脚本文件超过本机请求大小限制");
                return;
            }
            try {
                setText(await file.text());
                setNotice("");
            }
            catch {
                setNotice("脚本文件读取失败");
            }
        }}/>
      </label>
      <button disabled={busy || !text.trim()} onClick={importCopy}>
        {busy ? uiText("正在导入…") : uiText("采用导入脚本")}
      </button>
      <small role="status">{uiText(notice)}</small>
    </section>);
}
