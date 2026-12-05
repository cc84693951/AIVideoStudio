import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
export function MediaEditor({ apply }: {
    apply: (file: string) => void;
}) {
    const [file, setFile] = useState("");
    const [duration, setDuration] = useState(0);
    const [clips, setClips] = useState([{ start: 0, end: 1 }]);
    const [speed, setSpeed] = useState(1);
    const [volume, setVolume] = useState(1);
    const [muted, setMuted] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [result, setResult] = useState("");
    const [image, setImage] = useState("");
    async function request(route: string, body: unknown) {
        const response = await fetch(SIDECAR_BASE + "/v1/media/" + route, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error);
        return data;
    }
    async function load() {
        setBusy(true);
        try {
            const metadata = await request("analyze", { file });
            setDuration(metadata.duration);
            setClips([{ start: 0, end: metadata.duration }]);
            const preview = await request("preview", { file });
            setImage(preview.image);
            setNotice("已读取素材");
            setResult("");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function render() {
        setBusy(true);
        try {
            const data = await request("edit", { file, clips, speed, volume, muted });
            setResult(data.file);
            setNotice("剪辑完成，时长 " + data.duration.toFixed(2) + " 秒");
            const preview = await request("preview", { file: data.file });
            setImage(preview.image);
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields">
      <h2>{uiText("本机素材剪辑")}</h2>
      <label>{uiText("视频文件")}<span className="path-control">
          <input value={file} onChange={(event) => {
            setFile(event.target.value);
            setDuration(0);
            setResult("");
        }}/>
          <button onClick={async () => {
            try {
                const selected = await invoke<string>("pick_local_media", {
                    kind: "video",
                });
                if (selected) {
                    setFile(selected);
                    setDuration(0);
                    setResult("");
                }
            }
            catch {
                setNotice("请粘贴视频完整路径");
            }
        }}>{uiText("浏览")}</button>
        </span>
      </label>
      <button disabled={busy || !file.trim()} onClick={load}>{uiText("读取素材")}</button>
      {image && (<img src={image} alt={uiText("素材帧预览")} style={{ maxWidth: "100%" }}/>)}
      {duration > 0 && (<>
          <small>{uiText("原片 ")}{duration.toFixed(2)}{uiText(" 秒")}</small>
          {clips.map((clip, index) => (<div className="delivery" key={index}>
              <div className="pair">
                <label>{uiText("起始秒")}<input type="number" min={0} max={duration} step={0.1} value={clip.start} onChange={(event) => setClips(clips.map((item, i) => i === index
                    ? {
                        ...item,
                        start: event.target.valueAsNumber || 0,
                    }
                    : item))}/>
                </label>
                <label>{uiText("结束秒")}<input type="number" min={0} max={duration} step={0.1} value={clip.end} onChange={(event) => setClips(clips.map((item, i) => i === index
                    ? { ...item, end: event.target.valueAsNumber || 0 }
                    : item))}/>
                </label>
              </div>
              {clips.length > 1 && (<button onClick={() => setClips(clips.filter((_, i) => i !== index))}>{uiText("删除片段")}</button>)}
            </div>))}
          <button disabled={clips.length >= 30} onClick={() => setClips([...clips, { start: 0, end: duration }])}>{uiText("追加片段")}</button>
          <label>{uiText("播放速度")}<select aria-label={uiText("播放速度")} value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => (<option key={value} value={value}>
                  {value}{uiText(" 倍")}</option>))}
            </select>
          </label>
          <label>{uiText("音量 ")}{Math.round(volume * 100)}%
            <input type="range" min={0} max={2} step={0.05} value={volume} onChange={(event) => setVolume(Number(event.target.value))}/>
          </label>
          <label>{uiText("移除原声")}<input type="checkbox" checked={muted} onChange={(event) => setMuted(event.target.checked)}/>
          </label>
          <button disabled={busy} onClick={render}>{uiText("导出剪辑副本")}</button>
        </>)}
      <small role="status">{busy ? uiText("正在处理…") : notice}</small>
      {result && (<>
          <input readOnly aria-label={uiText("剪辑副本路径")} value={result}/>
          <button onClick={() => apply(result)}>{uiText("用于当前镜头")}</button>
        </>)}
    </section>);
}
