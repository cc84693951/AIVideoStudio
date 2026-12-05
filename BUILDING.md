# 构建安装包

需要 Node 24.14、Rust stable。Windows 需要 MSVC C++ 工具链与 Windows SDK；macOS 需要 Xcode Command Line Tools 和 Homebrew。

```sh
npm ci
npm run typecheck
npm test
```

Windows：

```powershell
python scripts/prepare-portable-runtime.py --download
npm run build:desktop:assets
cd packages/desktop-app
../../node_modules/.bin/tauri build --ci
```

macOS 15 及以上，请在对应芯片的机器上原生构建，运行组件与 Node 原生模块必须同架构：

```sh
python3 scripts/prepare-macos-runtime.py
STUDIO_BUNDLED_RUNTIME="$PWD/.portable-runtime" node --import tsx scripts/verify-platform-runtime.ts
cd packages/desktop-app
../../node_modules/.bin/tauri build --ci --config src-tauri/tauri.macos.conf.json
cd ../..
python3 scripts/package-macos.py
python3 scripts/verify-macos-app.py
```

Mac 流程生成 Apple Silicon 或 Intel 的 `.dmg` 和 `.app.zip`，含便携 Python、CPU 语音识别模型、LGPL FFmpeg、中文字体和本机服务。当前使用 ad-hoc 签名，没有 Apple Developer ID 公证；签名状态随发行产物提供。正常发行需要项目所有者提供 Developer ID 证书和公证配置。

GitHub Actions 使用公开仓库的标准 `macos-15`、`macos-15-intel` runner。构建不包含模型密钥，也不会提交真实扣费生成。通过实际 DMG 挂载、复制安装、原生启动及退出清理后，才使用仓库内的内容写入权限将安装包上传至已有草稿 Release；最终发布单独进行。Actions 只短期保存小型验证报告，安装包放在 Release。

Windows 安装程序可使用系统已有的 Edge WebView2；缺少时由安装程序提供官方安装引导。首次启动会检查内置合成、配音及识别环境，模型服务在设置中单独配置。
