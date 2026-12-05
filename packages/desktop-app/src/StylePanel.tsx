import { uiText } from "./ui-text";
import { VoicePreview } from "./VoicePreview";
import { useState } from "react";
import { SPEECH_VOICES, LOOKS, STYLE_RECIPES, StyleRecipeSchema, type RenderStyle, } from "@platform/contracts";
export function StylePanel({ style, change, }: {
    style: RenderStyle;
    change: (style: RenderStyle) => void;
}) {
    const [notice, setNotice] = useState("");
    async function importRecipe(file?: File) {
        if (!file)
            return;
        try {
            if (file.size > 65536)
                throw new Error("配方文件应小于 64 KB");
            const recipe = StyleRecipeSchema.parse(JSON.parse(await file.text()));
            change(recipe.style);
            setNotice("已应用 " + recipe.name);
        }
        catch {
            setNotice("配方无效，请选择由工作台导出的 JSON 配方");
        }
    }
    function download() {
        const recipe = StyleRecipeSchema.parse({
            version: 1,
            name: "我的配方",
            style,
        });
        const url = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2)], { type: "application/json" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "视频风格配方.json";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return (<section className="fields flush">
      <h2>{uiText("成片风格")}</h2>
      <label>{uiText("风格配方")}<select aria-label={uiText("风格配方")} value="" onChange={(event) => {
            const recipe = STYLE_RECIPES.find((item) => item.name === event.target.value);
            if (recipe) {
                change(recipe.style);
                setNotice("已应用 " + recipe.name);
            }
        }}>
          <option value="">{uiText("选择配方…")}</option>
          {STYLE_RECIPES.map((recipe) => (<option key={recipe.name} value={recipe.name}>{uiText(recipe.name)}</option>))}
        </select>
      </label>
      <label>{uiText("AI 画面光线")}<select aria-label={uiText("AI 画面光线")} value={style.look ?? ""} onChange={(event) => change({
            ...style,
            look: (event.target.value as RenderStyle["look"]) || undefined,
        })}>
          <option value="">{uiText("跟随提示词")}</option>
          {LOOKS.map((look) => (<option key={look.id} value={look.id}>
              {uiText(look.name)}
            </option>))}
        </select>
      </label>
      <label>{uiText("镜头转场")}<select aria-label={uiText("镜头转场")} value={style.transitionMode ?? "cut"} onChange={e => change({ ...style, transitionMode: e.target.value as RenderStyle["transitionMode"] })}>
        <option value="auto">{uiText("智能转场")}</option><option value="cut">{uiText("直接切换")}</option><option value="fade">{uiText("柔和叠化")}</option><option value="smoothleft">{uiText("平滑推移")}</option>
      </select></label>
      <label>{uiText("字幕样式")}<select aria-label={uiText("字幕样式")} value={style.captionPreset} onChange={(event) => change({
            ...style,
            captionPreset: event.target.value as RenderStyle["captionPreset"],
            captionMode: event.target.value === "karaoke_highlight"
                ? "karaoke"
                : style.captionMode,
        })}>
          <option value="promo_price_pop">{uiText("标准底板")}</option>
          <option value="bold_punchcard">{uiText("重击大字")}</option>
          <option value="clean_editorial">{uiText("极简")}</option>
          <option value="karaoke_highlight">{uiText("卡拉OK逐字")}</option>
        </select>
      </label>
      <label>{uiText("字幕呈现")}<select aria-label={uiText("字幕呈现")} value={style.captionMode} onChange={(event) => change({
            ...style,
            captionMode: event.target.value as RenderStyle["captionMode"],
        })}>
          <option value="sentence">{uiText("整句显示")}</option>
          <option value="rapid">{uiText("短句卡")}</option>
          <option value="karaoke">{uiText("逐字高亮")}</option>
        </select>
      </label>
      <label>{uiText("口播音色")}<select aria-label={uiText("口播音色")} value={style.voice} onChange={(event) => change({
            ...style,
            voice: event.target.value as RenderStyle["voice"],
        })}>
          {SPEECH_VOICES.map(voice => <option key={voice.id} value={voice.id}>{uiText(voice.label)} · {uiText(voice.name)}</option>)}
          {!SPEECH_VOICES.some(voice => voice.id === style.voice) && <option value={style.voice}>{style.voice}</option>}
        </select>
      </label>
      <label>{uiText("自定义音色 ID")}<input aria-label={uiText("自定义音色 ID")} value={style.voice} onChange={e => change({ ...style, voice: e.target.value })}/></label>
      <VoicePreview voice={style.voice}/>
      <label>{uiText("配乐情绪")}<select aria-label={uiText("配乐情绪")} value={style.bgmMood} onChange={(event) => change({
            ...style,
            bgmMood: event.target.value as RenderStyle["bgmMood"],
        })}>
          <option value="upbeat">{uiText("欢快")}</option>
          <option value="tech_pulse">{uiText("科技律动")}</option>
          <option value="warm_lifestyle">{uiText("温暖生活")}</option>
          <option value="cinematic_focus">{uiText("电影氛围")}</option>
          <option value="none">{uiText("关闭配乐")}</option>
        </select>
      </label>
      <label>{uiText("标题入场动效")}<input type="checkbox" checked={style.motionGraphics === true} onChange={(event) => change({ ...style, motionGraphics: event.target.checked })}/>
      </label>
      <label>{uiText("输出画质")}<select aria-label={uiText("输出画质")} value={style.quality} onChange={(event) => change({
            ...style,
            quality: event.target.value as RenderStyle["quality"],
        })}>
          <option value="fast">{uiText("快速预览")}</option>
          <option value="high">{uiText("高画质")}</option>
          <option value="standard">{uiText("标准画质")}</option>
        </select>
      </label>
      <label>{uiText("全片口播语速")}<input aria-label={uiText("全片口播语速")} type="number" min={.8} max={1.5} step={.05} value={style.voiceRate ?? 1} onChange={e => change({ ...style, voiceRate: Number(e.target.value) })}/></label>
      <label>{uiText("旁白时自动压低配乐")}<input type="checkbox" checked={style.ducking} onChange={(event) => change({ ...style, ducking: event.target.checked })}/>
      </label>
      <label>{uiText("素材原声音量")} · {Math.round((style.sourceAudioVolume ?? 0)*100)}%<input aria-label={uiText("素材原声音量")} type="range" min={0} max={1} step={.01} value={style.sourceAudioVolume ?? 0} onChange={event=>change({...style,sourceAudioVolume:Number(event.target.value)})}/></label>
      <small>{uiText("用于保留素材的环境音和音效，口播仍由TTS配音。")}</small>
      <label>{uiText("显示商品卡")}<input aria-label={uiText("显示商品卡")} type="checkbox" checked={style.showProductCard===true} onChange={event=>change({...style,showProductCard:event.target.checked})}/></label>
      <small>{uiText("商品卡使用当前项目已填写的商品名称、价格和原图。")}</small>
      <div className="pair">
        <label className="filepick">{uiText("导入 JSON 配方")}<input type="file" accept=".json,application/json" onChange={(event) => {
            void importRecipe(event.target.files?.[0]);
            event.target.value = "";
        }}/>
        </label>
        <button onClick={download}>{uiText("导出配方")}</button>
      </div>
      {notice && <small role="status">{uiText(notice)}</small>}
    </section>);
}
