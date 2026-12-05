# ClipForge 0.11.2 功能对照

基准为本机部署版本。每项须在自有桌面端验证输入、操作与结果后记录证据。


### 一、AI 带货脚本生成

- [ ] 5 大品类深度模板
- [ ] 10 种脚本风格（四大形态）
- [ ] 内置素人主播 + 真实人脸约束
- [ ] 黄金 3 秒策略库
- [ ] 平台 SEO 优化
- [ ] 精准用户定位

### 二、AI 素材生成（多模型聚合）

- [ ] 图生视频是质量主路
- [ ] 自动「图生视频」把每个分镜转成真动态镜头
- [ ] 运镜提示词引擎
- [ ] 链式首尾帧
- [ ] 运镜强度三档
- [ ] 逐镜重跑动态
- [ ] 命名运镜预设库
- [ ] Mix 双预设叠加
- [ ] 画面风格 Look 面板
- [ ] 提示词工程包
- [ ] 付费安全与防呆
- [ ] 提交成功即落库任务 ID
- [ ] 绝不自动重试
- [ ] 自动校验并映射到真 i2v 模型
- [ ] 按各模型协议自动适配合法值
- [ ] [Atlas Cloud](https://www.atlascloud.ai?ref=JPM683)
- [ ] GPT Image 2
- [ ] Seedance 2.5
- [ ] MiniMax H3
- [ ] fal.ai
- [ ] GPT Image 2
- [ ] Replicate
- [ ] 火山引擎（方舟 Ark）
- [ ] 阿里百炼
- [ ] 硅基流动
- [ ] OpenAI
- [ ] gpt-image-2
- [ ] LLM（脚本生成）
- [ ] OpenRouter
- [ ] Ollama 本地
- [ ] Pollinations
- [ ] Ollama 本地

### 三、多源免费素材引擎 🆕（不止 AI 生成）

- [ ] Openverse
- [ ] 零配置即用
- [ ] Wikimedia Commons
- [ ] 视频
- [ ] 唯一免 Key 的视频源
- [ ] Pixabay
- [ ] Pexels
- [ ] Coverr
- [ ] Jamendo
- [ ] 已强制过滤为可商用纯 CC-BY
- [ ] Freesound
- [ ] 本地素材
- [ ] 优先用你自己的
- [ ] 免 Key 实拍视频 B-roll
- [ ] 无需任何 Key
- [ ] 免费背景音乐
- [ ] 永远有素材兜底
- [ ] 按分镜自动配素材
- [ ] 「自动配画面（免费素材）」
- [ ] 未配生图模型
- [ ] 商品原图分镜自动跳过
- [ ] 素材连贯性（同源优先）
- [ ] 同一作者/同一来源

### 三-补、一句话主题成片 🆕（无需商品，零门槛闭环）


### 四、4 种视频模式

- [ ] 产品特写
- [ ] 图文混剪
- [ ] 场景演示
- [ ] 真人出镜

### 五、视频合成引擎

- [ ] FFmpeg 专业管线
- [ ] 中文字幕烧录
- [ ] ① rapid 短句卡逐段闪现
- [ ] 按标点断成自然短语卡
- [ ] ② 卡拉OK逐字高亮
- [ ] 字幕样式预设
- [ ] 标准底板
- [ ] 重击大字
- [ ] 极简
- [ ] 卡拉OK逐字
- [ ] 风格配方包
- [ ] 导入/导出 JSON 配方文件
- [ ] 纯声明式数据
- [ ] 智能转场
- [ ] Ken Burns 运动
- [ ] 配音双通道
- [ ] 免费 Edge keyless TTS
- [ ] 配音永不被拦腰剪断
- [ ] 混源素材归一
- [ ] 无 shell 执行
- [ ] 音频智能处理
- [ ] 可选动效元素

### 六、电商效率工具

- [ ] 商品库
- [ ] 批量出片
- [ ] 一键批量全成片
- [ ] 爆款模板
- [ ] 爆款复刻
- [ ] 品牌设置
- [ ] 人物管理
- [ ] 多平台导出
- [ ] A/B 多版本
- [ ] 重渲成不同字幕风格 + 配乐的变体

### 七、平台 SEO 优化

- [ ] 抖音
- [ ] 快手
- [ ] 小红书

## 用户操作入口

- [ ] batch
- [ ] examples/showcase
- [ ] media-lab
- [ ] neowow
- [ ] .
- [ ] presenters
- [ ] products
- [ ] project/[id]/assets
- [ ] project/[id]/export
- [ ] project/[id]/production
- [ ] project/[id]/script
- [ ] project/[id]/transcript
- [ ] project/[id]/video
- [ ] project/clone
- [ ] project/new
- [ ] project/topic
- [ ] projects
- [ ] settings
- [ ] start

## 服务与自动化接口

- [ ] /api/ad-template/generate POST
- [ ] /api/ad-template/mine GET, POST, PUT, DELETE
- [ ] /api/ai/image POST
- [ ] /api/ai/models POST
- [ ] /api/ai/status POST
- [ ] /api/ai/tasks GET, POST
- [ ] /api/ai/test-provider POST
- [ ] /api/ai/video POST
- [ ] /api/ai/video/task POST
- [ ] /api/batch POST, PATCH, GET
- [ ] /api/characters/sheet POST
- [ ] /api/files/[...path] GET
- [ ] /api/health GET
- [ ] /api/ingest/product POST
- [ ] /api/insights/homogeneity GET
- [ ] /api/insights/styles GET
- [ ] /api/llm/models POST
- [ ] /api/llm/publish POST
- [ ] /api/llm/script POST
- [ ] /api/llm/test POST
- [ ] /api/media/analyze POST
- [ ] /api/neowow GET, POST
- [ ] /api/output/[...path] GET
- [ ] /api/products/upload POST
- [ ] /api/project/[id]/assets GET, POST, PATCH
- [ ] /api/project/[id]/bgm POST
- [ ] /api/project/[id]/carousel POST
- [ ] /api/project/[id]/compose GET, POST
- [ ] /api/project/[id]/compositions GET
- [ ] /api/project/[id]/contact-sheet POST
- [ ] /api/project/[id]/cover POST
- [ ] /api/project/[id]/credits GET
- [ ] /api/project/[id]/dub POST
- [ ] /api/project/[id]/end-card POST
- [ ] /api/project/[id]/export-platform POST
- [ ] /api/project/[id]/gate POST
- [ ] /api/project/[id]/import-script POST
- [ ] /api/project/[id]/mastering POST
- [ ] /api/project/[id]/materials GET, POST, PATCH
- [ ] /api/project/[id]/media/[mediaId]/audio GET
- [ ] /api/project/[id]/media/[mediaId]/batch POST
- [ ] /api/project/[id]/media/[mediaId]/clips GET
- [ ] /api/project/[id]/media/[mediaId]/edit GET, POST
- [ ] /api/project/[id]/media/[mediaId]/timeline POST
- [ ] /api/project/[id]/media/[mediaId]/transcript POST
- [ ] /api/project/[id]/media GET, POST
- [ ] /api/project/[id]/metrics GET, POST
- [ ] /api/project/[id]/native-feel POST
- [ ] /api/project/[id]/pipeline POST, GET
- [ ] /api/project/[id]/preview-gif POST
- [ ] /api/project/[id]/production GET, PATCH
- [ ] /api/project/[id]/qc POST
- [ ] /api/project/[id]/quality GET, POST, PATCH
- [ ] /api/project/[id]/reference-cuts POST, PATCH
- [ ] /api/project/[id]/repair POST
- [ ] /api/project/[id]/replicate/save POST
- [ ] /api/project/[id] GET, PATCH, DELETE
- [ ] /api/project/[id]/script-judge POST
- [ ] /api/project/[id]/scripts GET, PATCH
- [ ] /api/project/[id]/shop-qr POST
- [ ] /api/project/[id]/stock-fill POST
- [ ] /api/project/[id]/storyboard-film POST
- [ ] /api/project/[id]/storyboard-grid POST
- [ ] /api/project/[id]/subtitle GET
- [ ] /api/project GET, POST
- [ ] /api/replicate/analyze POST
- [ ] /api/stock/search GET, POST
- [ ] /api/tasks GET
- [ ] /api/topic/script POST
- [ ] /api/trends GET
- [ ] /api/tts/free GET, POST
- [ ] /api/tts POST
- [ ] /api/upload POST
- [ ] /api/works GET

## 交叉入口验收

- [ ] CLI 命令与参数
- [ ] MCP 工具与参数
- [ ] 定时日更与失败恢复
- [ ] 配置、备份和恢复
- [ ] 安装及首次配置

### 平台副本导出验收

已接入交付页和本机渲染服务。现有竖屏成片已实际导出为居中裁切的方形副本，实测总码率 561870 bit/s。证据位于 实片验收/桌面工作台_0.2.0/界面导出/commerce-BAc62H/platform-PrhhP7/report.json。裁切预览、其余构图组合和新版安装包验收仍待完成。
