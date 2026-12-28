# PrismSide Privacy Policy / 隐私政策

**Effective Date / 生效日期**: 2026-12-28  
**Extension Name / 扩展名称**: PrismSide  
**Repository / 项目主页**: https://github.com/tuzisyh/PrismSide  
**Contact / 联系方式**: https://github.com/tuzisyh/PrismSide/issues

---

## 中文版（隐私政策）

PrismSide 是一款 **100% 本地优先、开源（MIT）** 的浏览器侧边栏扩展。我们高度重视你的数据主权与隐私安全，本政策清晰说明本扩展如何处理数据。

### 1. 我们不收集任何数据（零后端、零遥测）
- PrismSide **没有自建后端服务器**，不会收集、上传、出售或共享你的个人身份信息、浏览历史、网页正文、对话记录或 API Key。
- 扩展内**不包含任何第三方统计分析（Analytics）、广告 SDK 或埋点遥测代码**。

### 2. 数据存储在哪里？
- **全部配置与数据均仅保存在你的本机浏览器中**：模型厂商配置、API Key、对话历史、自定义技能（Skills）、定时任务与主题外观设置，全部仅存储于本机 `chrome.storage.local`（**不会上传到浏览器云同步 `chrome.storage.sync`**）。
- 如果你在设置中选择了一个本地「常用直存文件夹」，该文件夹的句柄仅保存在当前扩展本地 IndexedDB 中，随时可在设置中一键清除。

### 3. 什么时候会发出网络请求？
PrismSide 仅在以下由你主动触发或明确配置的场景下，直接从你的浏览器发起网络请求：
1. **向你自行配置的 AI 模型服务商发送请求**：当你发起对话、划词快答、测试连接、拉取模型列表或运行你创建的定时任务时，你的提问以及你选择附加的网页文本、选区或截图会**直接发送给你在设置中填写的模型接口地址（如 OpenAI、Anthropic、Google Gemini、Moonshot Kimi、DeepSeek、本地 Ollama 或你的自定义网关）**，不经过任何 PrismSide 中转服务器。相应服务商对请求数据的处理遵循该服务商自身的隐私政策。
2. **提取当前视频页字幕或解包你主动要求下载的资源**：当你主动点击「总结视频」或授权执行文件下载时，扩展会直接访问对应视频字幕接口或目标资源页面，且仅在目标站与当前页同源时携带当前浏览器登录态。
3. **导入远程 `SKILL.md` 技能包**：仅当你手动粘贴远程 URL 并点击「拉取」时，以不带 Cookie 的方式读取该文本文件。

### 4. 权限使用范围与安全控制
- `sidePanel`：在浏览器原生侧边栏中展示 PrismSide 界面。
- `activeTab` / `tabs` / `scripting` / `<all_urls>`：在你打开侧边栏、划选文字、框选区域、`@` 引用标签页或授权网页 Agent 时，读取对应网页正文、视频字幕或执行你确认的页面操作。你随时可在设置中关闭自动关联当前页，或将网银/敏感域名加入「排除网站域名」列表。
- `storage` / `unlimitedStorage`：在本机持久化配置、对话历史与技能库。
- `downloads`：在你主动触发文件下载时将文件保存到你选择的本地目录或浏览器默认下载目录。
- `contextMenus`：在网页右键菜单提供你启用的技能快捷入口。
- `alarms` / `notifications`：仅在你手动创建并启用定时任务后，按设定周期执行并在完成时发送本地桌面通知。
- **敏感信息硬保护**：网页 Agent 强制禁止自动填写密码、银行卡号、验证码，且硬拦截支付、下单与删除账号类高危操作。

### 5. 数据控制与删除
- 你可以随时在扩展设置中导出（支持自动清空 API Key 的「脱敏导出」）、编辑或清空对话历史与配置；卸载 PrismSide 将由浏览器自动清除所有本地扩展存储数据。

### 6. 政策更新
如未来版本涉及权限或数据处理方式变化，本页面将同步更新并在 GitHub 仓库中公示。

---

## English Version (Privacy Policy)

PrismSide is a **100% local-first, open-source (MIT)** browser side-panel extension. We respect your privacy and data ownership. This policy explains clearly how PrismSide handles data.

### 1. Zero Data Collection (No Backend, No Telemetry)
- PrismSide operates **without any developer-owned backend server**. We do not collect, transmit, sell, or share your personal information, browsing history, webpage content, chat conversations, or API keys.
- PrismSide contains **zero analytics, tracking pixels, advertising SDKs, or telemetry**.

### 2. Where Your Data Lives
- **All settings and content stay strictly on your local device**: provider configurations, API keys, chat history, custom skills, scheduled tasks, and appearance preferences are stored exclusively in `chrome.storage.local` (**never synced to `chrome.storage.sync`**).
- If you optionally pick a local download folder via the browser File System Access API, the directory handle is stored only in your local extension IndexedDB and can be cleared anytime in Settings.

### 3. When Network Requests Occur
PrismSide only makes direct network requests from your browser when initiated or explicitly configured by you:
1. **Direct requests to your chosen LLM provider**: When you send a chat message, run an inline selection action, test a connection, fetch models, or run a scheduled task you created, your prompt and any webpage text, selection, or screenshot you chose to attach are sent **directly to the API endpoint you configured** (e.g., OpenAI, Anthropic, Google Gemini, Moonshot Kimi, DeepSeek, local Ollama, or your own custom gateway), with no intermediary proxy. Data handling by that provider is governed by that provider's own privacy policy.
2. **User-initiated video transcript extraction & file downloads**: When you view/summarize a video page or trigger a file download, the extension accesses the corresponding caption track or target file resource directly (cross-origin subtitle requests omit cookies and block private/LAN hosts).
3. **Manual remote `SKILL.md` import**: Only when you explicitly enter a URL and click fetch (sent without credentials).

### 4. Browser Permissions & User Controls
- `sidePanel`: Renders PrismSide inside the native browser side panel.
- `activeTab` / `tabs` / `scripting` / `<all_urls>`: Reads active or `@`-referenced tab content and video transcripts, powers the selection toolbar and region cropper, and runs user-authorized webpage Agent actions. You can disable auto-attaching pages or exclude sensitive domains (such as banking sites) at any time in Settings.
- `storage` / `unlimitedStorage`: Persists settings, chat history, skills, and schedules locally.
- `downloads`: Saves user-requested files to your chosen location or browser default downloads folder.
- `contextMenus`: Exposes user-enabled skill shortcuts in the right-click context menu.
- `alarms` / `notifications`: Drives local scheduled web-summary tasks you create and delivers local completion notifications.
- **Hard-blocked sensitive actions**: The webpage Agent strictly blocks typing into password, payment card, and OTP inputs as well as clicking payment, checkout, or account-deletion buttons.

### 5. Controlling & Deleting Your Data
- You may export (including a sanitized export with all API keys stripped), edit, or delete your conversations and settings at any time. Uninstalling PrismSide removes all locally stored extension data via the browser.

### 6. Changes to This Policy
Any future changes to permissions or data handling will be documented here and reflected transparently in the public GitHub repository.
