import type { AppSettings, PromptSkill } from '../shared/types';
import { renderSkillPrompt } from '../shared/skills';
import { getThemePreset } from '../shared/themes';

const HOST_ID = 'prismside-shadow-host';

const SHADOW_STYLES = `
  :host {
    all: initial;
    font-family: "DM Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
    color-scheme: light dark;
  }

  .ps-root {
    --ps-canvas: #fbfbfb;
    --ps-surface: #ffffff;
    --ps-subtle: #f3f3f3;
    --ps-tonal: #ebebeb;
    --ps-ink: #0b2833;
    --ps-ink-muted: #475d65;
    --ps-ink-subtle: #839297;
    --ps-primary: #252525;
    --ps-on-primary: #fbfbfb;
    --ps-accent: #0d6e6e;
    --ps-accent-tint: #dff0ef;
    --ps-hairline: #d7dbdd;
    --ps-hairline-soft: #eaeced;
    --ps-shadow: 0 10px 28px rgba(11, 40, 51, 0.14), 0 1px 3px rgba(11, 40, 51, 0.08);
    font-family: "DM Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
    font-size: 13px;
    line-height: 1.6;
    color: var(--ps-ink);
    caret-color: transparent;
  }

  .ps-root button {
    user-select: none;
    -webkit-user-select: none;
    caret-color: transparent;
  }

  .ps-root input,
  .ps-root textarea {
    user-select: text;
    -webkit-user-select: text;
    caret-color: auto;
  }

  .ps-root[data-theme="dark"] {
    --ps-canvas: #111618;
    --ps-surface: #182023;
    --ps-subtle: #1f2a2e;
    --ps-tonal: #273439;
    --ps-ink: #eaf1f2;
    --ps-ink-muted: #a2b5bc;
    --ps-ink-subtle: #6e838b;
    --ps-primary: #eaf1f2;
    --ps-on-primary: #111618;
    --ps-accent: #32b8c6;
    --ps-accent-tint: rgba(50, 184, 198, 0.16);
    --ps-hairline: #2d3c42;
    --ps-hairline-soft: #222e33;
    --ps-shadow: 0 12px 32px rgba(0, 0, 0, 0.45), 0 1px 4px rgba(0, 0, 0, 0.3);
  }

  /* Floating Selection Toolbar */
  .ps-sel-bar {
    position: fixed;
    z-index: 2147483645;
    display: none;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border-radius: 10px;
    background: var(--ps-surface);
    border: 1px solid var(--ps-hairline);
    box-shadow: var(--ps-shadow);
    user-select: none;
    animation: psFadeIn 130ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .ps-sel-bar.visible {
    display: flex;
  }

  .ps-sel-brand {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    background: var(--ps-accent-tint);
    color: var(--ps-accent);
    margin-right: 2px;
    flex-shrink: 0;
  }

  .ps-sel-btn {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--ps-ink);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    padding: 4px 8px;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
    transition: background 120ms ease, color 120ms ease;
  }

  .ps-sel-btn:hover {
    background: var(--ps-subtle);
    color: var(--ps-accent);
  }

  .ps-sel-divider {
    width: 1px;
    height: 16px;
    background: var(--ps-hairline-soft);
    margin: 0 2px;
  }

  /* Inline Quick Result Card */
  .ps-popover {
    position: fixed;
    z-index: 2147483646;
    display: none;
    flex-direction: column;
    width: 392px;
    max-width: calc(100vw - 24px);
    max-height: 470px;
    border-radius: 15px;
    background: var(--ps-surface);
    border: 1px solid var(--ps-hairline);
    box-shadow: var(--ps-shadow);
    overflow: hidden;
    animation: psFadeIn 160ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .ps-popover.visible {
    display: flex;
  }

  .ps-pop-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 12px;
    background: var(--ps-canvas);
    border-bottom: 1px solid var(--ps-hairline-soft);
    cursor: move;
    user-select: none;
  }

  .ps-pop-title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--ps-ink);
  }

  .ps-pop-badge {
    font-size: 11px;
    font-weight: 500;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--ps-accent-tint);
    color: var(--ps-accent);
  }

  .ps-pop-close {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--ps-ink-muted);
    cursor: pointer;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 15px;
  }

  .ps-pop-close:hover {
    background: var(--ps-tonal);
    color: var(--ps-ink);
  }

  .ps-pop-quote {
    padding: 7px 12px;
    font-size: 12px;
    color: var(--ps-ink-muted);
    background: var(--ps-subtle);
    border-bottom: 1px solid var(--ps-hairline-soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ps-pop-body {
    padding: 12px 14px;
    overflow-y: auto;
    font-size: 13.2px;
    line-height: 1.7;
    color: var(--ps-ink);
    word-break: break-word;
    min-height: 64px;
  }

  .ps-pop-body h3, .ps-pop-body h4 {
    margin: 8px 0 4px;
    font-size: 13.5px;
    font-weight: 600;
  }

  .ps-pop-body ul {
    margin: 4px 0;
    padding-left: 16px;
  }

  .ps-pop-body li {
    margin: 2px 0;
  }

  .ps-pop-body pre {
    margin: 6px 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--ps-subtle);
    font-family: ui-monospace, Consolas, monospace;
    font-size: 12px;
    overflow-x: auto;
    white-space: pre;
  }

  .ps-pop-followup {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    border-top: 1px solid var(--ps-hairline-soft);
    background: var(--ps-surface);
  }

  .ps-pop-followup input {
    flex: 1;
    min-width: 0;
    border: 1px solid var(--ps-hairline-soft);
    background: var(--ps-canvas);
    color: var(--ps-ink);
    font-family: inherit;
    font-size: 12px;
    padding: 5px 9px;
    border-radius: 8px;
    outline: none;
  }

  .ps-pop-followup input:focus {
    border-color: var(--ps-accent);
  }

  .ps-pop-error {
    color: #b42334;
    font-size: 12.5px;
  }

  .ps-pop-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    background: var(--ps-canvas);
    border-top: 1px solid var(--ps-hairline-soft);
  }

  .ps-pop-btn {
    appearance: none;
    border: 1px solid var(--ps-hairline);
    background: var(--ps-surface);
    color: var(--ps-ink);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    padding: 4px 10px;
    border-radius: 7px;
    cursor: pointer;
    transition: background 120ms ease;
  }

  .ps-pop-btn:hover {
    background: var(--ps-subtle);
  }

  .ps-pop-btn.primary {
    border-color: transparent;
    background: var(--ps-primary);
    color: var(--ps-on-primary);
  }

  /* Draggable Stealth Edge Dock (unobtrusive 6px sliver at rest, slides open smoothly on hover) */
  .ps-dock {
    position: fixed;
    right: 0;
    top: 58%;
    z-index: 2147483644;
    display: flex;
    align-items: center;
    flex-direction: row-reverse;
    gap: 6px;
    user-select: none;
    touch-action: none;
  }

  .ps-dock-pill {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 10px;
    height: 44px;
    border-radius: 10px 0 0 10px;
    background: var(--ps-surface);
    border: 1px solid var(--ps-hairline);
    border-right: none;
    box-shadow: -2px 4px 16px rgba(11, 40, 51, 0.14);
    cursor: grab;
    color: var(--ps-accent);
    opacity: 0.72;
    overflow: hidden;
    transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease, background 120ms ease;
  }

  .ps-dock-pill svg {
    opacity: 0;
    transform: scale(0.75);
    transition: opacity 150ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
    flex-shrink: 0;
  }

  .ps-dock-pill::before {
    content: '';
    position: absolute;
    left: 3px;
    width: 3px;
    height: 18px;
    border-radius: 99px;
    background: var(--ps-accent);
    opacity: 0.75;
    transition: opacity 140ms ease;
  }

  .ps-dock:hover .ps-dock-pill,
  .ps-dock.dragging .ps-dock-pill {
    width: 38px;
    opacity: 1;
    background: var(--ps-surface);
  }

  .ps-dock:hover .ps-dock-pill::before,
  .ps-dock.dragging .ps-dock-pill::before {
    opacity: 0;
  }

  .ps-dock:hover .ps-dock-pill svg,
  .ps-dock.dragging .ps-dock-pill svg {
    opacity: 1;
    transform: scale(1);
  }

  .ps-dock.dragging .ps-dock-pill {
    cursor: grabbing;
  }

  .ps-dock-menu {
    display: none;
    align-items: center;
    gap: 3px;
    padding: 4px;
    border-radius: 11px;
    background: var(--ps-surface);
    border: 1px solid var(--ps-hairline);
    box-shadow: var(--ps-shadow);
    animation: psFadeIn 140ms ease;
  }

  .ps-dock:hover .ps-dock-menu {
    display: flex;
  }

  .ps-dock.dragging .ps-dock-menu {
    display: none;
  }

  .ps-dock-action {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--ps-ink);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    padding: 5px 9px;
    border-radius: 7px;
    cursor: pointer;
    white-space: nowrap;
    transition: background 120ms ease, color 120ms ease;
  }

  .ps-dock-action:hover {
    background: var(--ps-subtle);
    color: var(--ps-accent);
  }

  @keyframes psFadeIn {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }
`;

const PRISM_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 21 19 3 19 12 3"/><line x1="12" y1="3" x2="12" y2="14"/><line x1="12" y1="14" x2="3" y2="19"/><line x1="12" y1="14" x2="21" y2="19"/></svg>`;

export class PrismSideOverlay {
  private host: HTMLDivElement | null = null;
  private root: HTMLDivElement | null = null;
  private selBar: HTMLDivElement | null = null;
  private popover: HTMLDivElement | null = null;
  private dock: HTMLDivElement | null = null;

  private settings: AppSettings;
  private skills: PromptSkill[];
  private currentSelection = '';
  private currentSelectionRect: DOMRect | null = null;
  private activePort: chrome.runtime.Port | null = null;
  private activeRequestId: string | null = null;
  private lastInlinePrompt = '';
  private lastInlineResult = '';
  private lastInlineSkillName = '';
  private lastInlineModelLabel = '';
  private hiddenForPage = false;
  private lastSyncedSelection = '';
  private selectionSyncTimer: number | null = null;
  private eventsAbort: AbortController | null = null;
  private onTriggerRegionSelect?: () => void;

  constructor(settings: AppSettings, skills: PromptSkill[], onTriggerRegionSelect?: () => void) {
    this.settings = settings;
    this.skills = skills;
    this.onTriggerRegionSelect = onTriggerRegionSelect;
  }

  private isExcludedDomain(): boolean {
    const host = window.location.hostname.toLowerCase();
    return this.settings.excludedDomains.some((d) => {
      const clean = d.trim().toLowerCase();
      return clean && (host === clean || host.endsWith(`.${clean}`));
    });
  }

  private isRuntimeAlive(): boolean {
    const alive = typeof chrome !== 'undefined' && Boolean(chrome?.runtime?.id);
    if (!alive) {
      this.destroy();
    }
    return alive;
  }

  destroy(): void {
    this.eventsAbort?.abort();
    this.eventsAbort = null;
    if (this.selectionSyncTimer !== null) {
      window.clearTimeout(this.selectionSyncTimer);
      this.selectionSyncTimer = null;
    }
    this.abortInlineStream();
  }

  private applyThemeTokens(): void {
    if (!this.root) return;
    const preset = getThemePreset(this.settings.appearance?.presetId);
    const t = preset.tokens;
    const rawCustom = this.settings.appearance?.customAccent?.trim() || '';
    const accent = /^#[0-9a-f]{3,6}$/i.test(rawCustom) ? rawCustom : t.accent;
    // Compute readable foreground on primary accent button (supports light cyan/amber accents cleanly)
    let onPrimary = '#ffffff';
    const fullHex = accent.length === 4
      ? `${accent[1]}${accent[1]}${accent[2]}${accent[2]}${accent[3]}${accent[3]}`
      : accent.slice(1);
    if (/^[0-9a-f]{6}$/i.test(fullHex)) {
      const r = parseInt(fullHex.slice(0, 2), 16) / 255;
      const g = parseInt(fullHex.slice(2, 4), 16) / 255;
      const b = parseInt(fullHex.slice(4, 6), 16) / 255;
      const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      if (lum > 0.42) onPrimary = '#111618';
    }
    this.root.dataset.theme = preset.mode;
    this.root.style.setProperty('--ps-canvas', t.canvas);
    this.root.style.setProperty('--ps-surface', t.surface);
    this.root.style.setProperty('--ps-subtle', t.surfaceSubtle);
    this.root.style.setProperty('--ps-tonal', t.surfaceTonal);
    this.root.style.setProperty('--ps-ink', t.ink);
    this.root.style.setProperty('--ps-ink-muted', t.inkMuted);
    this.root.style.setProperty('--ps-ink-subtle', t.inkSubtle);
    this.root.style.setProperty('--ps-primary', accent);
    this.root.style.setProperty('--ps-on-primary', onPrimary);
    this.root.style.setProperty('--ps-accent', accent);
    this.root.style.setProperty('--ps-accent-tint', t.accentTint);
    this.root.style.setProperty('--ps-hairline', t.hairline);
    this.root.style.setProperty('--ps-hairline-soft', t.hairlineSoft);
  }

  mount(): void {
    // Only mount floating overlays in top-level browsing frames (never inside tiny ad/embed iframes)
    if (window !== window.top) return;
    if (!document.body) return;
    // Remove any orphaned shadow host left behind after extension reload so fresh listeners mount cleanly
    document.getElementById(HOST_ID)?.remove();
    this.eventsAbort?.abort();
    this.eventsAbort = new AbortController();

    this.host = document.createElement('div');
    this.host.id = HOST_ID;
    const shadow = this.host.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_STYLES;
    shadow.appendChild(styleEl);

    this.root = document.createElement('div');
    this.root.className = 'ps-root';
    this.applyThemeTokens();
    shadow.appendChild(this.root);

    this.buildSelectionBar();
    this.buildPopover();
    this.buildDock();

    document.documentElement.appendChild(this.host);
    this.applyVisibility();
    this.bindEvents();
  }

  updateConfig(settings: AppSettings, skills: PromptSkill[]): void {
    this.settings = settings;
    this.skills = skills;
    this.applyThemeTokens();
    this.renderSelectionButtons();
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const excluded = this.isExcludedDomain() || this.hiddenForPage;
    if (this.dock) {
      this.dock.style.display =
        !excluded && this.settings.enableFloatingBall ? 'flex' : 'none';
    }
    if (excluded) {
      this.hideSelectionBar();
    }
  }

  private buildSelectionBar(): void {
    if (!this.root) return;
    this.selBar = document.createElement('div');
    this.selBar.className = 'ps-sel-bar';
    this.root.appendChild(this.selBar);
    this.renderSelectionButtons();
  }

  private renderSelectionButtons(): void {
    if (!this.selBar) return;
    this.selBar.innerHTML = '';

    const brand = document.createElement('span');
    brand.className = 'ps-sel-brand';
    brand.innerHTML = PRISM_SVG;
    brand.title = 'PrismSide 划词助手';
    this.selBar.appendChild(brand);

    const barSkills = this.skills.filter((s) => s.showInSelectionBar).slice(0, 5);
    for (const skill of barSkills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ps-sel-btn';
      btn.textContent = skill.name.replace(/^划词/, '');
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.handleSelectionSkill(skill);
      });
      this.selBar.appendChild(btn);
    }

    const divider = document.createElement('span');
    divider.className = 'ps-sel-divider';
    this.selBar.appendChild(divider);

    const askBtn = document.createElement('button');
    askBtn.type = 'button';
    askBtn.className = 'ps-sel-btn';
    askBtn.textContent = '侧栏追问';
    askBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    askBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const text = this.currentSelection;
      this.hideSelectionBar();
      this.sendToSidePanel({
        type: 'ask_selection',
        selectedText: text,
        pageTitle: document.title,
        pageUrl: window.location.href,
        autoSend: false,
      });
    });
    this.selBar.appendChild(askBtn);
  }

  private buildPopover(): void {
    if (!this.root) return;
    this.popover = document.createElement('div');
    this.popover.className = 'ps-popover';
    this.popover.innerHTML = `
      <div class="ps-pop-header">
        <div class="ps-pop-title">
          <span style="color:var(--ps-accent);display:inline-flex">${PRISM_SVG}</span>
          <span class="ps-pop-skill-name">划词助手</span>
          <span class="ps-pop-badge">PrismSide</span>
        </div>
        <button type="button" class="ps-pop-close" title="关闭">×</button>
      </div>
      <div class="ps-pop-quote"></div>
      <div class="ps-pop-body">正在思考…</div>
      <form class="ps-pop-followup">
        <input type="text" class="ps-pop-followup-input" placeholder="针对此结果原地追问，回车发送…" />
        <button type="submit" class="ps-pop-btn">追问</button>
      </form>
      <div class="ps-pop-footer">
        <div style="display:flex;gap:6px">
          <button type="button" class="ps-pop-btn ps-pop-copy">复制结果</button>
          <button type="button" class="ps-pop-btn ps-pop-stop" style="display:none">停止</button>
        </div>
        <button type="button" class="ps-pop-btn primary ps-pop-continue">移入侧栏继续聊</button>
      </div>
    `;

    this.popover.querySelector('.ps-pop-followup')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inputEl = this.popover?.querySelector<HTMLInputElement>('.ps-pop-followup-input');
      const q = inputEl?.value.trim();
      if (!q) return;
      if (inputEl) inputEl.value = '';
      const followPrompt = [
        `前情引用：\n「${this.currentSelection.slice(0, 1800)}」`,
        this.lastInlineResult ? `上一次回答摘要：\n${this.lastInlineResult.slice(0, 1800)}` : '',
        `用户追问：${q}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      this.openInlinePopover(`追问 · ${q.slice(0, 12)}`, followPrompt, this.currentSelection);
    });

    this.popover.querySelector('.ps-pop-close')?.addEventListener('click', () => {
      this.closePopover();
    });

    this.popover.querySelector('.ps-pop-copy')?.addEventListener('click', async () => {
      const btn = this.popover?.querySelector<HTMLButtonElement>('.ps-pop-copy');
      if (!this.lastInlineResult) return;
      try {
        await navigator.clipboard.writeText(this.lastInlineResult);
        if (btn) {
          btn.textContent = '已复制';
          setTimeout(() => {
            btn.textContent = '复制结果';
          }, 1500);
        }
      } catch {
        // clipboard fallback ignored
      }
    });

    this.popover.querySelector('.ps-pop-stop')?.addEventListener('click', () => {
      this.abortInlineStream();
    });

    this.popover.querySelector('.ps-pop-continue')?.addEventListener('click', () => {
      const prompt = this.lastInlinePrompt;
      const reply = this.lastInlineResult;
      const modelLabel = this.lastInlineModelLabel;
      const selectedText = this.currentSelection;
      this.closePopover();
      // Transfer existing Q+A directly to Side Panel without re-querying the LLM (saves tokens & time)
      this.sendToSidePanel(
        reply.trim()
          ? {
              type: 'handoff_qa',
              prompt,
              assistantReply: reply,
              modelLabel,
              skillName: this.lastInlineSkillName,
              selectedText,
              pageTitle: document.title,
              pageUrl: window.location.href,
            }
          : {
              type: 'prompt',
              prompt,
              skillName: this.lastInlineSkillName,
              selectedText,
              pageTitle: document.title,
              pageUrl: window.location.href,
              autoSend: true,
            },
      );
    });

    // Enable drag by header
    const header = this.popover.querySelector<HTMLElement>('.ps-pop-header');
    if (header) {
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      header.addEventListener('mousedown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragging = true;
        const rect = this.popover!.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
      });

      const sig = this.eventsAbort?.signal;
      window.addEventListener(
        'mousemove',
        (e) => {
          if (!dragging || !this.popover) return;
          const nx = Math.max(8, Math.min(window.innerWidth - 120, origLeft + (e.clientX - startX)));
          const ny = Math.max(8, Math.min(window.innerHeight - 60, origTop + (e.clientY - startY)));
          this.popover.style.left = `${nx}px`;
          this.popover.style.top = `${ny}px`;
        },
        { signal: sig },
      );

      window.addEventListener(
        'mouseup',
        () => {
          dragging = false;
        },
        { signal: sig },
      );
    }

    this.root.appendChild(this.popover);
  }

  private buildDock(): void {
    if (!this.root) return;
    this.dock = document.createElement('div');
    this.dock.className = 'ps-dock';

    // Restore persisted vertical position
    try {
      const savedTop = Number(localStorage.getItem('prismside_dock_top_pct'));
      if (Number.isFinite(savedTop) && savedTop >= 10 && savedTop <= 88) {
        this.dock.style.top = `${savedTop}%`;
      }
    } catch {
      // ignore storage restrictions
    }

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'ps-dock-pill';
    pill.title = '打开 PrismSide 侧边栏 (Alt+K) · 可上下拖动位置';
    pill.innerHTML = PRISM_SVG;

    let dragging = false;
    let moved = false;
    let startY = 0;
    let startTopPx = 0;

    pill.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.dock) return;
      dragging = true;
      moved = false;
      startY = e.clientY;
      startTopPx = this.dock.getBoundingClientRect().top;
    });

    const dockSig = this.eventsAbort?.signal;
    window.addEventListener(
      'mousemove',
      (e) => {
        if (!dragging || !this.dock) return;
        const dy = e.clientY - startY;
        if (Math.abs(dy) > 4) {
          moved = true;
          this.dock.classList.add('dragging');
        }
        if (!moved) return;
        const nextTopPx = Math.max(
          window.innerHeight * 0.1,
          Math.min(window.innerHeight * 0.88, startTopPx + dy),
        );
        const pct = Math.round((nextTopPx / Math.max(1, window.innerHeight)) * 100);
        this.dock.style.top = `${pct}%`;
      },
      { signal: dockSig },
    );

    window.addEventListener(
      'mouseup',
      () => {
        if (!dragging || !this.dock) return;
        dragging = false;
        this.dock.classList.remove('dragging');
        if (moved) {
          const pct = parseFloat(this.dock.style.top);
          if (Number.isFinite(pct)) {
            try {
              localStorage.setItem('prismside_dock_top_pct', String(pct));
            } catch {
              // ignore
            }
          }
        }
      },
      { signal: dockSig },
    );

    pill.addEventListener('click', () => {
      if (moved) {
        moved = false;
        return;
      }
      this.sendToSidePanel({
        type: 'open_only',
        pageTitle: document.title,
        pageUrl: window.location.href,
      });
    });

    const menu = document.createElement('div');
    menu.className = 'ps-dock-menu';

    const cropBtn = document.createElement('button');
    cropBtn.type = 'button';
    cropBtn.className = 'ps-dock-action';
    cropBtn.textContent = '框选提问';
    cropBtn.title = '框选左侧网页区域，同步到右侧侧栏直接提问';
    cropBtn.addEventListener('click', () => {
      this.onTriggerRegionSelect?.();
    });

    const summarizeBtn = document.createElement('button');
    summarizeBtn.type = 'button';
    summarizeBtn.className = 'ps-dock-action';
    summarizeBtn.textContent = '总结本页';
    summarizeBtn.addEventListener('click', () => {
      this.sendToSidePanel({
        type: 'summarize',
        pageTitle: document.title,
        pageUrl: window.location.href,
        autoSend: true,
      });
    });

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'ps-dock-action';
    openBtn.textContent = '打开侧栏';
    openBtn.addEventListener('click', () => {
      this.sendToSidePanel({
        type: 'open_only',
        pageTitle: document.title,
        pageUrl: window.location.href,
      });
    });

    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'ps-dock-action';
    hideBtn.textContent = '隐藏';
    hideBtn.title = '本次浏览暂时隐藏悬浮条';
    hideBtn.addEventListener('click', () => {
      this.hiddenForPage = true;
      this.applyVisibility();
    });

    menu.appendChild(cropBtn);
    menu.appendChild(summarizeBtn);
    menu.appendChild(openBtn);
    menu.appendChild(hideBtn);

    this.dock.appendChild(pill);
    this.dock.appendChild(menu);
    this.root.appendChild(this.dock);
  }

  private emitLiveSelectionSync(text: string): void {
    if (!this.isRuntimeAlive()) return;
    const cleaned = text.trim().slice(0, 4000);
    if (cleaned.length < 2 || cleaned === this.lastSyncedSelection) return;
    this.lastSyncedSelection = cleaned;
    try {
      chrome.runtime
        .sendMessage({
          type: 'LIVE_SELECTION_CHANGED',
          text: cleaned,
          pageTitle: document.title || window.location.hostname,
          pageUrl: window.location.href,
        })
        ?.catch?.(() => {});
    } catch {
      // ignore if extension context invalidated
    }
  }

  private bindEvents(): void {
    const sig = this.eventsAbort?.signal;
    // Live-sync text selections (mouse drag, double-click, keyboard shift-arrows) straight to Side Panel!
    document.addEventListener(
      'selectionchange',
      () => {
        if (!this.isRuntimeAlive() || this.isExcludedDomain()) return;
        if (this.selectionSyncTimer !== null) {
          window.clearTimeout(this.selectionSyncTimer);
        }
        this.selectionSyncTimer = window.setTimeout(() => {
          this.selectionSyncTimer = null;
          if (!this.isRuntimeAlive()) return;
          const activeEl = document.activeElement;
          if (activeEl instanceof HTMLInputElement && activeEl.type === 'password') return;
          const sel = window.getSelection();
          const text = sel?.toString().trim() || '';
          if (text.length >= 2) {
            this.emitLiveSelectionSync(text);
          }
        }, 150);
      },
      { signal: sig },
    );

    document.addEventListener(
      'mouseup',
      (e) => {
        if (!this.isRuntimeAlive()) return;
        if (this.host && e.composedPath().includes(this.host)) return;
        if (this.isExcludedDomain()) return;

        window.setTimeout(() => {
          if (!this.isRuntimeAlive()) return;
          const sel = window.getSelection();
          const text = sel?.toString().trim() || '';
          const activeEl = document.activeElement;
          if (activeEl instanceof HTMLInputElement && activeEl.type === 'password') {
            this.hideSelectionBar();
            return;
          }

          if (!sel || text.length < 2 || sel.rangeCount === 0) {
            this.hideSelectionBar();
            return;
          }

          // Always sync highlighted text to the open Side Panel immediately
          this.emitLiveSelectionSync(text);

          if (!this.settings.enableSelectionToolbar || this.hiddenForPage) {
            return;
          }

          const rect = sel.getRangeAt(0).getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) {
            this.hideSelectionBar();
            return;
          }

          this.currentSelection = text.slice(0, 4000);
          this.currentSelectionRect = rect;
          this.showSelectionBar(rect);
        }, 15);
      },
      { signal: sig },
    );

    document.addEventListener(
      'mousedown',
      (e) => {
        if (!this.isRuntimeAlive()) return;
        if (this.host && e.composedPath().includes(this.host)) return;
        this.hideSelectionBar();
      },
      { signal: sig },
    );

    document.addEventListener(
      'keydown',
      (e) => {
        if (!this.isRuntimeAlive()) return;
        if (e.key === 'Escape') {
          this.hideSelectionBar();
          this.closePopover();
        }
      },
      { signal: sig },
    );
  }

  private showSelectionBar(rect: DOMRect): void {
    if (!this.selBar) return;
    this.selBar.classList.add('visible');
    const barW = this.selBar.offsetWidth || 260;
    const barH = this.selBar.offsetHeight || 34;

    const left = Math.max(
      10,
      Math.min(window.innerWidth - barW - 10, rect.left + rect.width / 2 - barW / 2),
    );
    const preferTop = rect.top - barH - 8;
    const top = preferTop > 8 ? preferTop : Math.min(window.innerHeight - barH - 10, rect.bottom + 8);

    this.selBar.style.left = `${Math.round(left)}px`;
    this.selBar.style.top = `${Math.round(top)}px`;
  }

  private hideSelectionBar(): void {
    this.selBar?.classList.remove('visible');
  }

  private handleSelectionSkill(skill: PromptSkill): void {
    const selectedText = this.currentSelection;
    const prompt = renderSkillPrompt(skill.prompt, {
      selection: selectedText,
      pageTitle: document.title,
      pageUrl: window.location.href,
    });
    this.hideSelectionBar();

    if (!this.settings.inlineQuickPopover) {
      this.sendToSidePanel({
        type: 'prompt',
        prompt,
        skillId: skill.id,
        skillName: skill.name,
        selectedText,
        pageTitle: document.title,
        pageUrl: window.location.href,
        autoSend: true,
      });
      return;
    }

    this.openInlinePopover(skill.name, prompt, selectedText);
  }

  private openInlinePopover(skillName: string, prompt: string, selectedText: string): void {
    if (!this.popover) return;
    this.abortInlineStream();

    this.lastInlinePrompt = prompt;
    this.lastInlineResult = '';
    this.lastInlineSkillName = skillName;

    const titleEl = this.popover.querySelector('.ps-pop-skill-name');
    const quoteEl = this.popover.querySelector('.ps-pop-quote');
    const bodyEl = this.popover.querySelector('.ps-pop-body');
    const stopBtn = this.popover.querySelector<HTMLButtonElement>('.ps-pop-stop');

    if (titleEl) titleEl.textContent = skillName;
    if (quoteEl) quoteEl.textContent = `「${selectedText.slice(0, 120)}${selectedText.length > 120 ? '…' : ''}」`;
    if (bodyEl) {
      bodyEl.classList.remove('ps-pop-error');
      bodyEl.textContent = '正在连接模型…';
    }
    if (stopBtn) stopBtn.style.display = 'inline-flex';

    const rect = this.currentSelectionRect;
    const popW = 380;
    const left = rect
      ? Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left))
      : Math.max(12, window.innerWidth - popW - 24);
    const top = rect
      ? Math.max(12, Math.min(window.innerHeight - 320, rect.bottom + 10))
      : 80;

    this.popover.style.left = `${Math.round(left)}px`;
    this.popover.style.top = `${Math.round(top)}px`;
    this.popover.classList.add('visible');

    // Stream response from background service worker so host CORS never blocks it
    if (!this.isRuntimeAlive()) {
      if (bodyEl) {
        bodyEl.classList.add('ps-pop-error');
        bodyEl.textContent = '扩展刚刚重新加载，请刷新当前网页后再使用划词快答。';
      }
      if (stopBtn) stopBtn.style.display = 'none';
      return;
    }
    try {
      const requestId = `inline_${Date.now().toString(36)}`;
      this.activeRequestId = requestId;
      const port = chrome.runtime.connect({ name: 'prismside-inline-stream' });
      this.activePort = port;

      port.onMessage.addListener((msg) => {
        if (msg.requestId !== this.activeRequestId || !bodyEl) return;
        if (msg.type === 'meta' && msg.modelLabel) {
          this.lastInlineModelLabel = msg.modelLabel;
          const badge = this.popover?.querySelector('.ps-pop-badge');
          if (badge) badge.textContent = msg.modelLabel;
        } else if (msg.type === 'token') {
          if (!this.lastInlineResult) bodyEl.innerHTML = '';
          this.lastInlineResult += msg.delta;
          bodyEl.innerHTML = this.renderSimpleInlineHtml(this.lastInlineResult);
          bodyEl.scrollTop = bodyEl.scrollHeight;
        } else if (msg.type === 'done') {
          if (stopBtn) stopBtn.style.display = 'none';
          if (!this.lastInlineResult) bodyEl.textContent = '（模型未返回内容）';
          try {
            port.disconnect();
          } catch {}
          this.activePort = null;
        } else if (msg.type === 'error') {
          if (stopBtn) stopBtn.style.display = 'none';
          bodyEl.classList.add('ps-pop-error');
          bodyEl.textContent = msg.error || '请求失败，请在侧边栏设置中检查模型 API Key。';
          try {
            port.disconnect();
          } catch {}
          this.activePort = null;
        }
      });

      port.onDisconnect.addListener(() => {
        if (stopBtn) stopBtn.style.display = 'none';
        this.activePort = null;
      });

      port.postMessage({
        type: 'INLINE_LLM_REQUEST',
        requestId,
        prompt,
        selectedText,
        pageTitle: document.title,
        pageUrl: window.location.href,
      });
    } catch (err) {
      if (bodyEl) {
        bodyEl.classList.add('ps-pop-error');
        bodyEl.textContent = `无法连接扩展后台：${err instanceof Error ? err.message : String(err)}`;
      }
      if (stopBtn) stopBtn.style.display = 'none';
    }
  }

  private abortInlineStream(): void {
    if (this.activePort && this.activeRequestId) {
      try {
        this.activePort.postMessage({
          type: 'INLINE_LLM_ABORT',
          requestId: this.activeRequestId,
        });
        this.activePort.disconnect();
      } catch {
        // ignore
      }
    }
    this.activePort = null;
    this.activeRequestId = null;
  }

  private closePopover(): void {
    this.abortInlineStream();
    this.popover?.classList.remove('visible');
  }

  private renderSimpleInlineHtml(raw: string): string {
    const escaped = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Protect fenced code blocks first
    const blocks: string[] = [];
    let text = escaped.replace(/```[\w-]*\n?([\s\S]*?)```/g, (_m, code: string) => {
      const idx = blocks.length;
      blocks.push(`<pre><code>${code.trim()}</code></pre>`);
      return `@@CODE_${idx}@@`;
    });

    const lines = text.split(/\r?\n/);
    const out: string[] = [];
    let inList = false;

    const formatInline = (s: string) => {
      const inlineCodes: string[] = [];
      let protectedStr = s.replace(/`([^`\n]+)`/g, (_m, code: string) => {
        const idx = inlineCodes.length;
        inlineCodes.push(
          `<code style="font-family:monospace;padding:1px 4px;border-radius:4px;background:var(--ps-subtle)">${code}</code>`,
        );
        return `@@INL_${idx}@@`;
      });
      protectedStr = protectedStr
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
      inlineCodes.forEach((c, i) => {
        protectedStr = protectedStr.replace(`@@INL_${i}@@`, () => c);
      });
      return protectedStr;
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (/^@@CODE_\d+@@$/.test(trimmed)) {
        if (inList) {
          out.push('</ul>');
          inList = false;
        }
        out.push(trimmed);
        continue;
      }
      const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (heading) {
        if (inList) {
          out.push('</ul>');
          inList = false;
        }
        out.push(`<h4>${formatInline(heading[2])}</h4>`);
        continue;
      }
      const listMatch = /^(?:[-*•]|\d+\.)\s+(.+)$/.exec(trimmed);
      if (listMatch) {
        if (!inList) {
          out.push('<ul>');
          inList = true;
        }
        out.push(`<li>${formatInline(listMatch[1])}</li>`);
        continue;
      }
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      if (!trimmed) {
        out.push('<div style="height:6px"></div>');
      } else {
        out.push(`<div>${formatInline(line)}</div>`);
      }
    }
    if (inList) out.push('</ul>');

    let html = out.join('');
    blocks.forEach((b, i) => {
      html = html.replace(`@@CODE_${i}@@`, () => b);
    });
    return html;
  }

  private sendToSidePanel(payload: {
    type: 'prompt' | 'summarize' | 'ask_selection' | 'handoff_qa' | 'open_only';
    prompt?: string;
    assistantReply?: string;
    modelLabel?: string;
    skillId?: string;
    skillName?: string;
    selectedText?: string;
    pageUrl?: string;
    pageTitle?: string;
    autoSend?: boolean;
  }): void {
    if (!this.isRuntimeAlive()) return;
    try {
      chrome.runtime
        .sendMessage({
          type: 'OPEN_SIDEPANEL_REQUEST',
          payload,
        })
        ?.catch?.(() => {});
    } catch {
      // ignore if extension reloaded
    }
  }
}
