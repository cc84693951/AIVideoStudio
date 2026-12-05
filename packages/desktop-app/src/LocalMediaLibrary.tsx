import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
type Kind = "image" | "video" | "audio";
type FileItem = {
    id: string;
    name: string;
    file: string;
    type: Kind;
};
type Root = {
    id: string;
    name: string;
    value: {
        directory: string;
    };
};
export function LocalMediaLibrary({ lane, select, }: {
    lane: "commerce" | "topic";
    select: (file: string, type: Kind) => void;
}) {
    const [directory, setDirectory] = useState(""), [query, setQuery] = useState(""), [type, setType] = useState("all");
    const [roots, setRoots] = useState<Root[]>([]), [files, setFiles] = useState<FileItem[]>([]), [page, setPage] = useState(0), [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [preview, setPreview] = useState("");
    async function request(body?: unknown, method = "POST") {
        const response = await fetch(SIDECAR_BASE + "/v1/media/library?lane=" + lane, {
            method,
            headers: { "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error);
        return result;
    }
    useEffect(() => {
        request(undefined, "GET")
            .then((r) => setRoots(r.roots))
            .catch((e) => setNotice(e.message));
    }, [lane]);
    async function scan() {
        setBusy(true);
        try {
            const result = await request({
                lane,
                directory: directory.trim() || undefined,
                query,
                type,
            });
            setRoots(result.roots);
            setFiles(result.files);
            setPage(0);
            setNotice("找到 " +
                result.files.length +
                " 个本地素材" +
                (result.truncated ? "，扫描已达上限，请缩小文件夹范围" : "") +
                (result.notes.length ? "；" + result.notes.join("；") : ""));
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush">
      <h2>{uiText("本地素材库")}</h2>
      <label>{uiText("素材文件夹")}<input aria-label={uiText("素材文件夹")} value={directory} placeholder={uiText("完整文件夹路径，首次添加后保存在本工作台")} onChange={(e) => setDirectory(e.target.value)}/>
      </label>
      {roots.length > 0 && (<label>{uiText("已登记文件夹")}<select aria-label={uiText("已登记文件夹")} value={directory} onChange={(e) => setDirectory(e.target.value)}>
            <option value="">{uiText("搜索全部本地文件夹")}</option>
            {roots.map((root) => (<option key={root.id} value={root.value.directory}>
                {root.name} · {root.value.directory}
              </option>))}
          </select>
        </label>)}
      <div className="pair">
        <label>{uiText("文件名关键词")}<input value={query} onChange={(e) => setQuery(e.target.value)}/>
        </label>
        <label>{uiText("本地类型")}<select aria-label={uiText("本地类型")} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">{uiText("全部")}</option>
            <option value="image">{uiText("图片")}</option>
            <option value="video">{uiText("视频")}</option>
            <option value="audio">{uiText("音频")}</option>
          </select>
        </label>
      </div>
      <button disabled={busy || (!directory.trim() && !roots.length)} onClick={scan}>{uiText("检索本地素材")}</button>
      {directory &&
            roots.some((root) => root.value.directory === directory) && (<button disabled={busy} onClick={async () => {
                try {
                    await request({
                        lane,
                        id: roots.find((root) => root.value.directory === directory)!.id,
                    }, "DELETE");
                    setRoots((await request(undefined, "GET")).roots);
                    setDirectory("");
                    setFiles([]);
                }
                catch (e) {
                    setNotice((e as Error).message);
                }
            }}>{uiText("移除文件夹登记")}</button>)}
      <small role="status">{uiText(notice)}</small>
      {preview && (<img src={preview} alt={uiText("本地素材预览")} style={{ maxWidth: "100%", maxHeight: 220 }}/>)}
      {files.slice(page * 20, page * 20 + 20).map((item) => (<div className="delivery" key={item.id}>
          <b>{item.name}</b>
          <small>{item.file}</small>
          <div className="pair">
            {item.type !== "audio" && (<button disabled={busy} onClick={async () => {
                    try {
                        const response = await fetch(SIDECAR_BASE + "/v1/media/preview", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ file: item.file }),
                        });
                        const data = await response.json();
                        if (!response.ok)
                            throw new Error(data.error);
                        setPreview(data.image);
                    }
                    catch (e) {
                        setNotice((e as Error).message);
                    }
                }}>{uiText("预览")}</button>)}
            <button onClick={() => select(item.file, item.type)}>
              {item.type === "audio" ? uiText("用作背景音乐") : uiText("用于当前镜头")}
            </button>
          </div>
        </div>))}
      {files.length > 20 && (<div className="pair">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>{uiText("上一页")}</button>
          <button disabled={(page + 1) * 20 >= files.length} onClick={() => setPage(page + 1)}>{uiText("下一页")}</button>
        </div>)}
    </section>);
}
