<p align="center">
  <img src="public/icons/icon128.png" alt="PrismSide 图标" width="96" />
</p>

<p align="center">
  <strong>中文</strong> · <a href="./README_EN.md">English</a>
</p>

# PrismSide

> **把所有主流大模型装进浏览器侧边栏，并打通网页「读 · 看 · 控 · 下」全链路。**  
> 不绑死单一厂商、不经第三方中转服务器、不被 IDM 弹窗打断——划词实时同步、数学公式全离线精排、操作可录成标准技能，高危动作硬拦截。

当前版本 **1.1.0** · 平台：Chrome / Edge 116+（Manifest V3） · 存储：纯本地（0 后端 / 0 遥测） · 许可：MIT

---

## 界面实机预览

<p align="center">
  <img src="docs/assets/screen-split-demo.png" alt="PrismSide 左右分屏实时划词同步演示" width="100%" />
  <br />
  <sub>左侧网页划选文本 → 右侧 PrismSide 侧边栏实时同步引用条，无需复制粘贴</sub>
</p>

<table>
  <tr>
    <td align="center" width="33.3%">
      <img src="docs/assets/screen-katex.png" alt="离线 KaTeX 数学公式精排" width="100%" />
      <br />
      <sub><b>离线 KaTeX 数学推导精排</b></sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/assets/screen-theme-studio.png" alt="10 套明暗主题工坊实时预览" width="100%" />
      <br />
      <sub><b>主题工坊 · 10 套明暗皮肤与壁纸</b></sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/assets/screen-settings.png" alt="三档操控护盾与绕开 IDM 下载设置" width="100%" />
      <br />
      <sub><b>整页护盾与绕开 IDM 下载设置</b></sub>
    </td>
  </tr>
</table>

---

## 一眼看懂：传统侧边栏 vs PrismSide

<p align="center">
  <img src="docs/assets/before-after-zh.svg" alt="传统浏览器 AI 插件与 PrismSide 对比" width="100%" />
</p>

---

## 它和其他浏览器 AI 插件差在哪？

市面上已有不少浏览器 AI 侧边栏，但大多停留在**「绑定自家模型或月付会员 → 仅限纯文本聊天」**。`PrismSide` 在三个核心维度上走了完全不同的路：

1. **自由换模型，浏览器直连（0 中转、0 订阅绑架）**  
   内置 **12 家主流厂商预设**（OpenAI、Claude、Gemini、Kimi、DeepSeek、通义千问、智谱 GLM、豆包、SiliconFlow、OpenRouter、xAI Grok、Ollama 本地模型），完整支持 **OpenAI 兼容 / Anthropic 原生 / Gemini 原生**三大流式协议与无限自定义网关（OneAPI / NewAPI / vLLM / LM Studio）。粘贴 API Key 自动识别厂商，支持一键拉取模型列表、常用置顶、深度思考折叠与**「换个模型重试」**。
2. **不止聊天，真正打通网页「读 · 看 · 控 · 下」**  
   左侧划选文字即实时同步到右侧输入框，`Alt+A` 任意框选图表/PDF 画面视觉提问；自动提取 YouTube / Bilibili / HTML5 视频字幕并把 `[MM:SS]` 变成**可点击进度跳转胶囊**；`@` 跨多标签页对比；内置 **20+ 跨页 Agent 动作**和绕开 IDM 弹窗的 **`blob:` 智能下载引擎**（自动带登录态解包 LMS / Moodle 封装页，单文件「另存为…」直存桌面，批量一键写入自选文件夹）。
3. **操作可复用 + 纯本地隐私底线**  
   网页操作支持一键录制沉淀为标准 **`SKILL.md`** 技能包，支持从市场/本地/GitHub Raw URL 导入导出；基于 `chrome.alarms` 支持定时后台巡检网页并推送桌面报告。全程无自建后端、无埋点统计，API Key 仅保存在本机 `chrome.storage.local`。

---

## 核心工程指标（v1.1.0 实测）

| 维度 | 当前版本能力与验证结果 |
|---|---|
| 模型与协议支持 | **12 家内置厂商** + 无限自定义网关（OpenAI / Anthropic / Gemini 原生 SSE 流式） |
| 离线数学与富文本 | 内置完整离线 **KaTeX**（0 外网 CDN 依赖）+ 代码高亮换行 + Markdown 表格一键复制 TSV |
| 阅读与长对话导航 | **4 档可调居中阅读宽度**（560px / 680px / 820px / 全宽）+ 提问自动定位 + **左侧极简目录导航条** |
| 会话生命周期台账 | 借鉴 `settle-ledger`：**置顶/归档/快查/深聊**四态分流 + 回收站两阶段清理 + **30 天反悔保护** + Dry-Run 预览 |
| 多标签页 Agent | **20+ 跨页读写/操控/高亮/下载动作** · 三档权限护盾（仅阅读 / 写入确认 / 全权操控） |
| 智能下载引擎 | 单次最多 **25 文件（4 路并发解包）** · `blob:` 内存管道全程绕开 IDM 弹窗 · 支持实时进度与随时中止 |
| 界面与视觉体验 | **10 套明暗主题工坊皮肤** + 自定义强调色/壁纸 · `420×820` & `900×820` 实测 **0 溢出 / 0 报错** |
| 质量与测试基线 | 严格 TypeScript（`noUnusedLocals` / `noUnusedParameters`）**0 报错** · 自动化核心回归单测 **24 / 24 通过** |

---

## 核心工作流程

<p align="center">
  <img src="docs/assets/workflow-zh.svg" alt="PrismSide 核心架构与端到端工作流" width="100%" />
</p>

### 三档网页操控护盾

| 操控模式 | 适用场景 | 执行策略 |
|---|---|---|
| **仅阅读对话** | 日常划词、总结网页、看视频、数学推导 | 仅读取当前页或 `@` 引用标签页，不执行任何页面点击或写入 |
| **写入前确认（默认）** | 填问卷、搜集资料、跨页操作、批量下载课件 | 只读观察自动推进；点击、填表、跳转、下载前一律弹出内联确认 / 选保存位置卡片 |
| **全权自主操控** | 信任站点上的多步连续自动化流程 | 自动执行多步读写（单次上限可调），但**仍硬拦截密码、银行卡、验证码与支付/删号按钮** |

> [!IMPORTANT]
> **关于智能下载与桌面目录的说明**：使用 `download_file` 下载文件时，PrismSide 会弹出内联「选择保存位置」卡片。单个文件可直接点 **「另存为…」** 直存桌面；批量文件建议点击 **「选择文件夹并下载」** 在桌面新建子文件夹（如 `桌面\课件`）一键写入——全程通过 `blob:` 管道绕开 IDM 接管弹窗。

---

## 怎么保证网页 Agent 与密钥安全？

浏览器扩展拥有较高页面权限，最怕误操作与密钥泄露。`PrismSide` 从底层设计了**六层本地安全防线**：

<p align="center">
  <img src="docs/assets/safety-zh.svg" alt="PrismSide 六层本地安全防线" width="100%" />
</p>

- **零后端与本地密钥隔离**：API Key 仅存于本机 `chrome.storage.local`（不进入浏览器云同步 `storage.sync`），且 Gemini 密钥通过官方 `x-goog-api-key` 请求头发送，不拼入 URL。
- **防配置导入劫持**：内置「脱敏导出」（自动清空所有 Key）；导入第三方共享配置时，若某厂商 `baseUrl` 被修改，系统会自动清空本地对应 Key，防止恶意配置诱导重定向窃取密钥。
- **按域名彻底隔离**：可在设置页「排除网站域名」中按行填写网银或内网域名，禁止注入任何悬浮栏与内容脚本。

---

## 快速安装

要求 Chromium 内核 **≥ 116**（Edge / Chrome 均原生支持侧边栏 API）。

### 方式一：直接下载 Release 预编译包（无需 Node.js）

1. 前往 [Releases 页面](https://github.com/tuzisyh/PrismSide/releases) 下载最新版的 **`prismside-v1.1.0-mv3.zip`** 并解压到本地固定文件夹。
2. 打开扩展管理页：Edge 访问 `edge://extensions/`，Chrome 访问 `chrome://extensions/`。
3. 开启 **开发者模式** → 点击 **加载已解压的扩展程序** → 选择解压后的文件夹。
4. 点击工具栏的 **PrismSide** 图标（或按 `Alt + K`）打开侧边栏，进入设置粘贴任意厂商 API Key（或直接选用本地 Ollama）即可使用。

### 方式二：从源码构建

```bash
git clone https://github.com/tuzisyh/PrismSide.git
cd PrismSide
pnpm install
pnpm run build
```

构建完成后，在浏览器扩展管理页加载项目生成的 `dist/` 目录即可。如需体验分屏实时划词演示，可运行 `pnpm run dev` 后访问 `/demo.html`。

---

## 快捷键与常用配置

### 默认快捷键

| 快捷键 | 功能 | 说明 |
|---|---|---|
| `Alt + K` | 打开 / 关闭侧边栏 | 可在 `chrome://extensions/shortcuts` 或 `edge://extensions/shortcuts` 自定义 |
| `Alt + S` | 一键总结当前网页 | 视频页自动优先提取字幕并生成带 `[MM:SS]` 时间轴的分段摘要 |
| `Alt + A` | 区域框选截图提问 | 拖拽框选网页公式、图表或 PDF 画面，自动裁剪后同步至侧边栏 |

### 常用设置速览

| 设置项 | 默认值 | 说明 |
|---|---|---|
| 整页操控默认模式 | `写入确认` | 可在顶部或设置页随时切为 `仅阅读` / `写入确认` / `全权操控` |
| 单次操控最大步数 | `8 步` | 可在 `2 ~ 16 步` 间调节，防止 Agent 陷入长循环 |
| 下载保存方式 | `每次选择` | 支持 `每次选择`（内联卡片）/ `固定目录` / `默认下载` 三档 |
| 默认关联当前网页正文 | `开启` | 也可随时点击输入框上方标签暂停关联，或输入 `@` 附加多标签页 |
| 划词悬浮栏 & 页内快答浮窗 | `开启` | 支持在原页直接查看快答并一键移入侧边栏继续追问 |
| 主题工坊 | `Pure Minimal` | 内置 10 套明暗预设，支持材质、圆角、字体、强调色与本地壁纸定制 |
| 阅读内容宽度 | `舒适居中 (680px)` | 支持 `紧凑 (560px)` / `舒适 (680px)` / `宽屏 (820px)` / `铺满` 四档实时调节 |
| 历史清理与台账 | `快查 3天 / 深聊 30天` | 借鉴 `settle-ledger`：两阶段回收站（保留 7 天）、归档缓冲 24h、置顶永清豁免、还原后 30 天反悔保护与 Dry-Run 预览 |
| 定时巡检任务 | `按需新建` | 支持每日 / 每小时 / 自定义间隔 / 单次定时抓取网页并生成桌面通知报告 |

### 权限用途透明表

| MV3 权限 | 用途 |
|---|---|
| `sidePanel` | 在浏览器右侧原生侧边栏承载主界面 |
| `activeTab` / `tabs` / `scripting` / `<all_urls>` | 读取当前页与 `@` 引用的多标签页正文、视频字幕，提供划词栏、框选截图及授权后的网页 Agent 操作 |
| `storage` / `unlimitedStorage` | 本地持久化厂商配置、历史对话、技能库与定时任务（纯本机存储） |
| `downloads` | 执行绕开 IDM 弹窗的 `blob:` 文件下载与「另存为…」保存流程 |
| `contextMenus` | 在网页右键菜单挂载常用技能快捷入口 |
| `alarms` / `notifications` | 驱动本地定时巡检任务并在报告生成后推送桌面通知 |

---

## 与同类浏览器 AI 侧边栏对比

| 维度 | 厂商官方单模型插件 | 云端账号订阅制聚合插件 | **PrismSide** |
|---|---|---|---|
| 模型厂商自由度 | 仅限单一自家模型 | 平台限定配额与模型池 | **12+ 厂商 + 无限自定义网关 + 本地 Ollama** |
| 计费与数据归属 | 绑官方账号 | 额外月付 + 经云端中转 | **BYOK 直连官方/本地免费，0 后端 0 遥测** |
| 离线 KaTeX 数学渲染 | 部分支持 / 依赖外网 | 部分支持 | **完整离线 KaTeX + DOM 文本节点防 XSS** |
| 视频字幕与时间轴跳转 | 视平台而定 | 部分支持 | **YouTube / Bilibili / HTML5 + `[MM:SS]` 直跳** |
| 多标签页 Agent 操控 | 极少支持 | 少量支持 | **20+ 跨页动作 + 三档护盾 + 高危硬拦截** |
| 绕开 IDM 选位置下载 | — | — | **支持（`blob:` 管道 + LMS 解包 + 内联保存卡片）** |
| 动作录制 & `SKILL.md` | — | 私有提示词库 | **支持动作录制 + 标准 `SKILL.md` 导入导出** |
| 后台定时网页巡检 | — | 需云端付费额度 | **本地 `chrome.alarms` 定时抓取与桌面提醒** |

> [!NOTE]
> 以上对比基于各类型浏览器 AI 侧边栏的常见产品形态整理，具体竞品功能可能随版本持续演进。

---

## 已知限制与路线图

**已知限制**
- **浏览器范围**：依赖 Manifest V3 `chrome.sidePanel` API，要求 Chrome / Edge 116+；Firefox 暂未适配。
- **系统内置页限制**：`chrome://`、`edge://` 及扩展商店等浏览器受保护页面无法注入内容脚本（仍可直接在侧边栏对话或 `@` 引用其他普通网页）。
- **裸桌面根目录批量写入限制**：Chromium / Edge 文件系统安全策略不允许批量直写裸「桌面」根目录——单文件请用「另存为…」直存桌面，批量请选桌面子文件夹。
- **超大文件策略**：单文件超过 120 MB 时为避免扩展内存占用过高，会自动切回浏览器原生下载通道。
- **本地 `file://` 文档**：需在扩展详情页手动打开「允许访问文件 URL」开关后方可读取。

**路线图**
- [x] 12+ 主流厂商原生流式协议、自定义网关与 Ollama 本地支持
- [x] 离线 KaTeX、左侧划词实时同步、`Alt+A` 框选截图与视频时间轴跳转
- [x] 20+ 动作多标签页 Agent、三档护盾与绕开 IDM 智能下载引擎
- [x] 动作录制转技能、标准 `SKILL.md` 市场/导入导出与 `chrome.alarms` 定时巡检
- [x] 六层安全加固、核心自动化单测与 `v1.0.0` 开源发布
- [x] `v1.1.0` 可调居中阅读宽度、提问自动精准定位、左侧极简提问目录导航条与类 `settle-ledger` 会话生命周期自动清理台账
- [ ] macOS / Linux 全链路真机回归验证
- [ ] Chrome Web Store / Edge Add-ons 商店上架打包
- [ ] 更多自动化工作流触发器与可插拔工具生态

---

## 更多文档与许可

- [PRIVACY.md](./PRIVACY.md)：隐私政策（中英双语）
- [DESIGN.md](./DESIGN.md)：窄侧栏视觉规范、色彩令牌、字体体系与组件约束
- [README_EN.md](./README_EN.md)：English Documentation
- 开源协议：[MIT License](./LICENSE)
