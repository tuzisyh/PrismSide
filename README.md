# PrismSide（棱镜侧栏）

> 一个干净、本地优先、支持多厂商大模型自由切换的 **Chrome / Edge Manifest V3 AI 侧边栏扩展**。  
> 内置离线 KaTeX 数学公式渲染、划词实时同步、框选截图提问、视频字幕与时间轴跳转、多标签页网页 Agent、绕开 IDM 弹窗的智能下载引擎、技能包生态与定时巡检。

---

## 核心特性

### 1. 多厂商模型自由切换（含国内网络与本地模型）
- 内置 **12 家主流厂商预设**：OpenAI、Anthropic Claude、Google Gemini、Moonshot Kimi、DeepSeek、通义千问 Qwen、智谱 GLM、豆包 / 火山方舟、硅基流动 SiliconFlow、OpenRouter、xAI Grok、Ollama 本地模型。
- 完整支持 **OpenAI 兼容**、**Anthropic 原生**、**Google Gemini 原生**三大流式协议，支持无限新增自定义网关（OneAPI / NewAPI / vLLM / LM Studio / 企业代理）。
- 支持粘贴 API Key 自动识别厂商、一键测试连接与拉取模型列表、常用模型置顶、深度思考过程折叠、**「换个模型重试」**。

### 2. 沉浸式侧边栏与离线数学公式
- 专为 `340px–520px` 窄侧栏打磨的阅读优先排版，内置 **主题工坊**（10 套明暗预设、磨砂/极简/锐利材质、圆角/字体/字号自由组合、自定义强调色与自定义壁纸）。
- 内置完全离线的 **KaTeX 数学引擎**（支持 `$...$`、`$$...$$`、`\(...\)`、`\[...\]`、`\begin{aligned}`、`\boxed{...}`），无外网 CDN 依赖，适合高数、概率论、物理与算法推导。
- 代码块支持高亮、自动换行切换与一键复制；Markdown 表格支持一键复制为 TSV 直接粘贴进 Excel / 飞书 / Notion。

### 3. 左侧划取 · 右侧实时同步与框选提问
- **划词悬浮栏 & 侧栏实时同步**：在左侧网页划选文本时，右侧输入框顶部实时同步引用条（支持锁定/展开/清除），也可直接在页内悬浮快答卡片中阅读结果并一键移入侧栏继续追问。
- **任意区域框选截图提问（`Alt + A`）**：自由拖拽框选网页图表、公式、PDF 页面或课件画面，自动裁剪后直接送入多模态模型分析。
- **网页右侧隐形悬浮条**：平时几乎隐形贴边，悬停展开环形调色盘快捷入口，不遮挡网页正文。

### 4. 视频总结与可点击时间轴
- 自动检测 YouTube、Bilibili 及通用 HTML5 `<video>` 页面，提取字幕轨并生成结构化分段总结。
- 总结中的 `[MM:SS]` / `[HH:MM:SS]` 时间戳自动渲染为可点击胶囊按钮，点击直接将原网页视频精准跳转到对应时刻。

### 5. 多标签页网页 Agent 与智能下载引擎
- **三档权限护盾**：`仅阅读` / `写入前确认` / `全权操控`（始终硬拦截密码、银行卡、验证码输入及支付、下单、删号等高危操作）。
- 支持 20+ 种跨标签页动作：`list_tabs`、`switch_tab`、`open_tab`、`close_tab`、`read_tab`、`inspect_page`、`screenshot_tab`、`click`、`type`、`select_option`、`check_toggle`、`press_key`、`scroll`、`navigate`、`extract_links`、`extract_tables`、`highlight_text`、`download_file`。
- **智能下载与保存位置卡片（全程绕开 IDM 弹窗）**：
  - 自动携带登录态解包 LMS / Moodle（如 `mod/resource`、`mod/fsresource`、PDF.js 预览页）为真实直链，并用章节标题 / `Content-Disposition` 自动替代乱码哈希名。
  - 通过内存 `blob:` 管道下载，天然绕开 IDM 浏览器接管弹窗。
  - 下载前弹出内联卡片，支持单文件「另存为…」（直存桌面）、批量「选择文件夹并下载」直写任意本地目录、或回退浏览器默认下载目录，支持实时进度与随时中止。

### 6. 操作录制、标准 `SKILL.md` 技能库与定时任务
- **动作录制转技能**：开启录制后在网页正常点击、填表，停止即可沉淀为可复用 Agent Skill。
- **标准 `SKILL.md` 技能包生态**：内置精选技能市场，支持粘贴、本地导入或从 GitHub Raw URL 导入标准 YAML Frontmatter `SKILL.md` 技能包，并支持一键导出分享。
- **后台定时巡检任务**：基于 `chrome.alarms` 支持每日、每小时、自定义间隔或单次定时抓取目标网页并生成摘要报告，完成后推送桌面通知。

### 7. 更多日常效率细节
- `@` 引用任意多个已打开标签页进行跨页对比，`/` 快速呼出斜杠技能，附件上传支持图片与代码/文本文件。
- 内置语音输入（Web Speech）、AI 回复朗读（TTS）与一键回填结果到网页输入框。
- 本地历史会话检索、置顶、重命名、Markdown 导出（含 YAML Frontmatter），以及**脱敏导出**（自动清空 API Key）与完整配置备份导入。

---

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + K` | 打开或关闭 PrismSide 侧边栏 |
| `Alt + S` | 一键总结当前网页 |
| `Alt + A` | 启动网页区域框选截图提问 |

> 快捷键可在 `chrome://extensions/shortcuts` 或 `edge://extensions/shortcuts` 中自由修改。

---

## 安装指南（Chrome / Edge）

要求 Chromium 内核版本 **≥ 116**（支持 `chrome.sidePanel` API）。

### 方式一：直接下载 Release 预编译包（最省事）

1. 前往 [Releases 页面](https://github.com/tuzisyh/PrismSide/releases) 下载最新版的 `prismside-v1.0.0-mv3.zip` 并解压到任意固定目录。
2. 打开浏览器扩展管理页：Edge 访问 `edge://extensions/`，Chrome 访问 `chrome://extensions/`。
3. 开启 **开发者模式**，点击 **加载已解压的扩展程序**，选择解压后的文件夹即可。

### 方式二：从源码构建加载

```bash
git clone https://github.com/tuzisyh/PrismSide.git
cd PrismSide
pnpm install
pnpm run build
```

1. 打开浏览器扩展管理页：Edge 访问 `edge://extensions/`，Chrome 访问 `chrome://extensions/`。
2. 开启 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择本项目生成的 `dist` 目录。
4. 点击工具栏中的 **PrismSide** 图标（或按 `Alt + K`）打开侧边栏，在「设置 → 模型厂商」中填入任意 API Key（或直接启用本地 Ollama）即可使用。

> 如需在扩展里读取本地 `file://` 文档，请在扩展详情页手动开启「允许访问文件 URL」。

---

## 本地开发与预览

```bash
pnpm install
pnpm run dev        # 启动本地开发服务（访问 /sidepanel.html 或 /demo.html 体验分屏实时划词演示）
pnpm run typecheck  # 严格 TypeScript 类型与未使用变量检查
pnpm test           # 运行核心协议、安全渲染、下载解包与存储单元测试
pnpm run build      # 构建生产级 MV3 扩展包至 dist/
```

---

## 隐私与权限说明

PrismSide 是**纯本地运行的浏览器扩展**，没有任何自建后端、埋点统计或数据上报服务器：

- **API Key 仅保存在本机**：所有密钥仅存储于当前浏览器的 `chrome.storage.local`（不上传至浏览器云同步 `storage.sync`），仅在发起对话或测试连接时直接发送给你配置的模型接口地址。
- **脱敏导出保护**：提供「脱敏导出」按钮，导出分享配置时自动清空所有 API Key；导入第三方配置时若接口地址发生变更，会自动清空本地密钥避免凭证劫持。
- **权限用途透明**：
  - `sidePanel`：在浏览器侧边栏承载主界面。
  - `activeTab` / `tabs` / `scripting` / `<all_urls>`：读取当前页与 `@` 引用的多标签页正文、视频字幕，提供划词悬浮栏、框选截图及在用户授权下执行网页 Agent 操作。
  - `storage` / `unlimitedStorage`：在本地持久化模型配置、聊天历史、技能库与定时任务。
  - `downloads`：执行绕开 IDM 弹窗的本地文件保存与另存为流程。
  - `contextMenus`：在网页右键菜单挂载常用技能快捷入口。
  - `alarms` / `notifications`：驱动本地定时巡检任务并在生成报告后推送桌面提醒。

---

## License

本项目基于 [MIT License](./LICENSE) 开源。
