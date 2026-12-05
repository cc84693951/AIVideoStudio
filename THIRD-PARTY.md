# 第三方组件与来源

应用源码按本仓库 LICENSE 提供。依赖组件各自保留原许可证；桌面载荷中的 `licenses/`、`NODE-LICENSE.txt`、运行组件许可证及 Python 包元数据提供随包声明。

- 桌面外壳：Tauri，MIT / Apache-2.0；前端：React，MIT。
- Node.js：MIT 及其第三方声明；Canvas 和系统钥匙串绑定：`@napi-rs/canvas`、`@napi-rs/keyring`，MIT。
- Python：PSF；macOS 便携分发来自 Astral python-build-standalone，对应来源及哈希见运行组件锁文件。
- FFmpeg：仅构建 LGPL 版本，不启用 GPL 或 nonfree。Windows 来源见 `scripts/runtime-lock.json`；macOS 从官方源码编译，动态依赖及其来源记录随包保留，构建脚本允许重新链接替换依赖库。
- OpenH264：BSD；libass：ISC；其他动态依赖详见随包许可证和 Homebrew 来源清单。
- FireRed CTC CPU 识别模型及 sherpa-onnx：Apache-2.0，模型来源、SHA256 与许可证随包保留。
- Noto CJK 中文字体：SIL Open Font License 1.1，仅 macOS 随包提供。
- Edge-TTS、yt-dlp、capcut-cli 及其他 npm/Python 依赖的许可证见随包声明与包元数据。

ClipForge 仅作为公开功能清单的对照来源。此仓库不引入其源码、专有素材、模板包或其他生产项目的私有资产。391 个配方由本工程独立编写。
