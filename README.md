# AIVideoStudio / 映作 Studio

本地 AI 视频制作桌面工具，采用 Tauri、React、Node Sidecar 和独立视频引擎。

提供文字主题出片、商品图视频、参考片分析、分镜与主播、素材混剪、模型生成、配音与字幕、批量与定时任务、模板配方、剪映可编辑草稿以及完整数据备份迁移。主题和电商业务分别维护，商品参数和原图保真约束贯穿制作流程。

桌面安装包内置视频合成、配音执行环境和 CPU 语音识别模型。免费本地制作与外部模型服务在设置中配置；付费视频生成保留预算预估、明确确认与扣费闸门。安装包不含开发者的账户、密钥、历史项目或本地素材。

## 下载与构建

安装包与 SHA256 校验文件见 [Releases](https://github.com/cc84693951/AIVideoStudio/releases)。Windows x64、macOS Apple Silicon 与 Intel 的发行状态以实际 Release 附件及验证报告为准。

源码构建方法见 [BUILDING.md](BUILDING.md)，数据迁移见 [DATA-BACKUP.md](DATA-BACKUP.md)，依赖声明见 [THIRD-PARTY.md](THIRD-PARTY.md)。Mac 使用 ad-hoc 签名，目前没有 Developer ID 公证。

```sh
npm ci
npm run typecheck
npm test
npm run dev:sidecar
npm run dev:web
```

Node 要求 24.14 或更新的 24.x。开发模式需要在本机配置 FFmpeg 与 Python 相关依赖，或先准备便携组件。开发服务仅绑定本机回环地址；首次配置可检查组件状态。

## 功能对照

[原始 198 项清单](ClipForge功能对照.md) 保持原文和编号，逐项状态与实现入口见 [功能验收对照](FEATURE-COVERAGE.md)。独立实现的功能与素材不代表原产品的专有模板、画面或模型输出完全相同。测试区分本机真实渲染、协议夹具和真实在线生成；CI 不提交付费 AI 任务。

公开仓库包含源代码和构建定义。真实密钥、项目数据库、开发日志、用户素材和本机测试产物均未提交。
