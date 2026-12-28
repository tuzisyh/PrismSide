<p align="center">
  <img src="public/icons/icon128.png" alt="PrismSide Icon" width="96" />
</p>

<p align="center">
  <a href="./README.md">中文</a> · <strong>English</strong>
</p>

# PrismSide

> **Bring every major LLM into your browser side panel — and connect reading, watching, operating, and downloading in one local-first workflow.**  
> No vendor lock-in, no proxy backend, no IDM popup hijacks — live selection sync, offline KaTeX math, recordable `SKILL.md` workflows, and hard-blocked high-risk actions.

Version **1.1.0** · Platform: Chrome / Edge 116+ (Manifest V3) · Storage: Local-only (0 backend / 0 telemetry) · License: MIT

---

## Live Interface Preview

<p align="center">
  <img src="docs/assets/screen-split-demo.png" alt="PrismSide split-screen live selection sync demo" width="100%" />
  <br />
  <sub>Highlight text on the left webpage → synced live into the PrismSide composer on the right, zero copy-paste</sub>
</p>

<table>
  <tr>
    <td align="center" width="33.3%">
      <img src="docs/assets/screen-katex.png" alt="Offline KaTeX math rendering" width="100%" />
      <br />
      <sub><b>Offline KaTeX Math Derivations</b></sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/assets/screen-theme-studio.png" alt="Theme Studio with 10 light and dark presets" width="100%" />
      <br />
      <sub><b>Theme Studio · 10 Presets &amp; Wallpapers</b></sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/assets/screen-settings.png" alt="3-tier Agent shield and IDM-free download settings" width="100%" />
      <br />
      <sub><b>Agent Shield &amp; IDM-Free Download Modes</b></sub>
    </td>
  </tr>
</table>

---

## At a Glance: Traditional AI Extensions vs. PrismSide

<p align="center">
  <img src="docs/assets/before-after-en.svg" alt="Traditional browser AI extensions vs PrismSide" width="100%" />
</p>

---

## What Makes PrismSide Different?

Most browser AI sidebars stop at **"lock you into one provider or a monthly wrapper subscription → text-only chat."** `PrismSide` takes a fundamentally different path across three dimensions:

1. **Switch Any Model Freely, Direct From Browser (0 Relay, 0 Subscription Lock-In)**  
   Ships with **12 built-in provider presets** (OpenAI, Anthropic Claude, Google Gemini, Moonshot Kimi, DeepSeek, Qwen, Zhipu GLM, Doubao, SiliconFlow, OpenRouter, xAI Grok, and local Ollama), implementing native **OpenAI-compatible / Anthropic / Gemini** SSE streaming plus unlimited custom gateways (OneAPI, NewAPI, vLLM, LM Studio). Auto-detects providers when you paste an API key, fetches live model lists, folds reasoning traces, and supports one-click **Retry with Another Model**.
2. **Beyond Chat: Full Read · Watch · Operate · Download Loop**  
   Highlighting text on any webpage syncs live to the side panel composer; press `Alt+A` to crop any chart, equation, or PDF region for multimodal vision Q&A; extract YouTube / Bilibili / HTML5 video transcripts with clickable **`[MM:SS]` seek pills**; reference multiple open tabs with `@`; run **20+ cross-tab Agent actions** and an **IDM-free `blob:` download engine** (auto-unwraps authenticated LMS / Moodle resource wrappers, saves single files straight to Desktop via Save As, or writes batches directly to any chosen local folder).
3. **Reusable Skills & Strict Local Privacy**  
   Record real webpage interactions into reusable **`SKILL.md`** packages (with curated marketplace + local/URL YAML import & export), and schedule recurring background web monitors via `chrome.alarms` with desktop notifications. Zero backend servers, zero telemetry — API keys never leave `chrome.storage.local`.

---

## Verified Engineering Baseline (v1.1.0)

| Dimension | Implemented & Verified |
|---|---|
| Providers & Protocols | **12 built-in providers** + unlimited custom gateways (OpenAI / Anthropic / Gemini native SSE) |
| Offline Math & Rich Output | Full offline **KaTeX** (0 external CDN fonts) + syntax-highlighted code + one-click TSV table copy |
| Reading & Turn Navigation | **4-tier adjustable centered measure** (560/680/820px/Full) + auto-jump on send + **minimal left turn-jump rail** |
| Conversation Lifecycle Ledger | Inspired by `settle-ledger`: **Pinned / Archived / Ephemeral / Iterative** routing + recycle bin + **30-day undo shield** + Dry-Run |
| Multi-Tab Web Agent | **20+ cross-tab read/act/highlight/download actions** · 3-tier permission shield |
| Smart Download Engine | Up to **25 files per batch (4-way concurrent unwrapping)** · `blob:` pipe bypasses IDM · live progress & abort |
| UI & Responsive Craft | **10 Theme Studio presets** + custom accent/wallpaper · verified at `420×820` & `900×820` (**0 overflow / 0 errors**) |
| Code Quality & Tests | Strict TypeScript (`noUnusedLocals` / `noUnusedParameters`) **0 errors** · **24 / 24** automated Vitest checks passing |

---

## Core Architecture & Workflow

<p align="center">
  <img src="docs/assets/workflow-en.svg" alt="PrismSide architecture and end-to-end workflow" width="100%" />
</p>

### 3-Tier Browser Control Shield

| Control Mode | Best For | Execution Policy |
|---|---|---|
| **Read-Only** | Daily reading, selection Q&A, video summaries, math derivations | Reads current or `@`-referenced tabs only; never clicks or mutates pages |
| **Confirm Writes (Default)** | Form filling, research workflows, batch courseware downloads | Read-only inspection flows automatically; clicks, typing, navigation, and downloads pause for inline approval |
| **Full Auto** | Trusted multi-step browser automation | Runs multi-step actions up to the configured step cap, while **still hard-blocking passwords, cards, OTPs, checkout, and account deletion** |

> [!IMPORTANT]
> **Smart Download & Desktop Tip**: When downloading files, PrismSide displays an inline **Download Destination Card**. For single files, click **Save As…** to save directly to your Desktop; for multi-file batches, click **Choose Folder & Download** and pick a Desktop subfolder (e.g. `Desktop/Slides`) — the in-memory `blob:` pipeline bypasses IDM hijack popups completely.

---

## How Does PrismSide Keep Agent Actions & Keys Safe?

Browser extensions operate with broad page capabilities, making accidental actions and credential leaks critical risks. `PrismSide` enforces a **6-layer local security net**:

<p align="center">
  <img src="docs/assets/safety-en.svg" alt="PrismSide 6-layer local security architecture" width="100%" />
</p>

- **Zero-Backend Local Key Isolation**: API keys are stored strictly in `chrome.storage.local` (never synced to `storage.sync`). Gemini requests authenticate via the official `x-goog-api-key` header instead of URL query strings.
- **Anti-Hijack Config Import**: Includes one-click **Sanitized Export** (strips all API keys). When importing shared configs, if a provider's `baseUrl` differs from your local endpoint, PrismSide automatically clears the local key so malicious configs cannot silently redirect credentials.
- **Per-Domain Exclusion List**: Blocklist banking or intranet domains line-by-line in Settings to disable all overlay and content-script injection.

---

## Quick Installation

Requires Chromium **116+** (Chrome or Edge with native `chrome.sidePanel` support).

### Option 1: Pre-Built Release Zip (No Node.js Needed)

1. Download **`prismside-v1.1.0-mv3.zip`** from the [Releases page](https://github.com/tuzisyh/PrismSide/releases) and extract it to a permanent folder.
2. Open `chrome://extensions/` (or `edge://extensions/`).
3. Enable **Developer mode** → click **Load unpacked** → select the extracted folder.
4. Click the **PrismSide** toolbar icon (or press `Alt + K`), open Settings, paste any API key (or pick local Ollama), and start browsing.

### Option 2: Build From Source

```bash
git clone https://github.com/tuzisyh/PrismSide.git
cd PrismSide
pnpm install
pnpm run build
```

Load the generated `dist/` folder as an unpacked extension. To try the interactive split-screen live selection demo locally, run `pnpm run dev` and open `/demo.html`.

---

## Shortcuts & Common Settings

### Default Shortcuts

| Shortcut | Action | Notes |
|---|---|---|
| `Alt + K` | Toggle PrismSide side panel | Customizable at `chrome://extensions/shortcuts` or `edge://extensions/shortcuts` |
| `Alt + S` | One-click page / video summary | On video pages, extracts subtitles and generates clickable `[MM:SS]` chapters |
| `Alt + A` | Crosshair region crop Q&A | Drag-select any formula, chart, or PDF region to send straight to vision models |

### Key Configuration Defaults

| Setting | Default | Description |
|---|---|---|
| Browser Control Mode | `Confirm Writes` | Switch anytime between `Read-Only` / `Confirm Writes` / `Full Auto` |
| Max Agent Steps | `8` | Configurable from `2` to `16` steps per turn |
| Download Save Mode | `Ask Every Time` | Choose `Ask Every Time` (inline card) / `Fixed Folder` / `Browser Default` |
| Auto-Attach Active Tab | `On` | Toggle off per message or attach multiple tabs via `@` |
| Selection Bar & Quick Card | `On` | Shadow DOM in-page answers with one-click handoff to the side panel |
| Theme Studio | `Pure Minimal` | 10 light/dark presets, surface material, corner radius, font, accent, and wallpaper |
| Content Reading Width | `Standard (680px)` | Adjustable centered measure (`Narrow` / `Standard` / `Wide` / `Full`) to prevent eye fatigue |
| Conversation Cleanup Ledger | `3d Quick / 30d Deep` | `settle-ledger`-inspired 2-stage recycle bin (7d), archive grace (24h), 30d anti-regret restore shield & Dry-Run |
| Scheduled Tasks | `On-Demand` | Daily, hourly, custom-interval, or one-shot web summaries with desktop notifications |

### Permissions Transparency

| MV3 Permission | Purpose |
|---|---|
| `sidePanel` | Renders PrismSide inside the native browser side panel |
| `activeTab` / `tabs` / `scripting` / `<all_urls>` | Reads active & `@`-referenced tabs, extracts video tracks, renders selection/crop UI, and executes user-authorized Agent actions |
| `storage` / `unlimitedStorage` | Persists providers, chat history, skills, and schedules locally on your machine |
| `downloads` | Executes IDM-free `blob:` downloads and native Save As dialogs |
| `contextMenus` | Exposes pinned skills in the webpage right-click menu |
| `alarms` / `notifications` | Runs local background scheduled tasks and notifies you when a report is ready |

---

## Comparison with Other Browser AI Sidebars

| Dimension | Single-Vendor Official Extensions | Cloud-Account Subscription Sidebars | **PrismSide** |
|---|---|---|---|
| Model Freedom | Locked to one vendor | Fixed vendor pool & quotas | **12+ providers + custom gateways + local Ollama** |
| Billing & Privacy | Vendor account required | Extra monthly fee + cloud proxy | **Direct BYOK / free local Ollama · 0 backend · 0 telemetry** |
| Offline KaTeX Math | Partial / CDN-dependent | Partial | **Full offline KaTeX + DOM text-node XSS defense** |
| Video Timeline Seek | Platform-specific | Partial | **YouTube / Bilibili / HTML5 + clickable `[MM:SS]` pills** |
| Multi-Tab Web Agent | Rare | Limited | **20+ cross-tab actions + 3-tier shield + hard blocks** |
| IDM-Free Smart Download | — | — | **Yes (`blob:` pipe + LMS unwrapping + destination card)** |
| Action Recorder & `SKILL.md` | — | Proprietary prompt store | **Live recorder + open `SKILL.md` import/export** |
| Scheduled Web Monitors | — | Cloud-billed credits | **Local `chrome.alarms` schedules + desktop alerts** |

> [!NOTE]
> Comparisons reflect general patterns across browser AI sidebar categories; individual products evolve rapidly.

---

## Known Limitations & Roadmap

**Known Limitations**
- **Browser Support**: Requires Chromium 116+ (`chrome.sidePanel`); Firefox is not yet supported.
- **Browser Internal Pages**: Protected pages (`chrome://`, `edge://`, extension stores) disallow content-script injection by browser security policy (you can still chat directly or `@`-reference regular tabs).
- **Bare Desktop Batch Writes**: Chromium's File System Access policy blocks batch directory writes to the bare `Desktop` root — use **Save As…** for single files to Desktop, or pick a Desktop subfolder for batches.
- **Very Large Files (> 120 MB)**: Automatically fall back to the browser's direct download pipeline to avoid excessive extension memory usage.
- **Local `file://` Documents**: Require manually enabling **Allow access to file URLs** on the extension details page.

**Roadmap**
- [x] 12+ built-in providers (OpenAI / Anthropic / Gemini native SSE), custom gateways & Ollama
- [x] Offline KaTeX, live selection sync, `Alt+A` region crop & clickable video timestamps
- [x] 20+ action multi-tab Agent, 3-tier shield & IDM-free download engine
- [x] Action recorder, open `SKILL.md` ecosystem & `chrome.alarms` scheduled tasks
- [x] 6-layer security hardening, core automated tests & `v1.0.0` open-source release
- [x] `v1.1.0` adjustable centered reading width, auto-jump on send, left turn-jump rail & `settle-ledger`-inspired conversation cleanup ledger
- [ ] Full macOS / Linux verification pass
- [ ] Chrome Web Store & Edge Add-ons packaging
- [ ] Additional local automation triggers and pluggable tool integrations

---

## Documentation & License

- [PRIVACY.md](./PRIVACY.md): Privacy Policy (Bilingual ZH / EN)
- [DESIGN.md](./DESIGN.md): Narrow-rail design tokens, typography, and Shadow DOM craft rules
- [README.md](./README.md): 中文文档
- License: [MIT License](./LICENSE)
