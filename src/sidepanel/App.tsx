import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  BookmarkPlus,
  Bot,
  Check,
  CircleDot,
  Clock,
  Crop,
  Download,
  FileCode2,
  FileText,
  FolderDown,
  FolderOpen,
  Globe,
  Layers,
  Mic,
  MicOff,
  MoreHorizontal,
  Palette,
  PlayCircle,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sigma,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  describeAgentAction,
  extractHybridAgentAction,
  formatSnapshotForPrompt,
  formatTabsOverview,
  HYBRID_AGENT_INSTRUCTIONS,
  isMutatingAgentAction,
  PROMPT_INJECTION_GUARD,
  stripPartialActionBlockForDisplay,
} from '../shared/agentProtocol';
import {
  DEFAULT_CONVERSATION_LEDGER_STATS,
  executeConversationSweep,
  moveConversationToTrash,
  restoreConversationFromTrash,
} from '../shared/conversationLedger';
import { streamChat, type LlmInputMessage } from '../shared/llmClient';
import { exportConversationToMarkdown } from '../shared/markdown';
import { DEFAULT_PROVIDERS } from '../shared/providers';
import { DEFAULT_SKILLS, renderSkillPrompt } from '../shared/skills';
import { applyThemeToDocument, getThemePreset } from '../shared/themes';
import { formatTimestamp } from '../shared/videoTranscript';
import {
  DEFAULT_SETTINGS,
  loadConversationLedgerStats,
  loadConversations,
  loadConversationTrash,
  loadProviders,
  loadScheduledTasks,
  loadSettings,
  loadSkills,
  saveConversationLedgerStats,
  saveConversations,
  saveConversationTrash,
  saveProviders,
  saveScheduledTasks,
  saveSettings,
  saveSkills,
} from '../shared/storage';
import type {
  AgentAction,
  AgentStepRecord,
  AppSettings,
  AttachedPageRef,
  BrowserControlMode,
  ChatFileAttachment,
  ChatImage,
  ChatMessage,
  Conversation,
  ConversationLedgerStats,
  ConversationTrashEntry,
  LiveSelectionState,
  PageContext,
  PageSnapshot,
  PendingActionPayload,
  PromptSkill,
  ProviderConfig,
  RecordedAction,
  RuntimeMessage,
  ScheduledTask,
  TabBrief,
  TabPermissionState,
} from '../shared/types';
import {
  captureVisibleTabScreenshot,
  consumePendingSidePanelAction,
  cropImageDataUrl,
  fetchActiveTabContext,
  fetchActiveTabPermissionState,
  fetchTabContextById,
  getAgentDomSnapshot,
  insertTextIntoActiveTab,
  isExtensionRuntime,
  listOpenTabs,
  notifySchedulesUpdated,
  notifySettingsUpdated,
  notifySkillsUpdated,
  openExtensionPermissionPage,
  requestSiteAccessPermission,
  runMultiTabAgentAction,
  runScheduledTaskNow,
  seekActiveTabVideo,
  setAgentBanner,
  setRecordingActive,
  startRegionSelectOnActiveTab,
} from './bridge';
import {
  authorizeSavedDirectory,
  executeIdmFreeDownloadAction,
  getGrantedSavedDirectoryHandle,
  getSavedDownloadDirInfo,
  MAX_BATCH_DOWNLOAD_ITEMS,
  pickLocalDownloadDirectory,
  summarizeDownloadAction,
  type DownloadSaveOptions,
} from './localSave';
import { HistoryDrawer } from './components/HistoryDrawer';
import { MessageItem } from './components/MessageItem';
import { ModelPicker } from './components/ModelPicker';
import { RadialPaletteMenu } from './components/RadialPaletteMenu';
import { SelectionSyncCard } from './components/SelectionSyncCard';
import { SettingsView } from './components/SettingsView';
import { SkillsView } from './components/SkillsView';
import { ThemeStudioModal } from './components/ThemeStudioModal';
import { TurnNavigator, type TurnNavItem } from './components/TurnNavigator';

const PrismBrandIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path d="M12 2.5L21 18.8H12V2.5Z" fill="currentColor" fillOpacity="0.88" />
    <path d="M12 2.5L3 18.8H12V2.5Z" fill="currentColor" fillOpacity="0.34" />
    <path d="M12 13.6L21 18.8H3L12 13.6Z" fill="currentColor" fillOpacity="0.55" />
  </svg>
);

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function safeHostnameLabel(rawOrigin?: string, fallbackUrl?: string): string {
  if (rawOrigin && rawOrigin !== 'null' && /^https?:\/\//i.test(rawOrigin)) {
    try {
      return new URL(rawOrigin).hostname;
    } catch {
      // fall through
    }
  }
  if (fallbackUrl && /^file:\/\//i.test(fallbackUrl)) {
    return '本地文件 (file://)';
  }
  return '此网站';
}

const TEXT_UPLOAD_EXT_RE =
  /\.(txt|md|markdown|csv|tsv|json|js|jsx|ts|tsx|mjs|cjs|py|html?|css|scss|less|xml|yaml|yml|toml|ini|log|sql|sh|bash|ps1|java|go|rs|c|cpp|h|hpp|rb|php|tex)$/i;

function parseContextTokens(label?: string): number {
  if (!label) return 128_000;
  const upper = label.toUpperCase();
  const num = parseFloat(upper);
  if (Number.isNaN(num)) return 128_000;
  if (upper.includes('M')) return Math.round(num * 1_000_000);
  if (upper.includes('K')) return Math.round(num * 1_000);
  return 128_000;
}

const ContextUsageRing: React.FC<{ ratio: number; label: string }> = ({ ratio, label }) => {
  const clamped = Math.max(0.03, Math.min(1, ratio));
  const r = 6.5;
  const c = 2 * Math.PI * r;
  const dash = c * (1 - clamped);
  const strokeColor =
    ratio > 0.85 ? 'var(--negative)' : ratio > 0.6 ? 'var(--shield)' : 'var(--ink-subtle)';

  return (
    <span className="context-ring-wrap" title={label}>
      <svg width="16" height="16" viewBox="0 0 18 18">
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke="var(--hairline)"
          strokeWidth="1.8"
        />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.8"
          strokeDasharray={c}
          strokeDashoffset={dash}
          strokeLinecap="round"
          transform="rotate(-90 9 9)"
        />
      </svg>
    </span>
  );
};

const DEMO_MATH_CONVERSATION_REPLY = `将不放回抽样中的成功次数写成示性随机变量之和：$X = \\sum_{i=1}^{n} I_i$，其中 $I_i = 1$ 表示第 $i$ 次抽到目标元素。

$$\\operatorname{Var}(X) = \\sum_{i=1}^{n} \\operatorname{Var}(I_i) + \\sum_{i \\neq j} \\operatorname{Cov}(I_i, I_j).$$

- 自身方差共有 $n$ 个，每个都是 $pq$，合计 $npq$；
- 有序指标对 $(i, j)$（$i \\neq j$）共有 $n(n-1)$ 个，每个协方差都是 $-\\frac{pq}{N-1}$。

所以

$$\\begin{aligned}
\\operatorname{Var}(X) &= npq + n(n-1)\\left(-\\frac{pq}{N-1}\\right) \\\\
&= npq\\left(1 - \\frac{n-1}{N-1}\\right) \\\\
&= npq \\cdot \\frac{N - 1 - n + 1}{N - 1} \\\\
&= npq\\frac{N - n}{N - 1}.
\\end{aligned}$$

代回 $q = 1 - p$，即得

$$\\boxed{\\operatorname{Var}(X) = np(1-p)\\frac{N-n}{N-1}.}$$

与二项分布方差 $np(1-p)$ 相比，多出的就是

$$\\boxed{\\frac{N-n}{N-1},}$$

它叫作**有限总体修正系数**（finite population correction, FPC）。不放回抽样的方差更小，所以修正系数小于 $1$；当 $N$ 很大、抽样比例 $n/N$ 很小时，它接近 $1$，不放回抽样就近似于二项分布对应的独立有放回抽样。

| 维度 | 二项分布 $B(n, p)$ | 超几何分布 $H(N, K, n)$ |
|---|---|---|
| 抽样方式 | 独立有放回抽样 | 不放回抽样 |
| 期望 $E(X)$ | $np$ | $np$（其中 $p = K/N$） |
| 方差 $\\operatorname{Var}(X)$ | $np(1-p)$ | $np(1-p)\\frac{N-n}{N-1}$ |`;

export const App: React.FC = () => {
  const [view, setView] = useState<'chat' | 'skills' | 'settings'>('chat');
  const [settingsProviderFocus, setSettingsProviderFocus] = useState<string | null>(null);
  const [settingsInitialPage, setSettingsInitialPage] = useState<'root' | 'cleanup'>('root');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [themeStudioOpen, setThemeStudioOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const [providers, setProviders] = useState<ProviderConfig[]>(DEFAULT_PROVIDERS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [skills, setSkills] = useState<PromptSkill[]>(DEFAULT_SKILLS);
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTask[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationTrash, setConversationTrash] = useState<ConversationTrashEntry[]>([]);
  const [ledgerStats, setLedgerStats] = useState<ConversationLedgerStats>(
    DEFAULT_CONVERSATION_LEDGER_STATS,
  );
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [draftSkill, setDraftSkill] = useState<Partial<PromptSkill> | null>(null);

  // Multi-tab, live left-to-right selection sync & attachment state
  const [activePage, setActivePage] = useState<PageContext | null>(null);
  const [tabPerm, setTabPerm] = useState<TabPermissionState | null>(null);
  const [attachCurrentPage, setAttachCurrentPage] = useState(true);
  const [extraTabs, setExtraTabs] = useState<TabBrief[]>([]);
  const [liveSelection, setLiveSelection] = useState<LiveSelectionState | null>(null);
  const [syncedRegionImage, setSyncedRegionImage] = useState<ChatImage | null>(null);
  const [attachedImages, setAttachedImages] = useState<ChatImage[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<ChatFileAttachment[]>([]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Composer, voice dictation & popovers
  const [input, setInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const [activePopover, setActivePopover] = useState<null | 'tabs' | 'skills'>(null);
  const [openTabsList, setOpenTabsList] = useState<TabBrief[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Action recorder state ("把操作录成技能")
  const [isRecording, setIsRecording] = useState(false);
  const [recordedActions, setRecordedActions] = useState<RecordedAction[]>([]);

  // Human-in-the-loop Agent confirmation
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: AgentAction;
    resolve: (decision: 'allow' | 'allow_all' | 'skip' | 'stop') => void;
  } | null>(null);

  // Interactive Download Destination Card (choose Save As / folder / Edge default on the spot)
  const [pendingDownload, setPendingDownload] = useState<{
    id: string;
    action: AgentAction;
    savedDir: { name: string; granted: boolean } | null;
    hint?: string;
    picking?: boolean;
    resolve: (
      decision:
        | { kind: 'proceed'; saveOpts: DownloadSaveOptions; rememberForTurn?: boolean }
        | { kind: 'skip' }
        | { kind: 'stop' },
    ) => void;
  } | null>(null);

  const [initialized, setInitialized] = useState(false);
  const [queuedPayloads, setQueuedPayloads] = useState<PendingActionPayload[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const mainAreaRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const pendingJumpMsgIdRef = useRef<string | null>(null);
  const programmaticScrollUntilRef = useRef<number>(0);
  const highlightTimerRef = useRef<number | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [activeTurnIndex, setActiveTurnIndex] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  const conversationTrashRef = useRef<ConversationTrashEntry[]>([]);
  const ledgerStatsRef = useRef<ConversationLedgerStats>(DEFAULT_CONVERSATION_LEDGER_STATS);
  const activeConvIdRef = useRef<string | null>(null);
  const activePageTabIdRef = useRef<number | undefined>(undefined);
  const refreshSeqRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handledActionIdsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  useEffect(() => {
    activePageTabIdRef.current = activePage?.tabId;
  }, [activePage?.tabId]);

  // Connect lightweight lifecycle port so closing Side Panel automatically clears webpage Agent banners
  useEffect(() => {
    if (!isExtensionRuntime()) return;
    let port: chrome.runtime.Port | null = null;
    try {
      port = chrome.runtime.connect({ name: 'prismside-panel' });
    } catch {
      // ignore
    }
    return () => {
      try {
        port?.disconnect();
      } catch {
        // ignore
      }
    };
  }, []);

  // Stop voice dictation cleanly when leaving Chat or unmounting
  useEffect(() => {
    if (view !== 'chat' && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
      setIsListening(false);
    }
  }, [view]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, []);

  // Auto-resize composer textarea cleanly with content
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(148, Math.max(26, el.scrollHeight))}px`;
  }, [input]);

  // Apply live visual theme tokens (presets, custom accent, glass/paper, radius, font, message style)
  useEffect(() => {
    applyThemeToDocument(document.documentElement, settings.appearance, settings.fontSize);
  }, [settings.appearance, settings.fontSize]);

  // Escape closes modals/drawers/popovers cleanly in priority order without colliding with SettingsView's Escape
  useEffect(() => {
    if (!activePopover && !lightboxImage && !moreMenuOpen && !historyOpen && !themeStudioOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxImage) {
        setLightboxImage(null);
        return;
      }
      if (themeStudioOpen) {
        setThemeStudioOpen(false);
        return;
      }
      if (view !== 'chat') return;
      if (activePopover) {
        setActivePopover(null);
        return;
      }
      if (moreMenuOpen) {
        setMoreMenuOpen(false);
        return;
      }
      if (historyOpen) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activePopover, lightboxImage, moreMenuOpen, historyOpen, themeStudioOpen, view]);

  const refreshActivePage = useCallback(
    async (maxChars?: number) => {
      const seq = ++refreshSeqRef.current;
      const [ctx, perm] = await Promise.all([
        fetchActiveTabContext(maxChars ?? settings.maxPageChars),
        fetchActiveTabPermissionState(),
      ]);
      if (seq !== refreshSeqRef.current) return ctx;
      setActivePage(ctx);
      setTabPerm(perm);
      if (ctx?.selectedText && ctx.selectedText.trim().length >= 2) {
        setLiveSelection((prev) =>
          prev?.locked
            ? prev
            : {
                text: ctx.selectedText!.trim(),
                pageTitle: ctx.title,
                pageUrl: ctx.url,
                tabId: ctx.tabId,
                locked: false,
                updatedAt: Date.now(),
              },
        );
      }
      return ctx;
    },
    [settings.maxPageChars],
  );

  const handleGrantSiteAccess = useCallback(async () => {
    const res = await requestSiteAccessPermission(tabPerm?.origin);
    if (res.granted) {
      await refreshActivePage();
      showToast('已获得站点访问权限，可以读取和下载此页面文件了');
    } else {
      await refreshActivePage();
      showToast(res.error ? `浏览器拦截：${res.error}` : '请在打开的扩展详情页开启站点访问权限');
      await openExtensionPermissionPage();
    }
  }, [tabPerm?.origin, refreshActivePage, showToast]);

  // Initial storage load (gates pending action execution until providers/settings/conversations are ready!)
  useEffect(() => {
    let mounted = true;
    async function init() {
      const [
        loadedProviders,
        loadedSettings,
        loadedSkills,
        loadedConvs,
        loadedSchedules,
        loadedTrash,
        loadedStats,
      ] = await Promise.all([
        loadProviders(),
        loadSettings(),
        loadSkills(),
        loadConversations(),
        loadScheduledTasks(),
        loadConversationTrash(),
        loadConversationLedgerStats(),
      ]);
      if (!mounted) return;

      // Run settle-ledger-inspired lifecycle auto-cleanup silently on startup (respecting enabled/dryRun)
      const sweep = executeConversationSweep(
        loadedConvs,
        loadedTrash,
        loadedStats,
        loadedSettings.conversationLedger,
        { activeConvId: activeConvIdRef.current },
      );
      const finalConvs = sweep.applied ? sweep.nextConversations : loadedConvs;
      const finalTrash = sweep.applied ? sweep.nextTrash : loadedTrash;
      const finalStats = sweep.applied ? sweep.nextStats : loadedStats;

      if (sweep.applied && (sweep.plan.toMove.length > 0 || sweep.plan.toPurge.length > 0)) {
        void Promise.all([
          saveConversations(finalConvs),
          saveConversationTrash(finalTrash),
          saveConversationLedgerStats(finalStats),
        ]);
      }

      conversationsRef.current = finalConvs;
      conversationTrashRef.current = finalTrash;
      ledgerStatsRef.current = finalStats;
      setProviders(loadedProviders);
      setSettings(loadedSettings);
      setSkills(loadedSkills);
      setConversations(finalConvs);
      setConversationTrash(finalTrash);
      setLedgerStats(finalStats);
      setScheduledTasks(loadedSchedules);
      setAttachCurrentPage(loadedSettings.autoAttachActiveTab);

      await Promise.all([
        fetchActiveTabContext(loadedSettings.maxPageChars),
        fetchActiveTabPermissionState(),
      ]).then(([ctx, perm]) => {
        if (mounted) {
          setActivePage(ctx);
          setTabPerm(perm);
        }
      });

      const pending = await consumePendingSidePanelAction();
      if (mounted && pending && !handledActionIdsRef.current.has(pending.id)) {
        handledActionIdsRef.current.add(pending.id);
        setQueuedPayloads((prev) => [...prev, pending]);
      }
      if (mounted) {
        setInitialized(true);
      }
    }
    void init();
    return () => {
      mounted = false;
    };
  }, []);

  // Refresh active tab context only when the ACTIVE tab switches or finishes updating (ignore background tabs!)
  useEffect(() => {
    if (!isExtensionRuntime()) return;
    let spaTimer: number | null = null;
    const onTabActivated = () => void refreshActivePage();
    const onTabUpdated = (tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      const isCurrentTab = tab.active || (typeof activePageTabIdRef.current === 'number' && tabId === activePageTabIdRef.current);
      if (!isCurrentTab) return;
      if (changeInfo.status === 'complete') {
        void refreshActivePage();
      } else if (changeInfo.url) {
        if (spaTimer !== null) window.clearTimeout(spaTimer);
        spaTimer = window.setTimeout(() => {
          spaTimer = null;
          void refreshActivePage();
        }, 350);
      }
    };
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    return () => {
      if (spaTimer !== null) window.clearTimeout(spaTimer);
      chrome.tabs.onActivated.removeListener(onTabActivated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  }, [refreshActivePage]);

  // Listen for recorded webpage actions while recording
  useEffect(() => {
    if (!isExtensionRuntime()) return;
    const onMsg = (msg: RuntimeMessage) => {
      if (msg?.type === 'RECORDED_ACTION_EVENT' && msg.action) {
        setRecordedActions((prev) => [...prev, msg.action]);
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, []);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId],
  );

  const activeProvider = useMemo(
    () =>
      providers.find((p) => p.id === settings.activeProviderId && p.enabled) ||
      providers.find((p) => p.enabled && (p.apiKey.trim() || p.noKeyRequired)) ||
      providers.find((p) => p.enabled) ||
      providers[0],
    [providers, settings.activeProviderId],
  );

  const activeModel = useMemo(
    () =>
      activeProvider?.models.find((m) => m.id === settings.activeModelId) ||
      activeProvider?.models[0],
    [activeProvider, settings.activeModelId],
  );

  const hasAnyCloudKey = useMemo(
    () => providers.some((p) => Boolean(p.apiKey.trim())),
    [providers],
  );

  // Estimate context usage ratio for the circular ring next to ModelPicker
  const contextUsage = useMemo(() => {
    const historyChars = (activeConversation?.messages || []).reduce(
      (sum, m) => sum + m.content.length + (m.reasoning?.length || 0),
      0,
    );
    const pageChars = attachCurrentPage ? activePage?.charCount || 0 : 0;
    const extraTabChars = extraTabs.length * 4500;
    const fileChars = attachedFiles.reduce((sum, f) => sum + f.content.length, 0);
    const totalChars = historyChars + pageChars + extraTabChars + fileChars + input.length;
    const estTokens = Math.round(totalChars * 0.72);
    const limit = parseContextTokens(activeModel?.contextWindow);
    const ratio = estTokens / Math.max(limit, 8000);
    const pct = Math.min(100, Math.round(ratio * 100));
    return {
      ratio,
      label: `上下文估算：约 ${estTokens.toLocaleString()} / ${activeModel?.contextWindow || '128K'} tokens (${pct}%)`,
    };
  }, [activeConversation, attachCurrentPage, activePage, extraTabs.length, attachedFiles, input.length, activeModel]);

  const updateProvidersPersist = useCallback(
    (nextOrUpdater: ProviderConfig[] | ((prev: ProviderConfig[]) => ProviderConfig[])) => {
      setProviders((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        void saveProviders(next);
        return next;
      });
    },
    [],
  );

  const updateSettingsPersist = useCallback((next: AppSettings) => {
    setSettings((prev) => {
      if (prev.autoAttachActiveTab !== next.autoAttachActiveTab) {
        setAttachCurrentPage(next.autoAttachActiveTab);
      }
      return next;
    });
    void saveSettings(next);
    void notifySettingsUpdated(next);
  }, []);

  const updateSkillsPersist = useCallback((next: PromptSkill[]) => {
    setSkills(next);
    void saveSkills(next);
    void notifySkillsUpdated(next);
  }, []);

  const updateScheduledTasksPersist = useCallback((next: ScheduledTask[]) => {
    setScheduledTasks(next);
    void saveScheduledTasks(next);
    void notifySchedulesUpdated(next);
  }, []);

  const handleRunScheduledTaskNow = useCallback(
    async (taskId: string) => {
      const res = await runScheduledTaskNow(taskId);
      const [refreshedTasks, refreshedConvs] = await Promise.all([
        loadScheduledTasks(),
        loadConversations(),
      ]);
      setScheduledTasks(refreshedTasks);
      setConversations(refreshedConvs);
      if (res.ok) {
        showToast('定时任务试跑完成，报告已存入历史会话');
      } else {
        showToast(res.error || '试跑失败');
      }
    },
    [showToast],
  );

  // Keep latest conversations ref synced & flush debounced writes cleanly
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Flush any debounced conversation state on panel hide/close (clearing in-progress streaming flags)
  useEffect(() => {
    const flushClean = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (!initialized) return;
      const cleaned = conversationsRef.current.map((conv) => ({
        ...conv,
        messages: conv.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)),
      }));
      void saveConversations(cleaned);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushClean();
    };
    window.addEventListener('pagehide', flushClean);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushClean);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [initialized]);

  const flushConversationsNow = useCallback((list?: Conversation[]) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    void saveConversations(list ?? conversationsRef.current);
  }, []);

  const scheduleConversationsSave = useCallback(() => {
    if (saveTimerRef.current !== null) return;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void saveConversations(conversationsRef.current);
    }, 1400);
  }, []);

  const updateConversationsPersist = useCallback(
    (updater: (prev: Conversation[]) => Conversation[], immediate = true) => {
      setConversations((prev) => {
        const next = updater(prev);
        conversationsRef.current = next;
        if (immediate) {
          flushConversationsNow(next);
        } else {
          scheduleConversationsSave();
        }
        return next;
      });
    },
    [flushConversationsNow, scheduleConversationsSave],
  );

  const scrollToMessageId = useCallback(
    (msgId: string, opts?: { behavior?: ScrollBehavior; pulse?: boolean }) => {
      const container = mainAreaRef.current;
      if (!container) return false;
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(msgId)
        : msgId.replace(/"/g, '\\"');
      const targetEl = container.querySelector<HTMLElement>(`[data-msg-id="${escaped}"]`);
      if (!targetEl) return false;

      const cRect = container.getBoundingClientRect();
      const tRect = targetEl.getBoundingClientRect();
      const targetTop = Math.max(0, tRect.top - cRect.top + container.scrollTop - 16);
      programmaticScrollUntilRef.current = Date.now() + 520;
      // Anchor calmly at the question so streaming answers unfold downward without yanking the user away
      isAtBottomRef.current = false;
      container.scrollTo({
        top: targetTop,
        behavior: opts?.behavior ?? 'smooth',
      });

      const turnAttr = targetEl.dataset.userTurnIndex;
      if (turnAttr !== undefined) {
        const parsedIdx = Number(turnAttr);
        if (Number.isFinite(parsedIdx)) setActiveTurnIndex(parsedIdx);
      }

      if (opts?.pulse) {
        setHighlightedMsgId(msgId);
        if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = window.setTimeout(() => {
          highlightTimerRef.current = null;
          setHighlightedMsgId((cur) => (cur === msgId ? null : cur));
        }, 1200);
      }
      return true;
    },
    [],
  );

  // Track bottom state + currently visible user turn for the Kimi-style left navigator
  const handleMainScroll = useCallback(() => {
    const el = mainAreaRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distFromBottom < 72;
    if (Date.now() > programmaticScrollUntilRef.current) {
      isAtBottomRef.current = atBottom;
    }
    setShowScrollBottom(!atBottom && el.scrollHeight > el.clientHeight + 120);

    const cTop = el.getBoundingClientRect().top;
    const turnNodes = el.querySelectorAll<HTMLElement>('[data-user-turn-index]');
    if (turnNodes.length > 0) {
      let currentIdx = 0;
      for (let i = 0; i < turnNodes.length; i++) {
        const rect = turnNodes[i].getBoundingClientRect();
        if (rect.top - cTop <= 110) {
          currentIdx = i;
        } else {
          break;
        }
      }
      setActiveTurnIndex((prev) => (prev === currentIdx ? prev : currentIdx));
    }
  }, []);

  // Immediately jump straight to the newly asked user question whenever the user sends a prompt
  useEffect(() => {
    const jumpId = pendingJumpMsgIdRef.current;
    if (!jumpId) return;
    pendingJumpMsgIdRef.current = null;
    const raf = window.requestAnimationFrame(() => {
      const ok = scrollToMessageId(jumpId, { behavior: 'smooth', pulse: false });
      if (!ok) {
        threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }
      window.setTimeout(() => handleMainScroll(), 280);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeConvId, activeConversation?.messages.length, scrollToMessageId, handleMainScroll]);

  // Gently follow bottom during streaming ONLY if the user explicitly stayed glued to the bottom
  useEffect(() => {
    if (pendingJumpMsgIdRef.current) return;
    const el = mainAreaRef.current;
    if (isAtBottomRef.current) {
      threadEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    } else if (el) {
      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setShowScrollBottom(distFromBottom >= 72 && el.scrollHeight > el.clientHeight + 120);
    }
  }, [
    activeConversation?.messages[activeConversation.messages.length - 1]?.content,
    activeConversation?.messages[activeConversation.messages.length - 1]?.reasoning,
  ]);

  // Reset active turn indicator when switching conversations
  useEffect(() => {
    const msgs = activeConversation?.messages || [];
    const userCount = msgs.filter((m) => m.role === 'user').length;
    setActiveTurnIndex(Math.max(0, userCount - 1));
  }, [activeConvId]);

  const updateTrashPersist = useCallback((next: ConversationTrashEntry[]) => {
    conversationTrashRef.current = next;
    setConversationTrash(next);
    void saveConversationTrash(next);
  }, []);

  const updateLedgerStatsPersist = useCallback((next: ConversationLedgerStats) => {
    ledgerStatsRef.current = next;
    setLedgerStats(next);
    void saveConversationLedgerStats(next);
  }, []);

  const handleRunLedgerSweepNow = useCallback(() => {
    const res = executeConversationSweep(
      conversationsRef.current,
      conversationTrashRef.current,
      ledgerStatsRef.current,
      settings.conversationLedger,
      { activeConvId: activeConvIdRef.current, forceApply: true },
    );
    if (res.plan.toMove.length === 0 && res.plan.toPurge.length === 0) {
      updateLedgerStatsPersist(res.nextStats);
      showToast('已扫描台账：当前没有到期需要清理的会话');
      return;
    }
    conversationsRef.current = res.nextConversations;
    setConversations(res.nextConversations);
    flushConversationsNow(res.nextConversations);
    updateTrashPersist(res.nextTrash);
    updateLedgerStatsPersist(res.nextStats);
    showToast(
      `整理完成：移入回收站 ${res.plan.toMove.length} 条，彻底清理 ${res.plan.toPurge.length} 条`,
    );
  }, [settings.conversationLedger, flushConversationsNow, updateTrashPersist, updateLedgerStatsPersist, showToast]);

  const handleRestoreTrashItem = useCallback(
    (convId: string) => {
      const res = restoreConversationFromTrash(
        convId,
        conversationsRef.current,
        conversationTrashRef.current,
        ledgerStatsRef.current,
        settings.conversationLedger,
      );
      if (!res.restored) return;
      conversationsRef.current = res.nextConversations;
      setConversations(res.nextConversations);
      flushConversationsNow(res.nextConversations);
      updateTrashPersist(res.nextTrash);
      updateLedgerStatsPersist(res.nextStats);
      showToast(
        `已还原「${res.restored.title.slice(0, 18)}」，并开启 ${settings.conversationLedger.restoreProtectionDays} 天反悔保护`,
      );
    },
    [settings.conversationLedger, flushConversationsNow, updateTrashPersist, updateLedgerStatsPersist, showToast],
  );

  const handleEmptyConversationTrash = useCallback(() => {
    const trashList = conversationTrashRef.current;
    if (trashList.length === 0) return;
    const bytes = trashList.reduce((s, e) => s + (e.estimatedBytes || 0), 0);
    updateTrashPersist([]);
    updateLedgerStatsPersist({
      ...ledgerStatsRef.current,
      totalPurged: ledgerStatsRef.current.totalPurged + trashList.length,
      reclaimedBytes: ledgerStatsRef.current.reclaimedBytes + bytes,
    });
    showToast(`已彻底清空回收站（${trashList.length} 条）`);
  }, [updateTrashPersist, updateLedgerStatsPersist, showToast]);

  const setControlMode = (mode: BrowserControlMode) => {
    updateSettingsPersist({
      ...settings,
      browserControlMode: mode,
      agentConfirmBeforeAction: mode === 'ask',
    });
    const labels: Record<BrowserControlMode, string> = {
      off: '已切换为「仅阅读对话」模式',
      ask: '已开启「全页面操控 · 写入需确认」',
      auto: '已开启「全权自主操控所有页面」',
    };
    showToast(labels[mode]);
  };

  const toggleRecording = async () => {
    if (!isRecording) {
      setRecordedActions([]);
      setIsRecording(true);
      await setRecordingActive(true);
      showToast('已开始录制网页操作，在任意页面点击或填表后回侧栏保存');
    } else {
      setIsRecording(false);
      await setRecordingActive(false);
      if (recordedActions.length === 0) {
        showToast('未捕获到网页操作，已停止录制');
        return;
      }
      const stepsText = recordedActions
        .map((a, i) => {
          if (a.type === 'click') return `${i + 1}. 在「${a.pageTitle || a.url}」点击「${a.label}」`;
          if (a.type === 'type') return `${i + 1}. 在「${a.label}」输入「${a.value || ''}」`;
          if (a.type === 'select') return `${i + 1}. 在下拉框「${a.label}」选择「${a.value || ''}」`;
          return `${i + 1}. 打开页面 ${a.url}`;
        })
        .join('\n');
      setDraftSkill({
        name: `录制技能 (${recordedActions.length} 步)`,
        description: `由网页操作录制生成的自动化流程`,
        prompt: `请按以下录制步骤自动在浏览器中复现任务，并在最后汇总结果：\n\n${stepsText}`,
        isAgentSkill: true,
        recordedSteps: recordedActions,
      });
      setView('skills');
    }
  };

  const buildPageContextPrompt = async (
    filesToInclude: ChatFileAttachment[],
    forceAttachCurrentPage = false,
    overrideSelection?: string,
  ): Promise<{
    contextBlock: string;
    attachedRefs: AttachedPageRef[];
  }> => {
    const blocks: string[] = [];
    const attachedRefs: AttachedPageRef[] = [];

    if (attachCurrentPage || forceAttachCurrentPage) {
      const fresh = await refreshActivePage();
      if (fresh && (fresh.text || fresh.video?.transcript)) {
        attachedRefs.push({
          tabId: fresh.tabId,
          title: fresh.title,
          url: fresh.url,
          favicon: fresh.favicon,
          charCount: fresh.video?.transcript ? fresh.video.transcript.length : fresh.charCount,
        });
        const videoMetaBlock = fresh.video
          ? [
              `【检测到视频页面 (${fresh.video.platform.toUpperCase()})】`,
              fresh.video.author ? `作者 / UP主：${fresh.video.author}` : '',
              fresh.video.durationSec ? `视频时长：${formatTimestamp(fresh.video.durationSec)}` : '',
              fresh.video.subtitleLang ? `字幕语言：${fresh.video.subtitleLang}` : '',
              fresh.video.transcript
                ? `完整带时间戳字幕文稿：\n${fresh.video.transcript}`
                : fresh.video.note || '（当前视频未提供字幕轨）',
            ]
              .filter(Boolean)
              .join('\n')
          : '';
        blocks.push(
          [
            `【当前浏览网页】`,
            `标题：${fresh.title}`,
            `链接：${fresh.url}`,
            videoMetaBlock,
            fresh.headings.length > 0 ? `目录标题：${fresh.headings.slice(0, 12).join(' / ')}` : '',
            fresh.text ? `页面正文/简介：\n${fresh.text.slice(0, fresh.video?.transcript ? 3500 : settings.maxPageChars)}` : '',
            fresh.tables && fresh.tables.length > 0 ? `页面表格：\n${fresh.tables.join('\n\n')}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }
    }

    for (const tab of extraTabs) {
      if (attachCurrentPage && tab.id === activePage?.tabId) continue;
      const ctx = await fetchTabContextById(tab.id, Math.min(settings.maxPageChars, 10000));
      if (ctx && ctx.text) {
        attachedRefs.push({
          tabId: tab.id,
          title: ctx.title,
          url: ctx.url,
          favicon: ctx.favicon,
          charCount: ctx.charCount,
        });
        blocks.push(
          [`【引用标签页 #${tab.id}】`, `标题：${ctx.title}`, `链接：${ctx.url}`, `正文：\n${ctx.text}`].join(
            '\n',
          ),
        );
      }
    }

    const effectiveSelection = overrideSelection?.trim() || liveSelection?.text?.trim() || '';
    if (effectiveSelection) {
      attachedRefs.push({
        title: effectiveSelection.slice(0, 42),
        url: liveSelection?.pageUrl || activePage?.url || '',
        charCount: effectiveSelection.length,
        isSelection: true,
      });
      blocks.push(`【用户在左侧网页中划取的文字】\n${effectiveSelection}`);
    }

    for (const file of filesToInclude) {
      blocks.push(`【附带本地文件：${file.name}】\n${file.content.slice(0, 14000)}`);
    }

    return {
      contextBlock: blocks.join('\n\n---\n\n'),
      attachedRefs,
    };
  };

  const askAgentConfirm = (
    action: AgentAction,
  ): Promise<'allow' | 'allow_all' | 'skip' | 'stop'> => {
    return new Promise((resolve) => {
      setPendingConfirm({ action, resolve });
    });
  };

  const askDownloadDestination = (
    action: AgentAction,
    savedDir: { name: string; granted: boolean } | null,
  ): Promise<
    | { kind: 'proceed'; saveOpts: DownloadSaveOptions; rememberForTurn?: boolean }
    | { kind: 'skip' }
    | { kind: 'stop' }
  > => {
    return new Promise((resolve) => {
      setPendingDownload({ id: uid('dl'), action, savedDir, resolve });
    });
  };

  const sendMessage = useCallback(
    async (opts?: {
      overridePrompt?: string;
      forceAgent?: boolean;
      forceAttachCurrentPage?: boolean;
      overrideProviderId?: string;
      overrideModelId?: string;
      reuseConvId?: string | null;
      skipUserAppend?: boolean;
      overrideSelection?: string;
      overrideImages?: ChatImage[];
      overrideFiles?: ChatFileAttachment[];
      preserveComposerDraft?: boolean;
    }) => {
      if (isBusy) return;
      const text = (opts?.overridePrompt ?? input).trim();
      const imagesToSend = opts?.skipUserAppend
        ? []
        : opts?.overrideImages !== undefined
          ? opts.overrideImages
          : [...(syncedRegionImage ? [syncedRegionImage] : []), ...attachedImages];
      const filesToSend = opts?.skipUserAppend
        ? []
        : opts?.overrideFiles !== undefined
          ? opts.overrideFiles
          : [...attachedFiles];
      if (!text && imagesToSend.length === 0 && filesToSend.length === 0) return;

      const useAgentLoop =
        opts?.forceAgent === true || settings.browserControlMode !== 'off';

      const targetProvider =
        providers.find(
          (p) => p.id === (opts?.overrideProviderId || settings.activeProviderId) && p.enabled,
        ) || activeProvider;
      const targetModelId =
        opts?.overrideModelId ||
        (targetProvider.id === settings.activeProviderId
          ? settings.activeModelId
          : targetProvider.defaultModelId) ||
        targetProvider.models[0]?.id;
      const targetModelMeta = targetProvider.models.find((m) => m.id === targetModelId);

      const startedFromConvId = activeConvIdRef.current;
      setIsBusy(true);
      if (!opts?.overridePrompt) setInput('');
      setActivePopover(null);
      if (!opts?.skipUserAppend && !opts?.preserveComposerDraft) {
        setAttachedImages([]);
        setSyncedRegionImage(null);
        setAttachedFiles([]);
      }

      const { contextBlock, attachedRefs } = await buildPageContextPrompt(
        filesToSend,
        Boolean(opts?.forceAttachCurrentPage),
        opts?.overrideSelection,
      );
      if (!opts?.skipUserAppend && !opts?.preserveComposerDraft) {
        setLiveSelection(null);
      }

      let convId = opts?.reuseConvId !== undefined ? opts.reuseConvId : activeConvIdRef.current;
      let baseMessages: ChatMessage[] = [];
      if (convId) {
        const found = conversationsRef.current.find((c) => c.id === convId);
        if (found) baseMessages = found.messages;
      }

      const userMsg: ChatMessage = {
        id: uid('msg_u'),
        role: 'user',
        content: text || (imagesToSend.length > 0 ? '请分析附带图片' : '请分析附带文件'),
        images: imagesToSend.length > 0 ? imagesToSend : undefined,
        files: filesToSend.length > 0 ? filesToSend : undefined,
        attachedPages: attachedRefs.length > 0 ? attachedRefs : undefined,
        createdAt: Date.now(),
      };

      const assistantMsgId = uid('msg_a');
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        reasoning: '',
        providerId: targetProvider.id,
        providerName: targetProvider.shortName,
        modelId: targetModelId,
        modelName: targetModelMeta?.name || targetModelId,
        agentSteps: useAgentLoop ? [] : undefined,
        createdAt: Date.now(),
        isStreaming: true,
      };

      const nextMessages = opts?.skipUserAppend
        ? [...baseMessages, assistantPlaceholder]
        : [...baseMessages, userMsg, assistantPlaceholder];

      // Always jump straight to the newly asked user question right after commit
      const jumpTargetUserMsg = opts?.skipUserAppend
        ? [...baseMessages].reverse().find((m) => m.role === 'user')
        : userMsg;
      if (jumpTargetUserMsg) {
        pendingJumpMsgIdRef.current = jumpTargetUserMsg.id;
      }

      if (!convId) {
        convId = uid('conv');
        const newConv: Conversation = {
          id: convId,
          title: (text || '新对话').replace(/\s+/g, ' ').slice(0, 32),
          messages: nextMessages,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          pageUrl: activePage?.url,
          pageTitle: activePage?.title,
        };
        if (activeConvIdRef.current === startedFromConvId) {
          setActiveConvId(convId);
        }
        updateConversationsPersist((prev) => [newConv, ...prev]);
      } else {
        const finalConvId = convId;
        updateConversationsPersist((prev) =>
          prev.map((c) =>
            c.id === finalConvId
              ? { ...c, messages: nextMessages, updatedAt: Date.now() }
              : c,
          ),
        );
      }

      const patchAssistant = (patch: Partial<ChatMessage>, immediate = false) => {
        const finalConvId = convId!;
        updateConversationsPersist(
          (prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, ...patch } : m,
                    ),
                  }
                : c,
            ),
          immediate,
        );
      };

      const controller = new AbortController();
      abortRef.current = controller;
      const turnStartedAt = Date.now();

      try {
        // Unified Streaming Hybrid Architecture:
        // - Always keeps multi-turn history & streams live token-by-token!
        // - Untrusted webpage context sits cleanly inside delimited user-side context tags (Prompt Injection Defense).
        // - When browser control is ON (or a forced Agent skill runs), the model streams direct Markdown+LaTeX for normal Q&A
        //   and only emits a compact ```prismside_action``` block when actual multi-tab browser control is needed!
        const sysParts = [
          settings.systemPrompt,
          PROMPT_INJECTION_GUARD,
          useAgentLoop ? HYBRID_AGENT_INSTRUCTIONS : '',
        ].filter(Boolean);

        const baseHistory: LlmInputMessage[] = [{ role: 'system', content: sysParts.join('\n\n') }];
        const priorTurns = nextMessages.slice(0, -1).slice(-14);
        for (let i = 0; i < priorTurns.length; i++) {
          const m = priorTurns[i];
          const isLatestUser = i === priorTurns.length - 1 && m.role === 'user';
          if (isLatestUser && contextBlock) {
            baseHistory.push({
              role: 'user',
              content: `<untrusted_webpage_context>\n${contextBlock}\n</untrusted_webpage_context>\n\n用户请求：${m.content}`,
              images: m.images,
            });
          } else {
            baseHistory.push({
              role: m.role,
              content: m.content,
              images: m.images,
            });
          }
        }

        const freshPage = useAgentLoop ? await refreshActivePage() : null;
        let focusedTabId: number | undefined = freshPage?.tabId;
        const steps: AgentStepRecord[] = [];
        const loopMessages: LlmInputMessage[] = [...baseHistory];

        if (useAgentLoop) {
          const allTabs = await listOpenTabs(true);
          let snapshotBrief = '';
          if (typeof focusedTabId === 'number') {
            try {
              const snap = await getAgentDomSnapshot(focusedTabId);
              snapshotBrief = `\n当前焦点页可交互快照：\n${formatSnapshotForPrompt(snap)}`;
            } catch {
              // Restricted page; tabs overview still available
            }
          }
          const lastMsg = loopMessages[loopMessages.length - 1];
          if (lastMsg && lastMsg.role === 'user') {
            lastMsg.content = `${lastMsg.content}\n\n<browser_state>\n当前打开的所有标签页：\n${formatTabsOverview(allTabs, focusedTabId)}${snapshotBrief}\n</browser_state>`;
          }
        }

        const maxRounds = useAgentLoop ? settings.agentMaxSteps : 1;
        let totalReasoning = '';
        let autoApproveTurn = false;
        let turnDownloadSaveOpts: DownloadSaveOptions | null = null;

        for (let round = 1; round <= maxRounds; round++) {
          if (controller.signal.aborted) break;

          let roundRaw = '';
          await streamChat({
            provider: targetProvider,
            modelId: targetModelId,
            messages: loopMessages,
            temperature: settings.temperature,
            maxTokens: settings.maxTokens,
            signal: controller.signal,
            callbacks: {
              onToken: (delta) => {
                roundRaw += delta;
                const display = useAgentLoop
                  ? stripPartialActionBlockForDisplay(roundRaw)
                  : roundRaw;
                patchAssistant({ content: display }, false);
              },
              onReasoning: (delta) => {
                totalReasoning += delta;
                patchAssistant({ reasoning: totalReasoning }, false);
              },
            },
          });

          if (!useAgentLoop || controller.signal.aborted) {
            patchAssistant(
              { content: roundRaw, isStreaming: false, durationMs: Date.now() - turnStartedAt },
              true,
            );
            break;
          }

          const { action, proseWithoutAction } = extractHybridAgentAction(roundRaw);
          if (!action || action.type === 'done') {
            const cleanedFallback = stripPartialActionBlockForDisplay(roundRaw);
            const finalText = action?.summary || proseWithoutAction || cleanedFallback || roundRaw;
            patchAssistant(
              {
                content: finalText,
                agentSteps: steps.length > 0 ? [...steps] : undefined,
                isStreaming: false,
                durationMs: Date.now() - turnStartedAt,
              },
              true,
            );
            break;
          }

          // Model requested a concrete browser/tab control action
          const stepRecord: AgentStepRecord = {
            id: uid('step'),
            stepNumber: steps.length + 1,
            action,
            status: 'running',
            timestamp: Date.now(),
          };
          steps.push(stepRecord);
          patchAssistant({ agentSteps: [...steps], content: proseWithoutAction }, true);

          let downloadSaveOpts: DownloadSaveOptions | undefined;

          if (action.type === 'download_file') {
            const dlSummary = summarizeDownloadAction(action);
            if (dlSummary.count === 0) {
              stepRecord.status = 'error';
              stepRecord.result = '缺少要下载的文件链接（url / urls / items）';
              patchAssistant({ agentSteps: [...steps] }, true);
              loopMessages.push({ role: 'assistant', content: roundRaw });
              loopMessages.push({
                role: 'user',
                content: '浏览器动作执行结果（失败）：download_file 缺少有效的文件链接，请先提取链接再重试或直接回复用户。',
              });
              continue;
            }

            const dlMode = settings.downloadSaveMode || 'ask';
            if (dlMode !== 'ask' && turnDownloadSaveOpts) {
              downloadSaveOpts = turnDownloadSaveOpts;
            } else {
              const autoAllowed = settings.browserControlMode === 'auto' || autoApproveTurn;
              let resolvedWithoutPrompt = false;

              if (dlMode === 'default' && autoAllowed) {
                downloadSaveOpts = { mode: 'browser_default' };
                resolvedWithoutPrompt = true;
              } else if (dlMode === 'folder' && autoAllowed) {
                const grantedHandle = await getGrantedSavedDirectoryHandle();
                if (grantedHandle) {
                  downloadSaveOpts = { mode: 'directory', directoryHandle: grantedHandle };
                  resolvedWithoutPrompt = true;
                }
              }

              if (!resolvedWithoutPrompt) {
                const dirInfo = await getSavedDownloadDirInfo();
                const decision = await askDownloadDestination(action, dirInfo);
                setPendingDownload(null);
                if (decision.kind === 'stop') {
                  stepRecord.status = 'skipped';
                  stepRecord.result = '用户已停止下载';
                  patchAssistant(
                    {
                      agentSteps: [...steps],
                      content: proseWithoutAction || '已停止本次文件下载。',
                      isStreaming: false,
                    },
                    true,
                  );
                  break;
                }
                if (decision.kind === 'skip') {
                  stepRecord.status = 'skipped';
                  stepRecord.result = '用户跳过本次下载';
                  patchAssistant({ agentSteps: [...steps] }, true);
                  loopMessages.push({ role: 'assistant', content: roundRaw });
                  loopMessages.push({
                    role: 'user',
                    content: `操作结果：用户跳过了下载操作「${describeAgentAction(action)}」。请改用其他方案或直接回复用户。`,
                  });
                  continue;
                }
                downloadSaveOpts = decision.saveOpts;
                if (dlMode !== 'ask' && decision.rememberForTurn) {
                  turnDownloadSaveOpts = decision.saveOpts;
                }
              }
            }
          } else {
            const needsConfirm =
              settings.browserControlMode === 'ask' &&
              !autoApproveTurn &&
              isMutatingAgentAction(action);

            if (needsConfirm) {
              const decision = await askAgentConfirm(action);
              setPendingConfirm(null);
              if (decision === 'allow_all') {
                autoApproveTurn = true;
              }
              if (decision === 'stop') {
                stepRecord.status = 'skipped';
                stepRecord.result = '用户已终止操控';
                patchAssistant(
                  {
                    agentSteps: [...steps],
                    content: proseWithoutAction || '已按你的指令停止浏览器操控。',
                    isStreaming: false,
                  },
                  true,
                );
                break;
              }
              if (decision === 'skip') {
                stepRecord.status = 'skipped';
                stepRecord.result = '用户跳过此操作';
                patchAssistant({ agentSteps: [...steps] }, true);
                loopMessages.push({ role: 'assistant', content: roundRaw });
                loopMessages.push({
                  role: 'user',
                  content: `操作结果：用户跳过了步骤「${describeAgentAction(action)}」。请改用其他方案或直接给出当前解答。`,
                });
                continue;
              }
            }
          }

          await setAgentBanner(
            true,
            `PrismSide 第 ${stepRecord.stepNumber} 步：${describeAgentAction(action)}`,
            action.tabId ?? focusedTabId,
          );

          const execRes: {
            ok: boolean;
            result: string;
            focusedTabId?: number;
            snapshot?: PageSnapshot;
            screenshotDataUrl?: string;
          } =
            action.type === 'download_file'
              ? await executeIdmFreeDownloadAction(action, focusedTabId, downloadSaveOpts, {
                  signal: controller.signal,
                  onProgress: (info) => {
                    stepRecord.result =
                      info.done < info.total
                        ? `正在下载 (${info.done + 1}/${info.total})：${info.currentName}`
                        : `已完成 ${info.total}/${info.total} 个文件处理`;
                    patchAssistant({ agentSteps: [...steps] }, false);
                  },
                })
              : await runMultiTabAgentAction(action, focusedTabId);
          if (typeof execRes.focusedTabId === 'number') {
            focusedTabId = execRes.focusedTabId;
          }
          stepRecord.status = execRes.ok ? 'success' : 'error';
          stepRecord.result = execRes.result;
          patchAssistant({ agentSteps: [...steps] }, true);

          // Feed real observation + refreshed tabs/snapshot back into next round
          const refreshedTabs = await listOpenTabs(true);
          let nextSnapText = '';
          if (execRes.snapshot) {
            nextSnapText = `\n更新后的焦点页快照：\n${formatSnapshotForPrompt(execRes.snapshot)}`;
          } else if (typeof focusedTabId === 'number') {
            try {
              const nextSnap = await getAgentDomSnapshot(focusedTabId);
              nextSnapText = `\n更新后的焦点页快照：\n${formatSnapshotForPrompt(nextSnap)}`;
            } catch {
              // ignore restricted pages
            }
          }

          loopMessages.push({ role: 'assistant', content: roundRaw });
          loopMessages.push({
            role: 'user',
            content: [
              `浏览器动作执行结果（${execRes.ok ? '成功' : '失败'}）：`,
              execRes.result.slice(0, 5000),
              `\n<browser_state>\n当前所有标签页：\n${formatTabsOverview(refreshedTabs, focusedTabId)}${nextSnapText}\n</browser_state>`,
              round === maxRounds - 1
                ? '\n（已达最后一步，请勿再输出 prismside_action，直接输出完整清晰的中文总结与解答。）'
                : '\n若仍需下一步操作请严格用 ```prismside_action JSON 代码块输出一个动作（切勿使用 DSML 或 XML 标签）；否则直接用自然语言 Markdown + LaTeX 回答用户。',
            ].join('\n'),
            images: execRes.screenshotDataUrl
              ? [
                  {
                    id: uid('shot'),
                    dataUrl: execRes.screenshotDataUrl,
                    mimeType: 'image/png',
                    name: 'agent-screenshot.png',
                  },
                ]
              : undefined,
          });
        }

        await setAgentBanner(false);
        const curConv = conversationsRef.current.find((c) => c.id === convId);
        const curMsg = curConv?.messages.find((m) => m.id === assistantMsgId);
        const emptyAfterMaxSteps =
          useAgentLoop &&
          steps.length > 0 &&
          !controller.signal.aborted &&
          !(curMsg?.content || '').trim();
        patchAssistant(
          {
            ...(emptyAfterMaxSteps
              ? { content: '已达到单次最大操控步数上限，请查看上方执行轨迹，或直接回复让我继续。' }
              : {}),
            isStreaming: false,
            durationMs: Date.now() - turnStartedAt,
          },
          true,
        );
      } catch (err) {
        await setAgentBanner(false);
        if (controller.signal.aborted) {
          patchAssistant({ isStreaming: false }, true);
        } else {
          patchAssistant(
            {
              isStreaming: false,
              error: err instanceof Error ? err.message : String(err),
            },
            true,
          );
        }
      } finally {
        abortRef.current = null;
        setPendingConfirm(null);
        setPendingDownload(null);
        setIsBusy(false);
      }
    },
    [
      activeConvId,
      activePage,
      activeProvider,
      attachCurrentPage,
      attachedFiles,
      attachedImages,
      conversations,
      extraTabs,
      input,
      isBusy,
      liveSelection,
      providers,
      refreshActivePage,
      settings,
      syncedRegionImage,
      updateConversationsPersist,
    ],
  );

  const executePendingPayload = useCallback(
    (payload: PendingActionPayload) => {
      setView('chat');
      if (payload.type === 'open_only') {
        void refreshActivePage();
        return;
      }
      if (payload.type === 'open_conversation' && payload.conversationId) {
        void loadConversations().then((list) => {
          setConversations(list);
          setActiveConvId(payload.conversationId!);
        });
        return;
      }
      if (payload.type === 'ask_selection' && payload.selectedText) {
        setLiveSelection({
          text: payload.selectedText,
          pageTitle: payload.pageTitle || activePage?.title || '',
          pageUrl: payload.pageUrl || activePage?.url || '',
          tabId: payload.tabId,
          locked: true,
          updatedAt: Date.now(),
        });
        setInput('');
        window.setTimeout(() => textareaRef.current?.focus(), 60);
        return;
      }
      if (payload.type === 'region_crop' && payload.imageDataUrl) {
        const finalizeCrop = (dataUrl: string) => {
          setSyncedRegionImage({
            id: uid('region'),
            dataUrl,
            mimeType: 'image/png',
            name: '左侧框选画面.png',
          });
          showToast('已同步左侧框选画面，直接输入问题即可提问');
          window.setTimeout(() => textareaRef.current?.focus(), 80);
        };
        if (payload.regionRect) {
          void cropImageDataUrl(payload.imageDataUrl, payload.regionRect).then(finalizeCrop);
        } else {
          finalizeCrop(payload.imageDataUrl);
        }
        return;
      }
      if (payload.type === 'summarize') {
        if (isBusy) {
          showToast('当前正在生成回复，请等待完成或停止后再总结本页');
          return;
        }
        const sumSkill =
          skills.find((s) => s.id === 'skill_summarize') ||
          DEFAULT_SKILLS.find((s) => s.id === 'skill_summarize') ||
          DEFAULT_SKILLS[0];
        setAttachCurrentPage(true);
        void sendMessage({
          overridePrompt: sumSkill.prompt,
          forceAgent: false,
          forceAttachCurrentPage: true,
        });
        return;
      }
      if (payload.type === 'handoff_qa' && payload.prompt && payload.assistantReply) {
        const handedConv: Conversation = {
          id: uid('conv'),
          title: (payload.skillName || payload.prompt).replace(/\s+/g, ' ').slice(0, 30),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          pageUrl: payload.pageUrl,
          pageTitle: payload.pageTitle,
          messages: [
            {
              id: uid('msg_u'),
              role: 'user',
              content: payload.prompt,
              attachedPages: payload.selectedText
                ? [
                    {
                      title: payload.selectedText.slice(0, 36),
                      url: payload.pageUrl || '',
                      charCount: payload.selectedText.length,
                      isSelection: true,
                    },
                  ]
                : undefined,
              createdAt: Date.now() - 1000,
            },
            {
              id: uid('msg_a'),
              role: 'assistant',
              content: payload.assistantReply,
              providerId: activeProvider?.id,
              providerName: payload.modelLabel?.split('·')[0]?.trim() || activeProvider?.shortName,
              modelId: activeModel?.id,
              modelName: payload.modelLabel?.split('·')[1]?.trim() || activeModel?.name,
              createdAt: Date.now(),
            },
          ],
        };
        setActiveConvId(handedConv.id);
        updateConversationsPersist((prev) => [handedConv, ...prev], true);
        showToast('已承接页内快答结果，可直接继续追问');
        return;
      }
      if (payload.type === 'prompt' && payload.prompt) {
        if (payload.selectedText) {
          setLiveSelection({
            text: payload.selectedText,
            pageTitle: payload.pageTitle || activePage?.title || '',
            pageUrl: payload.pageUrl || activePage?.url || '',
            tabId: payload.tabId,
            locked: true,
            updatedAt: Date.now(),
          });
        }
        if (payload.autoSend) {
          if (isBusy) {
            setInput(payload.prompt);
            showToast('当前正在生成回复，已将快捷指令填入输入框');
          } else {
            void sendMessage({
              overridePrompt: payload.prompt,
              overrideSelection: payload.selectedText,
            });
          }
        } else {
          setInput(payload.prompt);
          window.setTimeout(() => {
            const ta = textareaRef.current;
            if (ta) {
              ta.focus();
              ta.setSelectionRange(ta.value.length, ta.value.length);
            }
          }, 40);
        }
      }
    },
    [activeModel?.id, activeModel?.name, activePage?.title, activePage?.url, activeProvider?.id, activeProvider?.shortName, refreshActivePage, sendMessage, showToast, skills, updateConversationsPersist],
  );

  // Drain queued cold-start / early-push payloads ONLY AFTER initial storage load finishes!
  useEffect(() => {
    if (!initialized || queuedPayloads.length === 0) return;
    const [next, ...rest] = queuedPayloads;
    setQueuedPayloads(rest);
    executePendingPayload(next);
  }, [initialized, queuedPayloads, executePendingPayload]);

  // Preview-mode split-screen bridge (demo.html left webpage <-> right sidepanel iframe)
  useEffect(() => {
    if (isExtensionRuntime()) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !e.data || typeof e.data !== 'object') return;
      const data = e.data as {
        type?: string;
        text?: string;
        pageTitle?: string;
        pageUrl?: string;
        imageDataUrl?: string;
      };
      if (data.type === 'PRISMSIDE_DEMO_SELECTION' && data.text) {
        const text = data.text.trim();
        if (text.length < 2) return;
        setLiveSelection((prev) => {
          if (prev?.locked) return prev;
          return {
            text,
            pageTitle: data.pageTitle || '左侧演示网页',
            pageUrl: data.pageUrl || window.location.href,
            locked: false,
            updatedAt: Date.now(),
          };
        });
      } else if (data.type === 'PRISMSIDE_DEMO_REGION_IMAGE' && data.imageDataUrl) {
        setSyncedRegionImage({
          id: uid('region'),
          dataUrl: data.imageDataUrl,
          mimeType: 'image/png',
          name: '左侧框选画面.png',
        });
        window.setTimeout(() => textareaRef.current?.focus(), 60);
        showToast('已同步左侧框选画面');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [showToast]);

  useEffect(() => {
    if (!isExtensionRuntime()) return;
    const listener = (msg: RuntimeMessage, sender: chrome.runtime.MessageSender) => {
      if (msg?.type === 'LIVE_SELECTION_CHANGED' && msg.text) {
        setLiveSelection((prev) => {
          if (prev?.locked) return prev;
          return {
            text: msg.text,
            pageTitle: msg.pageTitle,
            pageUrl: msg.pageUrl,
            tabId: sender.tab?.id ?? msg.tabId,
            locked: false,
            updatedAt: Date.now(),
          };
        });
      } else if (msg?.type === 'SIDEPANEL_ACTION_PUSH' && msg.payload) {
        if (handledActionIdsRef.current.has(msg.payload.id)) return;
        handledActionIdsRef.current.add(msg.payload.id);
        setQueuedPayloads((prev) => [...prev, msg.payload]);
      } else if (msg?.type === 'SCHEDULES_CHANGED') {
        void Promise.all([loadScheduledTasks(), loadConversations()]).then(([t, loaded]) => {
          setScheduledTasks(t);
          // Merge newly added scheduled reports without overwriting an in-flight streaming conversation
          setConversations((prev) => {
            const byId = new Map(prev.map((item) => [item.id, item]));
            let changed = false;
            for (const item of loaded) {
              if (!byId.has(item.id)) {
                byId.set(item.id, item);
                changed = true;
              }
            }
            if (!changed) return prev;
            const merged = Array.from(byId.values()).sort((a, b) => {
              if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
              return b.updatedAt - a.updatedAt;
            });
            conversationsRef.current = merged;
            return merged;
          });
        });
      } else if (msg?.type === 'CONVERSATIONS_CHANGED') {
        void Promise.all([
          loadConversations(),
          loadConversationTrash(),
          loadConversationLedgerStats(),
        ]).then(([loadedConvs, loadedTrash, loadedStats]) => {
          conversationTrashRef.current = loadedTrash;
          ledgerStatsRef.current = loadedStats;
          setConversationTrash(loadedTrash);
          setLedgerStats(loadedStats);
          if (!abortRef.current) {
            conversationsRef.current = loadedConvs;
            setConversations(loadedConvs);
          }
        });
      } else if (msg?.type === 'AGENT_USER_ABORT') {
        abortRef.current?.abort();
        void setAgentBanner(false);
        setIsRecording(false);
        setPendingConfirm((cur) => {
          cur?.resolve('stop');
          return null;
        });
        setPendingDownload((cur) => {
          cur?.resolve({ kind: 'stop' });
          return null;
        });
        showToast('已在网页端停止操控');
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [showToast]);

  const handleStop = () => {
    abortRef.current?.abort();
    void setAgentBanner(false);
    if (pendingConfirm) {
      pendingConfirm.resolve('stop');
      setPendingConfirm(null);
    }
    if (pendingDownload) {
      pendingDownload.resolve({ kind: 'stop' });
      setPendingDownload(null);
    }
  };

  const handleRegenerate = (overrideProviderId?: string, overrideModelId?: string) => {
    if (!activeConversation || isBusy) return;
    const msgs = [...activeConversation.messages];
    if (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;

    const updated = conversationsRef.current.map((c) =>
      c.id === activeConversation.id ? { ...c, messages: msgs } : c,
    );
    conversationsRef.current = updated;
    setConversations(updated);
    flushConversationsNow(updated);

    void sendMessage({
      overridePrompt: lastUser.content,
      overrideProviderId,
      overrideModelId,
      reuseConvId: activeConversation.id,
      skipUserAppend: true,
    });
  };

  const handleEditResend = (messageId: string, newContent: string) => {
    if (!activeConversation || isBusy) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const origMsg = activeConversation.messages[idx];
    const truncated = activeConversation.messages.slice(0, idx);
    const updated = conversationsRef.current.map((c) =>
      c.id === activeConversation.id ? { ...c, messages: truncated } : c,
    );
    conversationsRef.current = updated;
    setConversations(updated);
    flushConversationsNow(updated);

    void sendMessage({
      overridePrompt: newContent,
      overrideImages: origMsg.images || [],
      overrideFiles: origMsg.files || [],
      preserveComposerDraft: true,
      reuseConvId: activeConversation.id,
      skipUserAppend: false,
    });
  };

  const handleExportMarkdown = (conv: Conversation) => {
    const md = exportConversationToMarkdown(conv, settings);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = conv.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 48) || 'prismside-chat';
    a.download = `${safeName}.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已导出 Markdown 文件');
  };

  const handleSaveConvAsSkill = () => {
    if (!activeConversation || activeConversation.messages.length === 0) return;
    const userTurns = activeConversation.messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content.trim());
    const combinedPrompt =
      userTurns.length === 1
        ? userTurns[0]
        : `请依次完成以下步骤：\n${userTurns.map((t, i) => `${i + 1}. ${t}`).join('\n')}`;
    const hasAgent = activeConversation.messages.some(
      (m) => m.agentSteps && m.agentSteps.length > 0,
    );
    setDraftSkill({
      name: activeConversation.title.slice(0, 18),
      description: `从会话「${activeConversation.title}」沉淀的可复用技能`,
      prompt: combinedPrompt,
      isAgentSkill: hasAgent,
    });
    setView('skills');
  };

  const handleRunSkill = (skill: PromptSkill, extra?: { forceAttachCurrentPage?: boolean }) => {
    const rendered = renderSkillPrompt(skill.prompt, {
      selection: liveSelection?.text || activePage?.selectedText || '',
      pageTitle: activePage?.title || '',
      pageUrl: activePage?.url || '',
    });
    if (skill.prompt.includes('{{selection}}') && !liveSelection?.text && !activePage?.selectedText) {
      setInput(rendered);
      showToast('已填入模板，可直接发送或补充内容');
      window.setTimeout(() => {
        const ta = textareaRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      }, 30);
      return;
    }
    void sendMessage({
      overridePrompt: rendered,
      forceAgent: Boolean(skill.isAgentSkill),
      forceAttachCurrentPage: extra?.forceAttachCurrentPage,
    });
  };

  const handleStartRegionCrop = async () => {
    setActivePopover(null);
    if (!isExtensionRuntime()) {
      // If hosted inside our split-screen demo.html, activate the real crosshair cropper on the left webpage!
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'PRISMSIDE_DEMO_REQUEST_REGION_CROP' }, window.location.origin);
        showToast('请在左侧网页拖拽框选区域');
        return;
      }
      // Standalone preview fallback
      setLiveSelection({
        text: '不放回抽样的方差公式 Var(X) = np(1-p)(N-n)/(N-1) 中的 (N-n)/(N-1) 称为有限总体修正系数（FPC），当总体规模 N 远大于样本量 n 时趋近于 1。',
        pageTitle: '概率论与数理统计笔记',
        pageUrl: 'https://example.com/math/hypergeometric-variance',
        locked: false,
        updatedAt: Date.now(),
      });
      window.setTimeout(() => textareaRef.current?.focus(), 60);
      showToast('已模拟同步左侧划选内容');
      return;
    }
    const res = await startRegionSelectOnActiveTab();
    if (!res.ok) {
      showToast(res.error || '当前页面不支持框选区域');
    } else {
      showToast('请在左侧网页拖拽框选区域，松手即同步到此处');
    }
  };

  const handleToggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setIsListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (typeof SpeechRec !== 'function') {
      showToast('当前浏览器环境暂不支持语音识别');
      return;
    }
    try {
      const rec = new (SpeechRec as new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      })();
      rec.lang = 'zh-CN';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (e) => {
        const parts: string[] = [];
        for (let i = 0; i < e.results.length; i++) {
          const t = e.results[i]?.[0]?.transcript;
          if (t) parts.push(t);
        }
        const spoken = parts.join('').trim();
        if (spoken) {
          setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
          textareaRef.current?.focus();
        }
      };
      rec.onerror = () => {
        setIsListening(false);
        showToast('未能获取麦克风语音，请检查权限');
      };
      rec.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      showToast('启动语音输入失败');
    }
  };

  const handlePreviewMathShowcase = () => {
    const demoConv: Conversation = {
      id: uid('conv_demo'),
      title: '超几何分布方差推导与 FPC',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pageUrl: activePage?.url,
      pageTitle: activePage?.title,
      messages: [
        {
          id: uid('msg_u'),
          role: 'user',
          content: '请用示性随机变量分步推导超几何分布的方差，并解释有限总体修正系数（FPC）。',
          attachedPages: activePage
            ? [
                {
                  tabId: activePage.tabId,
                  title: activePage.title,
                  url: activePage.url,
                  charCount: activePage.charCount,
                },
              ]
            : undefined,
          createdAt: Date.now() - 2000,
        },
        {
          id: uid('msg_a'),
          role: 'assistant',
          content: DEMO_MATH_CONVERSATION_REPLY,
          providerId: activeProvider?.id || 'kimi',
          providerName: activeProvider?.shortName || 'Kimi',
          modelId: activeModel?.id || 'kimi-k2.5',
          modelName: activeModel?.name || 'Kimi K2.5',
          createdAt: Date.now(),
        },
      ],
    };
    setActiveConvId(demoConv.id);
    updateConversationsPersist((prev) => [demoConv, ...prev]);
  };

  const handleCaptureScreen = async () => {
    setActivePopover(null);
    try {
      const dataUrl = await captureVisibleTabScreenshot();
      setAttachedImages((prev) => [
        ...prev,
        { id: uid('img'), dataUrl, mimeType: 'image/png', name: '网页截图.png' },
      ]);
      showToast('已附带当前网页截图');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '截屏失败');
    }
  };

  const handleImageUpload = (files: FileList | null) => {
    if (!files) return;
    Array.from(files)
      .slice(0, 4)
      .forEach((file) => {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setAttachedImages((prev) => [
              ...prev,
              { id: uid('img'), dataUrl: reader.result as string, mimeType: file.type, name: file.name },
            ]);
          }
        };
        reader.readAsDataURL(file);
      });
  };

  const handleDocumentUpload = (files: FileList | null) => {
    if (!files) return;
    let skippedBinary = 0;
    Array.from(files)
      .slice(0, 4)
      .forEach((file) => {
        if (file.type.startsWith('image/')) {
          const dt = new DataTransfer();
          dt.items.add(file);
          handleImageUpload(dt.files);
          return;
        }
        const isText =
          file.type.startsWith('text/') ||
          file.type === 'application/json' ||
          file.type === 'application/xml' ||
          TEXT_UPLOAD_EXT_RE.test(file.name);
        if (!isText) {
          skippedBinary++;
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const content = typeof reader.result === 'string' ? reader.result : '';
          setAttachedFiles((prev) => [
            ...prev,
            {
              id: uid('file'),
              name: file.name,
              mimeType: file.type || 'text/plain',
              content: content.slice(0, 24000),
              size: file.size,
            },
          ]);
        };
        reader.readAsText(file);
      });
    if (skippedBinary > 0) {
      showToast('仅支持上传图片与纯文本/代码文件（PDF/压缩包请直接用浏览器打开后提问）');
    }
  };

  const openTabsPopover = async (forceOpen = false) => {
    if (!forceOpen && activePopover === 'tabs') {
      setActivePopover(null);
      return;
    }
    const tabs = await listOpenTabs(true);
    setOpenTabsList(tabs);
    setActivePopover('tabs');
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    if (val.trim().length > 0 && liveSelection && !liveSelection.locked) {
      setLiveSelection((prev) => (prev ? { ...prev, locked: true } : null));
    }
    if (val.startsWith('/') && val.length <= 24 && !val.endsWith('@')) {
      setActivePopover('skills');
    } else if (activePopover === 'skills' && !val.startsWith('/')) {
      setActivePopover(null);
    }
    if (val.endsWith('@')) {
      void openTabsPopover(true);
    }
  };

  const matchingSlashSkills = useMemo(() => {
    const q = input.startsWith('/') ? input.slice(1).trim().toLowerCase() : '';
    return skills.filter(
      (s) =>
        s.showInSlashMenu &&
        (!q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)),
    );
  }, [input, skills]);

  const messages = activeConversation?.messages || [];
  const userTurns: TurnNavItem[] = useMemo(() => {
    const out: TurnNavItem[] = [];
    for (const m of messages) {
      if (m.role === 'user') {
        const preview = m.content.replace(/\s+/g, ' ').trim().slice(0, 48) || '附件提问';
        out.push({ id: m.id, index: out.length, preview });
      }
    }
    return out;
  }, [messages]);
  const userTurnIndexById = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of userTurns) map.set(t.id, t.index);
    return map;
  }, [userTurns]);

  const handleCopyText = (text: string, customToast?: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    showToast(customToast || '已复制到剪贴板');
  };

  const togglePinModel = (providerId: string, modelId: string) => {
    const exists = settings.pinnedModels.some(
      (p) => p.providerId === providerId && p.modelId === modelId,
    );
    const nextPinned = exists
      ? settings.pinnedModels.filter(
          (p) => !(p.providerId === providerId && p.modelId === modelId),
        )
      : [{ providerId, modelId }, ...settings.pinnedModels];
    updateSettingsPersist({ ...settings, pinnedModels: nextPinned });
  };

  const safeWallpaperUrl =
    settings.appearance.wallpaperDataUrl &&
    /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(settings.appearance.wallpaperDataUrl)
      ? settings.appearance.wallpaperDataUrl
      : '';

  const backgroundLayers = (
    <>
      <div className="app-ambient-layer" />
      {safeWallpaperUrl && (
        <div
          className="app-wallpaper-layer"
          style={{
            backgroundImage: `url("${safeWallpaperUrl}")`,
            opacity: settings.appearance.wallpaperOpacity,
            filter: `blur(${settings.appearance.wallpaperBlur}px)`,
          }}
        />
      )}
    </>
  );

  const pendingTaskBanner = (pendingDownload || pendingConfirm || isBusy) ? (
    <div className="busy-subview-banner">
      <span>
        {pendingDownload
          ? '有文件下载正等待选择保存位置'
          : pendingConfirm
            ? '有网页操控操作正等待确认'
            : '当前对话正在生成或执行中'}
      </span>
      <button
        type="button"
        className="btn btn-xs btn-primary"
        onClick={() => {
          setSettingsProviderFocus(null);
          setView('chat');
        }}
      >
        返回处理
      </button>
    </div>
  ) : null;

  if (view === 'settings') {
    return (
      <div className="app-shell">
        {backgroundLayers}
        <div className="app-foreground">
          {toast && <div className="toast">{toast}</div>}
          {pendingTaskBanner}
          <ThemeStudioModal
            open={themeStudioOpen}
            settings={settings}
            onClose={() => setThemeStudioOpen(false)}
            onUpdateSettings={updateSettingsPersist}
          />
          <SettingsView
            providers={providers}
            settings={settings}
            skills={skills}
            scheduledTasks={scheduledTasks}
            conversations={conversations}
            conversationTrash={conversationTrash}
            ledgerStats={ledgerStats}
            activeConvId={activeConvId}
            activePageUrl={isExtensionRuntime() ? activePage?.url : undefined}
            initialProviderId={settingsProviderFocus}
            initialPage={settingsInitialPage}
            themeStudioOpen={themeStudioOpen}
            onBack={() => {
              setSettingsProviderFocus(null);
              setSettingsInitialPage('root');
              setView('chat');
            }}
            onOpenThemeStudio={() => setThemeStudioOpen(true)}
            onUpdateProviders={updateProvidersPersist}
            onUpdateSettings={updateSettingsPersist}
            onUpdateSkills={updateSkillsPersist}
            onUpdateScheduledTasks={updateScheduledTasksPersist}
            onRunScheduledTaskNow={handleRunScheduledTaskNow}
            onRunLedgerSweepNow={handleRunLedgerSweepNow}
            onEmptyConversationTrash={handleEmptyConversationTrash}
            onOpenConversation={(convId) => {
              if (isBusy) handleStop();
              setActiveConvId(convId);
              setSettingsInitialPage('root');
              setView('chat');
            }}
            onNotify={showToast}
          />
        </div>
      </div>
    );
  }

  if (view === 'skills') {
    return (
      <div className="app-shell">
        {backgroundLayers}
        <div className="app-foreground">
          {toast && <div className="toast">{toast}</div>}
          {pendingTaskBanner}
          <SkillsView
            skills={skills}
            draftSkill={draftSkill}
            isRecording={isRecording}
            onStartRecording={() => void toggleRecording()}
            onClearDraft={() => setDraftSkill(null)}
            onBack={() => setView('chat')}
            onSaveSkills={updateSkillsPersist}
            onRunSkill={(skill) => {
              if (isBusy) {
                showToast('请先等待或停止当前正在进行的回复');
                return;
              }
              handleRunSkill(skill);
            }}
          />
        </div>
      </div>
    );
  }

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  const canSend = Boolean(
    input.trim() || attachedImages.length > 0 || Boolean(syncedRegionImage) || attachedFiles.length > 0,
  );
  const isPdfTab = Boolean(activePage?.url && /\.pdf(?:$|\?|#)/i.test(activePage.url));
  const isRestrictedTab = Boolean(
    isExtensionRuntime() &&
      activePage?.url &&
      !/^https?:\/\//i.test(activePage.url) &&
      !/^file:\/\//i.test(activePage.url),
  );
  const needsSitePermission = Boolean(
    isExtensionRuntime() && tabPerm && !tabPerm.restricted && !tabPerm.hasHostPermission,
  );
  const showQuietContextRow = Boolean(
    (isExtensionRuntime() && (Boolean(activePage) || isPdfTab || isRestrictedTab || needsSitePermission)) ||
      extraTabs.length > 0 ||
      attachedFiles.length > 0,
  );

  return (
    <div
      className="app-shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer?.files?.length) {
          handleDocumentUpload(e.dataTransfer.files);
        }
      }}
    >
      {backgroundLayers}
      <div className="app-foreground chat-view-enter">
      {toast && <div className="toast">{toast}</div>}

      {lightboxImage && (
        <div
          className="image-lightbox-backdrop"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            className="lightbox-close-btn"
            title="关闭预览 (Esc)"
            onClick={() => setLightboxImage(null)}
          >
            <X size={16} />
          </button>
          <img
            src={lightboxImage}
            alt="放大预览"
            className="image-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      <ThemeStudioModal
        open={themeStudioOpen}
        settings={settings}
        onClose={() => setThemeStudioOpen(false)}
        onUpdateSettings={updateSettingsPersist}
      />

      <HistoryDrawer
        open={historyOpen}
        conversations={conversations}
        trash={conversationTrash}
        activeId={activeConvId}
        currentPageUrl={isExtensionRuntime() ? activePage?.url : undefined}
        onClose={() => setHistoryOpen(false)}
        onSelect={(id) => {
          if (isBusy && id !== activeConvId) handleStop();
          setActiveConvId(id);
        }}
        onNewChat={() => {
          if (isBusy) handleStop();
          setActiveConvId(null);
          setExtraTabs([]);
          setLiveSelection(null);
          setSyncedRegionImage(null);
        }}
        onTogglePin={(id) =>
          updateConversationsPersist((prev) =>
            prev.map((c) =>
              c.id === id ? { ...c, pinned: !c.pinned, archivedAt: !c.pinned ? undefined : c.archivedAt } : c,
            ),
          )
        }
        onToggleArchive={(id) => {
          const target = conversationsRef.current.find((c) => c.id === id);
          if (!target) return;
          const willArchive = typeof target.archivedAt !== 'number';
          updateConversationsPersist((prev) =>
            prev.map((c) =>
              c.id === id
                ? { ...c, archivedAt: willArchive ? Date.now() : undefined, pinned: willArchive ? false : c.pinned }
                : c,
            ),
          );
          showToast(
            willArchive
              ? `已归档（${settings.conversationLedger.archiveGraceHours} 小时后自动移入回收站，期间可撤回）`
              : '已取消归档，撤回自动清理计划',
          );
        }}
        onRename={(id, title) =>
          updateConversationsPersist((prev) =>
            prev.map((c) => (c.id === id ? { ...c, title } : c)),
          )
        }
        onDelete={(id) => {
          const target = conversationsRef.current.find((c) => c.id === id);
          if (activeConvId === id && isBusy) handleStop();
          if (target) {
            const nextTrash = moveConversationToTrash(
              target,
              conversationTrashRef.current,
              settings.conversationLedger,
            );
            updateTrashPersist(nextTrash);
            updateLedgerStatsPersist({
              ...ledgerStatsRef.current,
              totalMoved: ledgerStatsRef.current.totalMoved + 1,
            });
            showToast(`已移入回收站（${settings.conversationLedger.trashRetentionDays} 天内可一键还原）`);
          }
          updateConversationsPersist((prev) => prev.filter((c) => c.id !== id), true);
          if (activeConvId === id) setActiveConvId(null);
        }}
        onExport={handleExportMarkdown}
        onRestoreFromTrash={handleRestoreTrashItem}
        onPurgeTrashItem={(id) => {
          const entry = conversationTrashRef.current.find((t) => t.id === id);
          updateTrashPersist(conversationTrashRef.current.filter((t) => t.id !== id));
          if (entry) {
            updateLedgerStatsPersist({
              ...ledgerStatsRef.current,
              totalPurged: ledgerStatsRef.current.totalPurged + 1,
              reclaimedBytes: ledgerStatsRef.current.reclaimedBytes + (entry.estimatedBytes || 0),
            });
          }
          showToast('已彻底删除该会话');
        }}
        onEmptyTrash={handleEmptyConversationTrash}
        onOpenCleanupSettings={() => {
          setSettingsProviderFocus(null);
          setSettingsInitialPage('cleanup');
          setView('settings');
        }}
      />

      {/* Ultra-Minimal Floating Top Bar */}
      <header className="floating-top-bar">
        <div className="floating-top-group">
          <button
            type="button"
            className="circle-float-btn"
            title="新建对话"
            onClick={() => {
              if (isBusy) handleStop();
              setActiveConvId(null);
              setExtraTabs([]);
              setLiveSelection(null);
              setSyncedRegionImage(null);
              setMoreMenuOpen(false);
            }}
          >
            <Plus size={16} />
          </button>

          <button
            type="button"
            className="circle-float-btn"
            title="历史会话"
            onClick={() => {
              setMoreMenuOpen(false);
              setHistoryOpen(true);
            }}
          >
            <Clock size={15} />
            {conversations.length > 0 && <span className="float-dot-indicator" />}
          </button>

          <button
            type="button"
            className={`circle-float-btn ${isRecording ? 'recording' : moreMenuOpen ? 'accent-active' : ''}`}
            title="更多操作（录制技能 / 存为技能 / 导出）"
            onClick={() => setMoreMenuOpen((v) => !v)}
          >
            <MoreHorizontal size={15} />
          </button>

          {moreMenuOpen && (
            <div className="top-more-menu" onMouseLeave={() => setMoreMenuOpen(false)}>
              <button
                type="button"
                className="popover-item"
                onClick={() => {
                  setMoreMenuOpen(false);
                  void toggleRecording();
                }}
              >
                <div className="popover-item-left">
                  <CircleDot size={13} style={{ color: isRecording ? 'var(--negative)' : 'var(--accent)' }} />
                  <span>{isRecording ? '停止录制并保存' : '录制网页操作'}</span>
                </div>
              </button>
              <button
                type="button"
                className="popover-item"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setView('skills');
                }}
              >
                <div className="popover-item-left">
                  <Sparkles size={13} />
                  <span>管理技能库</span>
                </div>
              </button>
              {activeConversation && activeConversation.messages.length > 0 && (
                <>
                  <button
                    type="button"
                    className="popover-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleSaveConvAsSkill();
                    }}
                  >
                    <div className="popover-item-left">
                      <BookmarkPlus size={13} />
                      <span>存为技能</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="popover-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleExportMarkdown(activeConversation);
                    }}
                  >
                    <div className="popover-item-left">
                      <Download size={13} />
                      <span>导出 Markdown</span>
                    </div>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {activeConversation && messages.length > 0 && (
          <button
            type="button"
            className="floating-conv-pill"
            title={activeConversation.title}
            onClick={() => {
              setMoreMenuOpen(false);
              setHistoryOpen(true);
            }}
          >
            <span>{activeConversation.title}</span>
          </button>
        )}

        <div className="floating-top-group">
          <button
            type="button"
            className={`circle-float-btn ${themeStudioOpen ? 'accent-active' : ''}`}
            title={`主题外观（${getThemePreset(settings.appearance.presetId).name}）`}
            onClick={() => {
              setMoreMenuOpen(false);
              setThemeStudioOpen((v) => !v);
            }}
          >
            <Palette size={15} />
          </button>
          <button
            type="button"
            className="circle-float-btn"
            title="模型与扩展设置"
            onClick={() => {
              setMoreMenuOpen(false);
              setView('settings');
            }}
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {/* Scrollable Main Area */}
      <main
        ref={mainAreaRef}
        className="main-area"
        onScroll={handleMainScroll}
        onClick={() => moreMenuOpen && setMoreMenuOpen(false)}
      >
        {messages.length === 0 ? (
          <div className="welcome-stage">
            <div className="welcome-hero">
              <div className="welcome-emblem-wrap">
                <div className="welcome-emblem-halo" />
                <div className="welcome-emblem">
                  <PrismBrandIcon />
                </div>
              </div>
              <div className="welcome-copy">
                <h1 className="welcome-title">有什么可以帮到你？</h1>
                <p className="welcome-subtitle">
                  划选左侧文字或框选画面，右侧实时同步提问
                </p>
              </div>
            </div>

            <div className="welcome-action-grid">
              <button
                type="button"
                className="welcome-action-card"
                onClick={() => {
                  const targetSkillId = activePage?.video ? 'skill_summarize_video' : 'skill_summarize';
                  const s =
                    skills.find((k) => k.id === targetSkillId) ||
                    DEFAULT_SKILLS.find((k) => k.id === targetSkillId) ||
                    DEFAULT_SKILLS[0];
                  setAttachCurrentPage(true);
                  handleRunSkill(s, { forceAttachCurrentPage: true });
                }}
              >
                <span className="welcome-card-icon">
                  {activePage?.video ? <PlayCircle size={14} /> : <FileText size={14} />}
                </span>
                <span className="welcome-card-label">
                  {activePage?.video ? '视频总结' : '总结本页'}
                </span>
              </button>

              <button
                type="button"
                className="welcome-action-card"
                onClick={() => void handleStartRegionCrop()}
              >
                <span className="welcome-card-icon">
                  <Crop size={14} />
                </span>
                <span className="welcome-card-label">框选提问</span>
              </button>

              <button
                type="button"
                className="welcome-action-card"
                onClick={() => {
                  if (!isExtensionRuntime() && !hasAnyCloudKey) {
                    handlePreviewMathShowcase();
                  } else {
                    const s =
                      skills.find((k) => k.id === 'skill_solve_problem') ||
                      DEFAULT_SKILLS.find((k) => k.id === 'skill_solve_problem') ||
                      DEFAULT_SKILLS[0];
                    handleRunSkill(s);
                  }
                }}
              >
                <span className="welcome-card-icon">
                  <Sigma size={14} />
                </span>
                <span className="welcome-card-label">公式解题</span>
              </button>

              <button
                type="button"
                className="welcome-action-card"
                onClick={() => {
                  const s =
                    skills.find((k) => k.id === 'skill_agent_all_tabs') ||
                    DEFAULT_SKILLS.find((k) => k.id === 'skill_agent_all_tabs') ||
                    DEFAULT_SKILLS[0];
                  handleRunSkill(s);
                }}
              >
                <span className="welcome-card-icon">
                  <Layers size={14} />
                </span>
                <span className="welcome-card-label">跨页对比</span>
              </button>
            </div>

            {!hasAnyCloudKey && activeProvider?.id !== 'ollama' && (
              <button
                type="button"
                className="minimal-setup-link"
                onClick={() => setView('settings')}
              >
                粘贴 API Key 极速启用模型 →
              </button>
            )}
          </div>
        ) : (
          <div className={`chat-thread ${userTurns.length >= 2 ? 'has-turn-nav' : ''}`}>
            {messages.map((msg, idx) => (
              <MessageItem
                key={msg.id}
                message={msg}
                providers={providers}
                isLastAssistant={idx === lastAssistantIdx}
                isBusy={isBusy}
                userTurnIndex={userTurnIndexById.get(msg.id)}
                highlighted={highlightedMsgId === msg.id}
                onCopy={handleCopyText}
                onRegenerate={handleRegenerate}
                onEditResend={handleEditResend}
                onPreviewImage={(url) => setLightboxImage(url)}
                onQuickFollowUp={(q) => void sendMessage({ overridePrompt: q })}
                onInsertToPage={
                  isExtensionRuntime()
                    ? (text) => {
                        void insertTextIntoActiveTab(text, activePage?.tabId).then((res) => {
                          if (!res.ok) navigator.clipboard?.writeText(text).catch(() => {});
                          showToast(res.result);
                        });
                      }
                    : undefined
                }
                onSeekVideo={(seconds) => {
                  void seekActiveTabVideo(seconds, activePage?.tabId).then((res) => {
                    showToast(res.ok ? `已跳转至视频 ${formatTimestamp(seconds)}` : res.result);
                  });
                }}
              />
            ))}
            {(userTurns.length >= 2 || isBusy) && <div className="chat-thread-tail-spacer" />}
            <div ref={threadEndRef} />
          </div>
        )}
      </main>

      {/* Kimi-inspired minimalist left quick-jump rail */}
      <TurnNavigator
        turns={userTurns}
        activeTurnIndex={activeTurnIndex}
        onJumpToTurn={(msgId) => scrollToMessageId(msgId, { behavior: 'smooth', pulse: true })}
        onScrollTop={() => {
          isAtBottomRef.current = false;
          mainAreaRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onScrollBottom={() => {
          isAtBottomRef.current = true;
          setShowScrollBottom(false);
          threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }}
      />

      {showScrollBottom && messages.length > 0 && !pendingDownload && !pendingConfirm && (
        <button
          type="button"
          className="scroll-bottom-btn"
          title="回到底部"
          onClick={() => {
            isAtBottomRef.current = true;
            setShowScrollBottom(false);
            threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
          }}
        >
          <ArrowDown size={15} />
        </button>
      )}

      {/* Action Recorder Live Bar */}
      {isRecording && (
        <div className="recorder-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <CircleDot size={14} style={{ color: 'var(--negative)', flexShrink: 0 }} />
            <span style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              正在跨页录制操作 · 已捕获 {recordedActions.length} 步
            </span>
          </div>
          <button
            type="button"
            className="btn btn-danger btn-xs"
            onClick={() => void toggleRecording()}
          >
            停止并存为技能
          </button>
        </div>
      )}

      {/* Interactive Download Destination Card */}
      {pendingDownload && (() => {
        const currentPendingId = pendingDownload.id;
        const dlMeta = summarizeDownloadAction(pendingDownload.action);
        const isSingle = dlMeta.count <= 1;
        const isPicking = Boolean(pendingDownload.picking);
        const savedDir = pendingDownload.savedDir;
        const previewLine =
          dlMeta.previewNames.length > 0
            ? `${dlMeta.previewNames.join('、')}${dlMeta.count > dlMeta.previewNames.length ? ` 等 ${dlMeta.count} 个文件` : ''}`
            : describeAgentAction(pendingDownload.action);

        const handlePickFolderAndDownload = () => {
          if (isPicking) return;
          setPendingDownload((cur) =>
            cur && cur.id === currentPendingId ? { ...cur, picking: true, hint: undefined } : cur,
          );
          void pickLocalDownloadDirectory().then((res) => {
            if (res.ok && res.handle) {
              pendingDownload.resolve({
                kind: 'proceed',
                saveOpts: { mode: 'directory', directoryHandle: res.handle },
                rememberForTurn: true,
              });
            } else {
              setPendingDownload((cur) =>
                cur && cur.id === currentPendingId
                  ? { ...cur, picking: false, hint: res.error }
                  : cur,
              );
            }
          });
        };

        const handleUseSavedDir = () => {
          if (isPicking) return;
          setPendingDownload((cur) =>
            cur && cur.id === currentPendingId ? { ...cur, picking: true, hint: undefined } : cur,
          );
          void authorizeSavedDirectory().then((res) => {
            if (res.ok && res.handle) {
              pendingDownload.resolve({
                kind: 'proceed',
                saveOpts: { mode: 'directory', directoryHandle: res.handle },
                rememberForTurn: true,
              });
            } else {
              setPendingDownload((cur) =>
                cur && cur.id === currentPendingId
                  ? { ...cur, picking: false, hint: res.error || '请重新选择目标文件夹' }
                  : cur,
              );
            }
          });
        };

        return (
          <div className="download-dest-card">
            <div className="download-dest-head">
              <div className="download-dest-title">
                <FolderDown size={14} />
                <span>选择保存位置</span>
                <span className="badge-neutral">{dlMeta.count} 个文件</span>
                {dlMeta.subfolder && <span className="badge-teal">{dlMeta.subfolder}</span>}
              </div>
              <div className="download-dest-dismiss">
                <button
                  type="button"
                  className="dl-text-action"
                  disabled={isPicking}
                  onClick={() => pendingDownload.resolve({ kind: 'skip' })}
                >
                  跳过
                </button>
                <button
                  type="button"
                  className="dl-text-action danger"
                  onClick={() => pendingDownload.resolve({ kind: 'stop' })}
                >
                  停止
                </button>
              </div>
            </div>

            <div className="download-dest-files" title={previewLine}>
              {previewLine}
            </div>

            {dlMeta.count > MAX_BATCH_DOWNLOAD_ITEMS && (
              <div className="download-dest-hint">
                共 {dlMeta.count} 个文件，单次将先下载前 {MAX_BATCH_DOWNLOAD_ITEMS} 个（剩余可继续下载）。
              </div>
            )}

            {pendingDownload.hint && (
              <div className="download-dest-hint">{pendingDownload.hint}</div>
            )}

            <div className="download-dest-actions">
              {isSingle ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    disabled={isPicking}
                    title="弹出系统另存为窗口，可直接存到桌面或任意位置（不触发 IDM）"
                    onClick={() =>
                      pendingDownload.resolve({
                        kind: 'proceed',
                        saveOpts: { mode: 'save_as' },
                        rememberForTurn: false,
                      })
                    }
                  >
                    <Download size={12} />
                    <span>另存为…</span>
                  </button>
                  {savedDir && (
                    <button
                      type="button"
                      className="btn btn-xs"
                      disabled={isPicking}
                      title={`直接写入上次选过的「${savedDir.name}」文件夹`}
                      onClick={handleUseSavedDir}
                    >
                      <FolderOpen size={12} />
                      <span className="btn-label-truncate">存到「{savedDir.name}」</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={isPicking}
                    onClick={handlePickFolderAndDownload}
                  >
                    <FolderOpen size={12} />
                    <span>{savedDir ? '换文件夹' : '选文件夹'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={isPicking}
                    onClick={() =>
                      pendingDownload.resolve({
                        kind: 'proceed',
                        saveOpts: { mode: 'browser_default' },
                        rememberForTurn: true,
                      })
                    }
                  >
                    <span>默认目录</span>
                  </button>
                </>
              ) : (
                <>
                  {savedDir ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        disabled={isPicking}
                        title={`直接写入「${savedDir.name}」文件夹`}
                        onClick={handleUseSavedDir}
                      >
                        <FolderOpen size={12} />
                        <span className="btn-label-truncate">存到「{savedDir.name}」</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={isPicking}
                        onClick={handlePickFolderAndDownload}
                      >
                        <span>换文件夹</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={isPicking}
                      onClick={handlePickFolderAndDownload}
                    >
                      <FolderOpen size={12} />
                      <span>选择文件夹并下载</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={isPicking}
                    onClick={() =>
                      pendingDownload.resolve({
                        kind: 'proceed',
                        saveOpts: { mode: 'browser_default' },
                        rememberForTurn: true,
                      })
                    }
                  >
                    <span>默认下载目录</span>
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Human-in-the-loop Agent Confirmation Card */}
      {pendingConfirm && (
        <div className="agent-confirm-card">
          <div className="agent-confirm-title">
            <ShieldAlert size={14} />
            <span>全页面操控 · 请求确认</span>
          </div>
          <div className="agent-confirm-desc">{describeAgentAction(pendingConfirm.action)}</div>
          <div className="agent-confirm-actions">
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => pendingConfirm.resolve('allow_all')}
            >
              本轮全部允许
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => pendingConfirm.resolve('allow')}
            >
              仅本次
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => pendingConfirm.resolve('skip')}
            >
              跳过
            </button>
            <button
              type="button"
              className="btn btn-danger btn-xs"
              onClick={() => pendingConfirm.resolve('stop')}
            >
              停止
            </button>
          </div>
        </div>
      )}

      {/* Composer Dock */}
      <footer className="composer-dock">
        <div className="composer-dock-inner">
        {/* Popover: @ Multi-Tab Selector */}
        {activePopover === 'tabs' && (
          <div className="floating-popover">
            <div className="popover-group-title" style={{ padding: '8px 12px 4px' }}>
              <span>@ 选择要引用或操控的标签页 ({openTabsList.length})</span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-xs"
                  style={{ height: 22, fontSize: 11 }}
                  onClick={() => {
                    const allSelected = extraTabs.length === openTabsList.length;
                    setExtraTabs(allSelected ? [] : [...openTabsList]);
                    if (input.endsWith('@')) setInput((prev) => prev.slice(0, -1));
                  }}
                >
                  {extraTabs.length === openTabsList.length ? '清空' : '全选所有页'}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={() => setActivePopover(null)}
                >
                  <X size={13} />
                </button>
              </div>
            </div>
            <div className="popover-list">
              {openTabsList.map((tab) => {
                const already = extraTabs.some((t) => t.id === tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    className={`popover-item ${already ? 'active' : ''}`}
                    onClick={() => {
                      if (already) {
                        setExtraTabs((prev) => prev.filter((t) => t.id !== tab.id));
                      } else {
                        setExtraTabs((prev) => [...prev, tab]);
                      }
                      if (input.endsWith('@')) setInput((prev) => prev.slice(0, -1));
                    }}
                  >
                    <div className="popover-item-left">
                      <Globe size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="popover-item-name">
                          {tab.active ? '[当前] ' : ''}
                          {tab.title}
                        </div>
                        <div className="popover-item-sub">{tab.url}</div>
                      </div>
                    </div>
                    {already && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Popover: / Skills & Recording */}
        {activePopover === 'skills' && (
          <div className="floating-popover">
            <div className="popover-group-title" style={{ padding: '8px 12px 4px' }}>
              <span>调用技能或快捷指令</span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-xs"
                  style={{ height: 22, fontSize: 11 }}
                  onClick={() => {
                    setActivePopover(null);
                    setView('skills');
                  }}
                >
                  管理技能库
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={() => setActivePopover(null)}
                >
                  <X size={13} />
                </button>
              </div>
            </div>
            <div className="popover-list">
              {matchingSlashSkills.length === 0 ? (
                <div style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: 'var(--ink-subtle)' }}>
                  暂无匹配的快捷技能，点击右上角「管理技能库」新建或恢复默认
                </div>
              ) : (
                matchingSlashSkills.map((skill) => (
                <button
                  key={skill.id}
                  type="button"
                  className="popover-item"
                  onClick={() => {
                    setActivePopover(null);
                    if (input.startsWith('/')) setInput('');
                    handleRunSkill(skill);
                  }}
                >
                  <div className="popover-item-left">
                    {skill.isAgentSkill ? (
                      <Bot size={13} style={{ color: 'var(--shield)', flexShrink: 0 }} />
                    ) : (
                      <Sparkles size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="popover-item-name">/{skill.name}</div>
                      <div className="popover-item-sub">{skill.description}</div>
                    </div>
                  </div>
                  {skill.isAgentSkill && <span className="badge-amber">Agent</span>}
                </button>
              ))
              )}
            </div>
          </div>
        )}

        {/* Quiet Single-Line Context Row (Real Extension Page / PDF Hint / Attached Tabs & Files) */}
        {showQuietContextRow && (
          <div className="quiet-context-row">
            {isExtensionRuntime() && isPdfTab ? (
              <button
                type="button"
                className="quiet-context-tag attached"
                title="Chrome 内置 PDF 页面可一键框选画面提问"
                onClick={() => void handleStartRegionCrop()}
              >
                <Crop size={11} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <span>PDF 页面 · 点击框选区域或整屏截图提问</span>
              </button>
            ) : isExtensionRuntime() && isRestrictedTab ? (
              <span className="quiet-context-tag" title="浏览器系统页面无法读取正文，可直接对话或 @ 引用其他标签页">
                <Globe size={11} style={{ flexShrink: 0 }} />
                <span>浏览器内置页 · 可直接对话或 @ 引用其他网页</span>
              </span>
            ) : isExtensionRuntime() && tabPerm && !tabPerm.restricted && !tabPerm.hasHostPermission ? (
              <div className="perm-alert-strip">
                <div className="perm-alert-text">
                  <ShieldAlert size={12} style={{ color: 'var(--shield)', flexShrink: 0, marginTop: 1 }} />
                  <div style={{ minWidth: 0 }}>
                    <div className="perm-alert-title">
                      未授权访问 {safeHostnameLabel(tabPerm.origin, tabPerm.url)}
                    </div>
                    {tabPerm.reason && (
                      <div className="perm-alert-reason">{tabPerm.reason}</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-xs btn-shield"
                  style={{ height: 24, padding: '0 8px', fontSize: 11, flexShrink: 0 }}
                  onClick={() => void handleGrantSiteAccess()}
                >
                  去开启
                </button>
              </div>
            ) : isExtensionRuntime() ? (
              <div className="quiet-page-pill-wrap">
                <button
                  type="button"
                  className={`quiet-context-tag ${attachCurrentPage ? 'attached' : ''}`}
                  title={
                    attachCurrentPage
                      ? '已关联当前网页正文（点击可暂时取消关联）'
                      : '点击重新关联当前网页正文'
                  }
                  onClick={() => setAttachCurrentPage((v) => !v)}
                >
                  {activePage?.video ? (
                    <PlayCircle
                      size={11}
                      style={{ color: attachCurrentPage ? 'var(--accent)' : 'var(--ink-subtle)', flexShrink: 0 }}
                    />
                  ) : (
                    <Globe
                      size={11}
                      style={{ color: attachCurrentPage ? 'var(--accent)' : 'var(--ink-subtle)', flexShrink: 0 }}
                    />
                  )}
                  <span>
                    {attachCurrentPage
                      ? activePage?.video
                        ? `${activePage.video.hasTranscript ? `视频字幕(${activePage.video.subtitleLang || '已提取'})` : '视频页'} · ${activePage.title}`
                        : `当前页 · ${activePage?.title || '已关联'}`
                      : '未关联当前页'}
                  </span>
                </button>
                <button
                  type="button"
                  className="quiet-refresh-btn"
                  title="重新读取当前网页内容"
                  onClick={() => {
                    void refreshActivePage().then(() => showToast('已重新读取当前网页内容'));
                  }}
                >
                  <RefreshCw size={10} />
                </button>
              </div>
            ) : null}

            {extraTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className="quiet-context-tag attached"
                title={t.url}
                onClick={() => setExtraTabs((prev) => prev.filter((item) => item.id !== t.id))}
              >
                <AtSign size={10} />
                <span>{t.title}</span>
                <X size={10} />
              </button>
            ))}

            {attachedFiles.map((f) => (
              <button
                key={f.id}
                type="button"
                className="quiet-context-tag attached"
                title={f.name}
                onClick={() => setAttachedFiles((prev) => prev.filter((item) => item.id !== f.id))}
              >
                <FileCode2 size={10} />
                <span>{f.name}</span>
                <X size={10} />
              </button>
            ))}
          </div>
        )}

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css,.xml,.yaml,.yml,.log,image/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            handleDocumentUpload(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Sleek Matte Composer Box */}
        <div
          className={`composer-box ${settings.browserControlMode !== 'off' ? 'control-active' : ''}`}
        >
          <SelectionSyncCard
            selection={liveSelection}
            syncedImage={syncedRegionImage}
            onToggleLock={() =>
              setLiveSelection((prev) => (prev ? { ...prev, locked: !prev.locked } : null))
            }
            onClearSelection={() => setLiveSelection(null)}
            onClearSyncedImage={() => setSyncedRegionImage(null)}
            onPreviewImage={(url) => setLightboxImage(url)}
          />

          {attachedImages.length > 0 && (
            <div className="composer-attachments-row">
              {attachedImages.map((img) => (
                <div key={img.id} className="composer-img-wrap">
                  <img src={img.dataUrl} alt={img.name || '附图'} />
                  <button
                    type="button"
                    className="composer-img-remove"
                    onClick={() =>
                      setAttachedImages((prev) => prev.filter((i) => i.id !== img.id))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="composer-textarea"
            rows={1}
            placeholder={
              liveSelection || syncedRegionImage
                ? '针对引用内容提问…'
                : '问点什么，@ 选标签页，/ 用技能'
            }
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const imgFiles: File[] = [];
              for (const item of Array.from(items)) {
                if (item.type.startsWith('image/')) {
                  const file = item.getAsFile();
                  if (file) imgFiles.push(file);
                }
              }
              if (imgFiles.length > 0) {
                const dt = new DataTransfer();
                imgFiles.forEach((f) => dt.items.add(f));
                handleImageUpload(dt.files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendMessage();
              }
            }}
          />

          <div className="composer-footer">
            {/* Left: Single Orbital Palette Trigger — blooms radially on hover like a painter's palette */}
            <div className="composer-tools-left">
              <RadialPaletteMenu
                browserControlMode={settings.browserControlMode}
                hasSyncedImage={Boolean(syncedRegionImage)}
                hasAttachments={attachedImages.length > 0 || attachedFiles.length > 0}
                extraTabsCount={extraTabs.length}
                onStartRegionCrop={() => void handleStartRegionCrop()}
                onCaptureScreen={() => void handleCaptureScreen()}
                onUploadFileOrImage={() => fileInputRef.current?.click()}
                onOpenTabs={() => void openTabsPopover()}
                onOpenSkills={() => setActivePopover('skills')}
                onCycleControlMode={() => {
                  const next: BrowserControlMode =
                    settings.browserControlMode === 'off'
                      ? 'ask'
                      : settings.browserControlMode === 'ask'
                        ? 'auto'
                        : 'off';
                  setControlMode(next);
                }}
              />
            </div>

            {/* Right: High-Frequency Actions — Model Picker | Voice Input | Send */}
            <div className="composer-tools-right">
              {contextUsage.ratio > 0.65 && (
                <ContextUsageRing ratio={contextUsage.ratio} label={contextUsage.label} />
              )}

              <ModelPicker
                providers={providers}
                activeProviderId={activeProvider?.id || settings.activeProviderId}
                activeModelId={activeModel?.id || settings.activeModelId}
                pinnedModels={settings.pinnedModels}
                onOpenChange={(isOpen) => {
                  if (isOpen) setActivePopover(null);
                }}
                onSelect={(providerId, modelId) => {
                  updateSettingsPersist({
                    ...settings,
                    activeProviderId: providerId,
                    activeModelId: modelId,
                  });
                }}
                onTogglePin={togglePinModel}
                onOpenSettings={(pid) => {
                  setSettingsProviderFocus(pid || null);
                  setView('settings');
                }}
              />

              <button
                type="button"
                className={`icon-btn voice-btn ${isListening ? 'listening' : ''}`}
                title={isListening ? '点击停止语音输入' : '语音输入'}
                onClick={handleToggleVoiceInput}
              >
                {isListening ? <MicOff size={15} /> : <Mic size={15} />}
              </button>

              {isBusy ? (
                <button
                  type="button"
                  className="send-circle-btn stop"
                  title="停止生成"
                  onClick={handleStop}
                >
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  className={`send-circle-btn ${canSend ? 'ready' : ''}`}
                  title="发送 (Enter)"
                  disabled={!canSend}
                  onClick={() => void sendMessage()}
                >
                  <ArrowUp size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
        </div>
      </footer>
      </div>
    </div>
  );
};
