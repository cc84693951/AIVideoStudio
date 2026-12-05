import { uiText } from "./ui-text";
import { useState } from "react";
import { CAMERA_PRESETS, CameraSettingsSchema, type CameraSettings, } from "@platform/contracts";
export function CameraPanel({ value, change, }: {
    value?: CameraSettings;
    change: (camera: CameraSettings | undefined) => void;
}) {
    const [notice, setNotice] = useState("");
    function apply(presets: CameraSettings["presets"]) {
        const parsed = CameraSettingsSchema.safeParse({
            presets,
            strength: value?.strength ?? "light",
        });
        if (!parsed.success) {
            setNotice(parsed.error.issues[0].message);
            return;
        }
        setNotice("");
        change(parsed.data);
    }
    return (<section className="fields flush">
      <h3>{uiText("AI 视频运镜")}</h3>
      <label>{uiText("主运镜")}<select aria-label={uiText("主运镜")} value={value?.presets[0] ?? ""} onChange={(event) => {
            if (!event.target.value) {
                change(undefined);
                return;
            }
            apply([event.target.value as CameraSettings["presets"][number]]);
        }}>
          <option value="">{uiText("由提示词决定")}</option>
          {CAMERA_PRESETS.map((preset) => (<option key={preset.id} value={preset.id}>
              {uiText(preset.name)}
            </option>))}
        </select>
      </label>
      {value && (<>
          <label>{uiText("叠加运镜")}<select aria-label={uiText("叠加运镜")} value={value.presets[1] ?? ""} onChange={(event) => apply(event.target.value
                ? [
                    value.presets[0],
                    event.target.value as CameraSettings["presets"][number],
                ]
                : [value.presets[0]])}>
              <option value="">{uiText("单一运镜")}</option>
              {CAMERA_PRESETS.map((preset) => (<option key={preset.id} value={preset.id}>
                  {uiText(preset.name)}
                </option>))}
            </select>
          </label>
          <label>{uiText("运镜强度")}<select aria-label={uiText("运镜强度")} value={value.strength} onChange={(event) => change({
                ...value,
                strength: event.target.value as CameraSettings["strength"],
            })}>
              <option value="light">{uiText("轻")}</option>
              <option value="medium">{uiText("中")}</option>
              <option value="strong">{uiText("强")}</option>
            </select>
          </label>
        </>)}
      {notice && <small role="status">{uiText(notice)}</small>}
    </section>);
}
