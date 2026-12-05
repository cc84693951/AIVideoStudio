import { uiText } from "./ui-text";
import { invoke } from "@tauri-apps/api/core";
import type { BrandSettings } from "@platform/contracts";
export function BrandPanel({ value, change, }: {
    value: BrandSettings;
    change: (brand: BrandSettings) => void;
}) {
    return (<section className="fields">
      <h2>{uiText("品牌设置")}</h2>
      <label>{uiText("品牌角标")}<input maxLength={80} value={value.name} onChange={(event) => change({ ...value, name: event.target.value })}/>
      </label>
      <label>{uiText("品牌色")}<input type="color" value={value.color} onChange={(event) => change({ ...value, color: event.target.value })}/>
      </label>
      <label>{uiText("Logo 文件")}<span className="path-control">
          <input value={value.logoPath ?? ""} onChange={(event) => change({
            ...value,
            logoPath: event.target.value.trim() || undefined,
        })}/>
          <button onClick={async () => {
            try {
                const file = await invoke<string>("pick_local_media", {
                    kind: "image",
                });
                if (file)
                    change({ ...value, logoPath: file });
            }
            catch {
                /* Browser preview supports path entry. */
            }
        }}>{uiText("浏览")}</button>
        </span>
      </label>
      <label>{uiText("统一片尾文案")}<textarea aria-label={uiText("统一片尾文案")} rows={2} maxLength={160} value={value.outroText} onChange={(event) => change({ ...value, outroText: event.target.value })}/>
      </label>
    </section>);
}
