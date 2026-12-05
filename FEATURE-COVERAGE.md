# 198 项功能对照验收

基准为原始 ClipForge 0.11.2 功能清单。原始编号、要求和清单文件保持不变，198 项已有实现及对应验证记录。

验证范围：本机媒体处理、保存恢复、桌面安装与运行走实际执行；第三方模型接口兼容使用受控协议夹具。本轮发行构建未提交新的付费 AI 任务。模板配方由本工程独立编写。

Windows x64、macOS 15+ Apple Silicon 与 Intel 的安装后启动、运行组件、原生连接、CLI/MCP、实际渲染及退出清理均已验证。发行附件提供 SHA256 和验证报告。Mac 为 ad-hoc 签名，尚无 Apple Developer ID 公证。

[下载 0.3.0 安装包和验证报告](https://github.com/cc84693951/AIVideoStudio/releases/tag/v0.3.0)

| 编号 | 原始功能要求 | 状态 | 实现入口 |
| --- | --- | --- | --- |
| 1 | 5 大品类深度模板 | 已验收 | [script-guidance.ts](packages/contracts/src/script-guidance.ts)、[llm-api.ts](packages/agent-interface/src/llm-api.ts) |
| 2 | 10 种脚本风格（四大形态） | 已验收 | [script-guidance.ts](packages/contracts/src/script-guidance.ts)、[llm-api.ts](packages/agent-interface/src/llm-api.ts) |
| 3 | 内置素人主播 + 真实人脸约束 | 已验收 | [PresenterPanel.tsx](packages/desktop-app/src/PresenterPanel.tsx)、[characters-api.ts](packages/agent-interface/src/characters-api.ts) |
| 4 | 黄金 3 秒策略库 | 已验收 | [script-guidance.ts](packages/contracts/src/script-guidance.ts)、[llm-api.ts](packages/agent-interface/src/llm-api.ts) |
| 5 | 平台 SEO 优化 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 6 | 精准用户定位 | 已验收 | [ScriptDirectionPanel.tsx](packages/desktop-app/src/ScriptDirectionPanel.tsx)、[llm-api.ts](packages/agent-interface/src/llm-api.ts) |
| 7 | 图生视频是质量主路 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 8 | 自动「图生视频」把每个分镜转成真动态镜头 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 9 | 运镜提示词引擎 | 已验收 | [shot-condition.ts](packages/agent-interface/src/shot-condition.ts)、[MediaGenerationPanel.tsx](packages/desktop-app/src/MediaGenerationPanel.tsx) |
| 10 | 链式首尾帧 | 已验收 | [shot-condition.ts](packages/agent-interface/src/shot-condition.ts)、[MediaGenerationPanel.tsx](packages/desktop-app/src/MediaGenerationPanel.tsx) |
| 11 | 运镜强度三档 | 已验收 | [CameraPanel.tsx](packages/desktop-app/src/CameraPanel.tsx)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 12 | 逐镜重跑动态 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 13 | 命名运镜预设库 | 已验收 | [visual-direction.ts](packages/contracts/src/visual-direction.ts)、[CameraPanel.tsx](packages/desktop-app/src/CameraPanel.tsx) |
| 14 | Mix 双预设叠加 | 已验收 | [visual-direction.ts](packages/contracts/src/visual-direction.ts)、[CameraPanel.tsx](packages/desktop-app/src/CameraPanel.tsx) |
| 15 | 画面风格 Look 面板 | 已验收 | [StylePanel.tsx](packages/desktop-app/src/StylePanel.tsx)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 16 | 提示词工程包 | 已验收 | [visual-direction.ts](packages/contracts/src/visual-direction.ts)、[CameraPanel.tsx](packages/desktop-app/src/CameraPanel.tsx) |
| 17 | 付费安全与防呆 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 18 | 提交成功即落库任务 ID | 已验收 | [ledger-service.ts](packages/cloud-gateway/src/ledger-service.ts)、[TaskHistory.tsx](packages/desktop-app/src/TaskHistory.tsx) |
| 19 | 绝不自动重试 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 20 | 自动校验并映射到真 i2v 模型 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 21 | 按各模型协议自动适配合法值 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 22 | [Atlas Cloud](https://www.atlascloud.ai?ref=JPM683) | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 23 | GPT Image 2 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 24 | Seedance 2.5 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 25 | MiniMax H3 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 26 | fal.ai | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 27 | GPT Image 2 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 28 | Replicate | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 29 | 火山引擎（方舟 Ark） | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 30 | 阿里百炼 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 31 | 硅基流动 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 32 | OpenAI | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 33 | gpt-image-2 | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 34 | LLM（脚本生成） | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[local-openai-provider.ts](packages/cloud-gateway/src/providers/local-openai-provider.ts) |
| 35 | OpenRouter | 已验收 | [ModelSettings.tsx](packages/desktop-app/src/ModelSettings.tsx)、[model-endpoints.ts](packages/contracts/src/model-endpoints.ts) |
| 36 | Ollama 本地 | 已验收 | [ModelSettings.tsx](packages/desktop-app/src/ModelSettings.tsx)、[model-endpoints.ts](packages/contracts/src/model-endpoints.ts) |
| 37 | Pollinations | 已验收 | [model-endpoints.ts](packages/contracts/src/model-endpoints.ts)、[protected-model-settings.ts](packages/cloud-gateway/src/protected-model-settings.ts) |
| 38 | Ollama 本地 | 已验收 | [ModelSettings.tsx](packages/desktop-app/src/ModelSettings.tsx)、[media-provider.ts](packages/agent-interface/src/media-provider.ts) |
| 39 | Openverse | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 40 | 零配置即用 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 41 | Wikimedia Commons | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 42 | 视频 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 43 | 唯一免 Key 的视频源 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 44 | Pixabay | 已验收 | [stock-providers.ts](packages/agent-interface/src/stock-providers.ts)、[verify-stock-providers.ts](scripts/verify-stock-providers.ts) |
| 45 | Pexels | 已验收 | [stock-providers.ts](packages/agent-interface/src/stock-providers.ts)、[verify-stock-providers.ts](scripts/verify-stock-providers.ts) |
| 46 | Coverr | 已验收 | [stock-providers.ts](packages/agent-interface/src/stock-providers.ts)、[verify-stock-providers.ts](scripts/verify-stock-providers.ts) |
| 47 | Jamendo | 已验收 | [stock-providers.ts](packages/agent-interface/src/stock-providers.ts)、[verify-stock-providers.ts](scripts/verify-stock-providers.ts) |
| 48 | 已强制过滤为可商用纯 CC-BY | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 49 | Freesound | 已验收 | [stock-providers.ts](packages/agent-interface/src/stock-providers.ts)、[verify-stock-providers.ts](scripts/verify-stock-providers.ts) |
| 50 | 本地素材 | 已验收 | [media-preview.ts](packages/agent-interface/src/media-preview.ts)、[local-library.ts](packages/agent-interface/src/local-library.ts) |
| 51 | 优先用你自己的 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[verify-local-library.ts](scripts/verify-local-library.ts) |
| 52 | 免 Key 实拍视频 B-roll | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 53 | 无需任何 Key | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 54 | 免费背景音乐 | 已验收 | [timeline-mp4.ts](packages/core-renderer/src/timeline-mp4.ts)、[stock-background-music.ts](packages/agent-interface/src/stock-background-music.ts) |
| 55 | 永远有素材兜底 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 56 | 按分镜自动配素材 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[verify-local-library.ts](scripts/verify-local-library.ts) |
| 57 | 「自动配画面（免费素材）」 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 58 | 未配生图模型 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 59 | 商品原图分镜自动跳过 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 60 | 素材连贯性（同源优先） | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 61 | 同一作者/同一来源 | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 62 | 产品特写 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 63 | 图文混剪 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 64 | 场景演示 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 65 | 真人出镜 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 66 | FFmpeg 专业管线 | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 67 | 中文字幕烧录 | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 68 | ① rapid 短句卡逐段闪现 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 69 | 按标点断成自然短语卡 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 70 | ② 卡拉OK逐字高亮 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 71 | 字幕样式预设 | 已验收 | [StylePanel.tsx](packages/desktop-app/src/StylePanel.tsx)、[caption-events.ts](packages/core-renderer/src/caption-events.ts) |
| 72 | 标准底板 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 73 | 重击大字 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 74 | 极简 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 75 | 卡拉OK逐字 | 已验收 | [caption-events.ts](packages/core-renderer/src/caption-events.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 76 | 风格配方包 | 已验收 | [StylePanel.tsx](packages/desktop-app/src/StylePanel.tsx)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 77 | 导入/导出 JSON 配方文件 | 已验收 | [StylePanel.tsx](packages/desktop-app/src/StylePanel.tsx)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 78 | 纯声明式数据 | 已验收 | [index.ts](packages/contracts/src/index.ts)、[visual-direction.ts](packages/contracts/src/visual-direction.ts) |
| 79 | 智能转场 | 已验收 | [transition-plate.ts](packages/core-renderer/src/transition-plate.ts)、[StylePanel.tsx](packages/desktop-app/src/StylePanel.tsx) |
| 80 | Ken Burns 运动 | 已验收 | [timeline-mp4.ts](packages/core-renderer/src/timeline-mp4.ts)、[App.tsx](packages/desktop-app/src/App.tsx) |
| 81 | 配音双通道 | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 82 | 免费 Edge keyless TTS | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 83 | 配音永不被拦腰剪断 | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 84 | 混源素材归一 | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 85 | 无 shell 执行 | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 86 | 音频智能处理 | 已验收 | [compose-options.ts](packages/agent-interface/src/compose-options.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 87 | 可选动效元素 | 已验收 | [motion-elements.ts](packages/agent-interface/src/motion-elements.ts)、[MotionElementsPanel.tsx](packages/desktop-app/src/MotionElementsPanel.tsx) |
| 88 | 商品库 | 已验收 | [ProductLibrary.tsx](packages/desktop-app/src/ProductLibrary.tsx)、[products-api.ts](packages/agent-interface/src/products-api.ts) |
| 89 | 批量出片 | 已验收 | [batch-render.ts](packages/agent-interface/src/batch-render.ts)、[BatchPanel.tsx](packages/desktop-app/src/BatchPanel.tsx) |
| 90 | 一键批量全成片 | 已验收 | [BatchPanel.tsx](packages/desktop-app/src/BatchPanel.tsx)、[schedule-runner.ts](packages/agent-interface/src/schedule-runner.ts) |
| 91 | 爆款模板 | 已验收 | [TemplateLibrary.tsx](packages/desktop-app/src/TemplateLibrary.tsx)、[ad-recipes.ts](packages/contracts/src/ad-recipes.ts) |
| 92 | 爆款复刻 | 已验收 | [reference-cuts-api.ts](packages/agent-interface/src/reference-cuts-api.ts)、[reference-analyze.ts](packages/agent-interface/src/reference-analyze.ts) |
| 93 | 品牌设置 | 已验收 | [BrandPanel.tsx](packages/desktop-app/src/BrandPanel.tsx)、[AbRenderPanel.tsx](packages/desktop-app/src/AbRenderPanel.tsx) |
| 94 | 人物管理 | 已验收 | [PresenterPanel.tsx](packages/desktop-app/src/PresenterPanel.tsx)、[characters-api.ts](packages/agent-interface/src/characters-api.ts) |
| 95 | 多平台导出 | 已验收 | [export-platform.ts](packages/agent-interface/src/export-platform.ts)、[PlatformExport.tsx](packages/desktop-app/src/PlatformExport.tsx) |
| 96 | A/B 多版本 | 已验收 | [AbRenderPanel.tsx](packages/desktop-app/src/AbRenderPanel.tsx)、[BrandPanel.tsx](packages/desktop-app/src/BrandPanel.tsx) |
| 97 | 重渲成不同字幕风格 + 配乐的变体 | 已验收 | [AbRenderPanel.tsx](packages/desktop-app/src/AbRenderPanel.tsx)、[BrandPanel.tsx](packages/desktop-app/src/BrandPanel.tsx) |
| 98 | 抖音 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 99 | 快手 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 100 | 小红书 | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[script-guidance.ts](packages/contracts/src/script-guidance.ts) |
| 101 | batch | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 102 | examples/showcase | 已验收 | [showcase.ts](packages/agent-interface/src/showcase.ts)、[ExamplesWorkspace.tsx](packages/desktop-app/src/ExamplesWorkspace.tsx) |
| 103 | media-lab | 已验收 | [ToolWorkspace.tsx](packages/desktop-app/src/ToolWorkspace.tsx)、[SchedulePanel.tsx](packages/desktop-app/src/SchedulePanel.tsx) |
| 104 | neowow | 已验收 | [neowow-compatibility.ts](packages/agent-interface/src/neowow-compatibility.ts)、[neowow-reference-upload.ts](packages/agent-interface/src/neowow-reference-upload.ts) |
| 105 | . | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 106 | presenters | 已验收 | [characters-api.ts](packages/agent-interface/src/characters-api.ts)、[PresenterPanel.tsx](packages/desktop-app/src/PresenterPanel.tsx) |
| 107 | products | 已验收 | [products-api.ts](packages/agent-interface/src/products-api.ts)、[ProductsWorkspace.tsx](packages/desktop-app/src/ProductsWorkspace.tsx) |
| 108 | project/[id]/assets | 已验收 | [BasicWorkflow.tsx](packages/desktop-app/src/BasicWorkflow.tsx)、[shot-batches.ts](packages/agent-interface/src/shot-batches.ts) |
| 109 | project/[id]/export | 已验收 | [BasicWorkflow.tsx](packages/desktop-app/src/BasicWorkflow.tsx)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 110 | project/[id]/production | 已验收 | [storyboard-generation.ts](packages/agent-interface/src/storyboard-generation.ts)、[activation-session.ts](packages/agent-interface/src/activation-session.ts) |
| 111 | project/[id]/script | 已验收 | [BasicWorkflow.tsx](packages/desktop-app/src/BasicWorkflow.tsx)、[studio-preferences.tsx](packages/desktop-app/src/studio-preferences.tsx) |
| 112 | project/[id]/transcript | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 113 | project/[id]/video | 已验收 | [BasicWorkflow.tsx](packages/desktop-app/src/BasicWorkflow.tsx)、[DirectorVideoWorkspace.tsx](packages/desktop-app/src/DirectorVideoWorkspace.tsx) |
| 114 | project/clone | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 115 | project/new | 已验收 | [local-client.ts](packages/desktop-app/src/local-client.ts)、[navigation.ts](packages/desktop-app/src/navigation.ts) |
| 116 | project/topic | 已验收 | [local-client.ts](packages/desktop-app/src/local-client.ts)、[navigation.ts](packages/desktop-app/src/navigation.ts) |
| 117 | projects | 已验收 | [local-client.ts](packages/desktop-app/src/local-client.ts)、[navigation.ts](packages/desktop-app/src/navigation.ts) |
| 118 | settings | 已验收 | [LibraryWorkspace.tsx](packages/desktop-app/src/LibraryWorkspace.tsx)、[MediaConnectionsEditor.tsx](packages/desktop-app/src/MediaConnectionsEditor.tsx) |
| 119 | start | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 120 | /api/ad-template/generate POST | 已验收 | [ad-recipes.ts](packages/contracts/src/ad-recipes.ts)、[ad-template-api.ts](packages/agent-interface/src/ad-template-api.ts) |
| 121 | /api/ad-template/mine GET, POST, PUT, DELETE | 已验收 | [ad-recipes.ts](packages/contracts/src/ad-recipes.ts)、[ad-template-api.ts](packages/agent-interface/src/ad-template-api.ts) |
| 122 | /api/ai/image POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 123 | /api/ai/models POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 124 | /api/ai/status POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 125 | /api/ai/tasks GET, POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 126 | /api/ai/test-provider POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 127 | /api/ai/video POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 128 | /api/ai/video/task POST | 已验收 | [media-provider.ts](packages/agent-interface/src/media-provider.ts)、[external-media-tasks.ts](packages/agent-interface/src/external-media-tasks.ts) |
| 129 | /api/batch POST, PATCH, GET | 已验收 | [schedule-runner.ts](packages/agent-interface/src/schedule-runner.ts)、[runtime-settings.ts](packages/agent-interface/src/runtime-settings.ts) |
| 130 | /api/characters/sheet POST | 已验收 | [characters-api.ts](packages/agent-interface/src/characters-api.ts)、[PresenterPanel.tsx](packages/desktop-app/src/PresenterPanel.tsx) |
| 131 | /api/files/[...path] GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 132 | /api/health GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 133 | /api/ingest/product POST | 已验收 | [ingest-product.ts](packages/agent-interface/src/ingest-product.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 134 | /api/insights/homogeneity GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 135 | /api/insights/styles GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 136 | /api/llm/models POST | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 137 | /api/llm/publish POST | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 138 | /api/llm/script POST | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 139 | /api/llm/test POST | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 140 | /api/media/analyze POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 141 | /api/neowow GET, POST | 已验收 | [neowow-compatibility.ts](packages/agent-interface/src/neowow-compatibility.ts)、[neowow-reference-upload.ts](packages/agent-interface/src/neowow-reference-upload.ts) |
| 142 | /api/output/[...path] GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 143 | /api/products/upload POST | 已验收 | [products-api.ts](packages/agent-interface/src/products-api.ts)、[ProductsWorkspace.tsx](packages/desktop-app/src/ProductsWorkspace.tsx) |
| 144 | /api/project/[id]/assets GET, POST, PATCH | 已验收 | [project-support-api.ts](packages/agent-interface/src/project-support-api.ts)、[asset-candidates.ts](packages/agent-interface/src/asset-candidates.ts) |
| 145 | /api/project/[id]/bgm POST | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 146 | /api/project/[id]/carousel POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[carousel-cards.ts](packages/agent-interface/src/carousel-cards.ts) |
| 147 | /api/project/[id]/compose GET, POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[compose-options.ts](packages/agent-interface/src/compose-options.ts) |
| 148 | /api/project/[id]/compositions GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[compose-options.ts](packages/agent-interface/src/compose-options.ts) |
| 149 | /api/project/[id]/contact-sheet POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[delivery-assets.ts](packages/agent-interface/src/delivery-assets.ts) |
| 150 | /api/project/[id]/cover POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[delivery-assets.ts](packages/agent-interface/src/delivery-assets.ts) |
| 151 | /api/project/[id]/credits GET | 已验收 | [project-support-api.ts](packages/agent-interface/src/project-support-api.ts) |
| 152 | /api/project/[id]/dub POST | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 153 | /api/project/[id]/end-card POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[buying-assets.ts](packages/agent-interface/src/buying-assets.ts) |
| 154 | /api/project/[id]/export-platform POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[export-platform.ts](packages/agent-interface/src/export-platform.ts) |
| 155 | /api/project/[id]/gate POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[quality-review-api.ts](packages/agent-interface/src/quality-review-api.ts) |
| 156 | /api/project/[id]/import-script POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 157 | /api/project/[id]/mastering POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[mastering.ts](packages/agent-interface/src/mastering.ts) |
| 158 | /api/project/[id]/materials GET, POST, PATCH | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 159 | /api/project/[id]/media/[mediaId]/audio GET | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 160 | /api/project/[id]/media/[mediaId]/batch POST | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 161 | /api/project/[id]/media/[mediaId]/clips GET | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 162 | /api/project/[id]/media/[mediaId]/edit GET, POST | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 163 | /api/project/[id]/media/[mediaId]/timeline POST | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 164 | /api/project/[id]/media/[mediaId]/transcript POST | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 165 | /api/project/[id]/media GET, POST | 已验收 | [project-media-service.ts](packages/agent-interface/src/project-media-service.ts)、[transcript-plan.ts](packages/agent-interface/src/transcript-plan.ts) |
| 166 | /api/project/[id]/metrics GET, POST | 已验收 | [project-support-api.ts](packages/agent-interface/src/project-support-api.ts) |
| 167 | /api/project/[id]/native-feel POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 168 | /api/project/[id]/pipeline POST, GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[schedule-runner.ts](packages/agent-interface/src/schedule-runner.ts) |
| 169 | /api/project/[id]/preview-gif POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[delivery-assets.ts](packages/agent-interface/src/delivery-assets.ts) |
| 170 | /api/project/[id]/production GET, PATCH | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 171 | /api/project/[id]/qc POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 172 | /api/project/[id]/quality GET, POST, PATCH | 已验收 | [quality-review-api.ts](packages/agent-interface/src/quality-review-api.ts)、[ScriptReviewPanel.tsx](packages/desktop-app/src/ScriptReviewPanel.tsx) |
| 173 | /api/project/[id]/reference-cuts POST, PATCH | 已验收 | [reference-cuts-api.ts](packages/agent-interface/src/reference-cuts-api.ts)、[reference-analyze.ts](packages/agent-interface/src/reference-analyze.ts) |
| 174 | /api/project/[id]/repair POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 175 | /api/project/[id]/replicate/save POST | 已验收 | [replicate-save.ts](packages/agent-interface/src/replicate-save.ts)、[ReferenceCutsPanel.tsx](packages/desktop-app/src/ReferenceCutsPanel.tsx) |
| 176 | /api/project/[id] GET, PATCH, DELETE | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 177 | /api/project/[id]/script-judge POST | 已验收 | [quality-review-api.ts](packages/agent-interface/src/quality-review-api.ts)、[ScriptReviewPanel.tsx](packages/desktop-app/src/ScriptReviewPanel.tsx) |
| 178 | /api/project/[id]/scripts GET, PATCH | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 179 | /api/project/[id]/shop-qr POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[buying-assets.ts](packages/agent-interface/src/buying-assets.ts) |
| 180 | /api/project/[id]/stock-fill POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[stock-media.ts](packages/agent-interface/src/stock-media.ts) |
| 181 | /api/project/[id]/storyboard-film POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[storyboard-generation.ts](packages/agent-interface/src/storyboard-generation.ts) |
| 182 | /api/project/[id]/storyboard-grid POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[storyboard-generation.ts](packages/agent-interface/src/storyboard-generation.ts) |
| 183 | /api/project/[id]/subtitle GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 184 | /api/project GET, POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 185 | /api/replicate/analyze POST | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 186 | /api/stock/search GET, POST | 已验收 | [stock-media.ts](packages/agent-interface/src/stock-media.ts)、[StockPanel.tsx](packages/desktop-app/src/StockPanel.tsx) |
| 187 | /api/tasks GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 188 | /api/topic/script POST | 已验收 | [llm-api.ts](packages/agent-interface/src/llm-api.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 189 | /api/trends GET | 已验收 | [trends.ts](packages/agent-interface/src/trends.ts)、[windows-proxy-get.ts](packages/agent-interface/src/windows-proxy-get.ts) |
| 190 | /api/tts/free GET, POST | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 191 | /api/tts POST | 已验收 | [background-audio.ts](packages/agent-interface/src/background-audio.ts)、[dub-script.ts](packages/agent-interface/src/dub-script.ts) |
| 192 | /api/upload POST | 已验收 | [ingest-product.ts](packages/agent-interface/src/ingest-product.ts)、[compat-api.ts](packages/agent-interface/src/compat-api.ts) |
| 193 | /api/works GET | 已验收 | [compat-api.ts](packages/agent-interface/src/compat-api.ts)、[render-local.ts](packages/agent-interface/src/render-local.ts) |
| 194 | CLI 命令与参数 | 已验收 | [cli.ts](packages/agent-interface/src/cli.ts)、[api-call.ts](packages/agent-interface/src/api-call.ts) |
| 195 | MCP 工具与参数 | 已验收 | [mcp-server.ts](packages/agent-interface/src/mcp-server.ts)、[api-call.ts](packages/agent-interface/src/api-call.ts) |
| 196 | 定时日更与失败恢复 | 已验收 | [schedule-runner.ts](packages/agent-interface/src/schedule-runner.ts)、[verify-schedules.ts](scripts/verify-schedules.ts) |
| 197 | 配置、备份和恢复 | 已验收 | [ProjectBackup.tsx](packages/desktop-app/src/ProjectBackup.tsx)、[schedule-runner.ts](packages/agent-interface/src/schedule-runner.ts) |
| 198 | 安装及首次配置 | 已验收 | [storyboard-generation.ts](packages/agent-interface/src/storyboard-generation.ts)、[activation-session.ts](packages/agent-interface/src/activation-session.ts) |

原始清单 SHA256：`df87330ba1b4015e5390ba36eeb3c2cb4ef500682b8a5a562e14dfd5814eb8ba`。
