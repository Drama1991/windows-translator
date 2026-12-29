# Translator（Windows 版 Bob 式翻译）

对标 macOS Bob 的 Windows 悬浮翻译工具：极简、克制、自带 Key（BYOK），不绑账号。
Tauri v2 + React + TypeScript 前端，Rust 系统层。

## 当前功能（第一版竖线）

- **划词翻译 `Alt+D`**：选中任意文本按快捷键，鼠标附近弹出悬浮窗，译文流式输出。取词后会恢复你原来的剪贴板内容。
- **输入翻译 `Alt+A`**：居中弹出，输入回车翻译（Shift+回车换行）。
- **截图翻译 `Alt+S`**：占位，尚未实现（会提示「即将推出」）。
- 系统托盘常驻，左键打开输入翻译，右键菜单含设置/退出。
- 悬浮窗：无边框、置顶、不进任务栏、高度随内容平滑伸缩、Esc 或点击外部关闭、钉住后不自动关、深浅色跟随系统（可手动切）。
- 服务卡：朗读、复制、**回填**（把译文粘贴回原窗口）。
- 历史记录、收藏标记。
- 翻译引擎：任意 **OpenAI 兼容接口**（OpenAI / DeepSeek / 通义 / 本地 Ollama 等），在设置里填 Base URL、API Key、模型名。

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Alt+D` | 划词翻译 |
| `Alt+A` | 输入翻译 |
| `Alt+S` | 截图翻译（占位） |
| `Esc` | 关闭悬浮窗 |
| `Enter` | 输入框内翻译 |

## 本地开发（Windows）

需要：

- [Node.js](https://nodejs.org) 20+
- [Rust](https://rustup.rs) stable（MSVC 工具链，需 Visual Studio C++ Build Tools）
- WebView2 Runtime（Windows 11 自带；Windows 10 多数已随 Edge 安装）

```powershell
npm install
npm run tauri dev     # 开发运行
npm run tauri build   # 打包 NSIS 安装包，产物在 src-tauri/target/release/bundle/nsis/
```

只调前端界面时可 `npm run dev` 在浏览器预览（系统功能不可用）。

## 云端构建

仓库的 GitHub Actions（`.github/workflows/build-windows.yml`）会在 push 到 `main`
或手动触发时，在 `windows-latest` 上构建并把 NSIS 安装包作为 artifact 上传，
下载后双击安装即可，无需本地装 Rust。

## 已知限制

- **管理员窗口取词**：前台窗口以管理员权限运行时，普通权限的本程序模拟的 `Ctrl+C`
  会被 Windows 隔离（UIPI）挡住，取不到词。把本程序也以管理员运行可绕过，但不推荐常驻提权。
- **回填是尽力而为**：依赖模拟 `Ctrl+V`，目标应用拒绝合成输入（管理员窗口、部分游戏、
  安全桌面）时会静默失败；译文同时已在剪贴板里，可手动粘贴。
- **API Key 存储**：目前存在本机配置文件 `settings.json`（应用配置目录）中，未加密，
  也不会写入日志。后续版本迁到 Windows 凭据管理器。
- **截图 OCR 未实现**：`Alt+S` 只是占位。
- 单实例、自动更新、代码签名尚未做；未签名的安装包首次运行可能触发 SmartScreen 提示。
- 亚克力材质在部分 Windows 11 版本上拖拽/缩放时有性能开销，已做 Mica 兜底。
