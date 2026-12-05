import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { libraryRecords, saveLibraryRecord, type Lane, type SavedProject, } from "./workspace";
export function ScriptVersions({ lane, projectId, snapshot, restore, }: {
    lane: Lane;
    projectId: string;
    snapshot: () => SavedProject;
    restore: (project: SavedProject) => void;
}) {
    const [items, setItems] = useState<{
        id: string;
        name: string;
        value: SavedProject;
    }[]>([]);
    const [notice, setNotice] = useState("");
    const kind = "script-versions-" + projectId;
    async function reload() {
        setItems(await libraryRecords<SavedProject>(lane, kind));
    }
    useEffect(() => {
        void reload().catch(() => setNotice("版本读取失败"));
    }, [lane, projectId]);
    return (<section className="fields">
      <h2>{uiText("脚本版本")}</h2>
      <button onClick={async () => {
            try {
                const name = new Date().toLocaleString("zh-CN", {
                    timeZone: "America/Los_Angeles",
                });
                await saveLibraryRecord(lane, kind, {
                    id: crypto.randomUUID(),
                    name,
                    value: snapshot(),
                });
                await reload();
                setNotice("已保存脚本版本");
            }
            catch {
                setNotice("版本保存失败，请检查本机存储空间");
            }
        }}>{uiText("保存当前版本")}</button>
      {items.map((item) => (<div key={item.id} className="delivery">
          <b>{item.name}</b>
          <button onClick={() => {
                if (window.confirm(uiText("恢复这个版本会替换当前未保存的修改，继续吗？")))
                    restore(item.value);
            }}>{uiText("恢复版本")}</button>
          <button onClick={async () => {
                if (!window.confirm(uiText("删除这个保存版本，继续吗？")))
                    return;
                try {
                    await saveLibraryRecord(lane, kind, item, true);
                    await reload();
                }
                catch {
                    setNotice("删除失败");
                }
            }}>{uiText("删除版本")}</button>
        </div>))}
      {notice && <small role="status">{uiText(notice)}</small>}
    </section>);
}
