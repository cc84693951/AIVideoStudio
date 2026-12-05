import { uiText } from "./ui-text";
import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
export function RevealFileButton({ file }: {
    file: string;
}) {
    const [notice, setNotice] = useState("");
    async function open() {
        try {
            if (isTauri()) {
                await invoke("reveal_local_file", { file });
                setNotice("");
            }
            else {
                await navigator.clipboard.writeText(file);
                setNotice("已复制文件路径");
            }
        }
        catch {
            setNotice("文件位置打开失败，请复制路径后在资源管理器打开");
        }
    }
    return (<div className="fields flush">
      <button onClick={open}>
        {isTauri() ? uiText("打开文件位置") : uiText("复制文件路径")}
      </button>
      {notice && <small role="status">{uiText(notice)}</small>}
    </div>);
}
