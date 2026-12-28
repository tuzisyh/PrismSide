import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDriveDownload,
  History,
  KeyRound,
  Loader2,
  MousePointerClick,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_CONVERSATION_LEDGER,
  formatBytesBrief,
  getLifecycleLabel,
  planConversationSweep,
  sanitizeLedgerConfig,
  type ConversationSweepPlan,
} from '../../shared/conversationLedger';
import { fetchProviderModels, testProviderConnection } from '../../shared/llmClient';
import { createCustomProvider, DEFAULT_PROVIDERS, detectProviderFromApiKey } from '../../shared/providers';
import { DEFAULT_SETTINGS } from '../../shared/storage';
import { DEFAULT_APPEARANCE, getThemePreset } from '../../shared/themes';
import type {
  AppSettings,
  Conversation,
  ConversationLedgerStats,
  ConversationTrashEntry,
  PromptSkill,
  ProviderConfig,
  ProviderProtocol,
  ScheduledTask,
} from '../../shared/types';
import { openExtensionPermissionPage, requestSiteAccessPermission } from '../bridge';
import {
  clearLocalDownloadDirectory,
  getSavedDownloadDirInfo,
  pickLocalDownloadDirectory,
} from '../localSave';
import { SettingsScheduleTab } from './SettingsScheduleTab';
import { SettingsSkillTab } from './SettingsSkillTab';

type SettingsRoute =
  | { page: 'root' }
  | { page: 'providers' }
  | { page: 'provider-detail'; providerId: string }
  | { page: 'skills' }
  | { page: 'schedules' }
  | { page: 'browsing' }
  | { page: 'model-params' }
  | { page: 'cleanup' }
  | { page: 'backup' };

interface SettingsViewProps {
  providers: ProviderConfig[];
  settings: AppSettings;
  skills: PromptSkill[];
  scheduledTasks: ScheduledTask[];
  conversations: Conversation[];
  conversationTrash: ConversationTrashEntry[];
  ledgerStats: ConversationLedgerStats;
  activeConvId?: string | null;
  activePageUrl?: string;
  initialProviderId?: string | null;
  initialPage?: 'root' | 'cleanup';
  themeStudioOpen?: boolean;
  onBack: () => void;
  onOpenThemeStudio: () => void;
  onUpdateProviders: (
    providers: ProviderConfig[] | ((prev: ProviderConfig[]) => ProviderConfig[]),
  ) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onUpdateSkills: (skills: PromptSkill[]) => void;
  onUpdateScheduledTasks: (tasks: ScheduledTask[]) => void;
  onRunScheduledTaskNow: (taskId: string) => Promise<void>;
  onRunLedgerSweepNow: () => void;
  onEmptyConversationTrash: () => void;
  onOpenConversation: (conversationId: string) => void;
  onNotify: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  providers,
  settings,
  skills,
  scheduledTasks,
  conversations,
  conversationTrash,
  ledgerStats,
  activeConvId,
  activePageUrl,
  initialProviderId,
  initialPage,
  themeStudioOpen = false,
  onBack,
  onOpenThemeStudio,
  onUpdateProviders,
  onUpdateSettings,
  onUpdateSkills,
  onUpdateScheduledTasks,
  onRunScheduledTaskNow,
  onRunLedgerSweepNow,
  onEmptyConversationTrash,
  onOpenConversation,
  onNotify,
}) => {
  const importConfigRef = useRef<HTMLInputElement>(null);
  const [previewPlan, setPreviewPlan] = useState<ConversationSweepPlan | null>(null);

  // Authentic iOS / Raycast navigation stack
  const [stack, setStack] = useState<SettingsRoute[]>(() =>
    initialProviderId
      ? [{ page: 'root' }, { page: 'providers' }, { page: 'provider-detail', providerId: initialProviderId }]
      : initialPage === 'cleanup'
        ? [{ page: 'root' }, { page: 'cleanup' }]
        : [{ page: 'root' }],
  );

  const currentRoute = stack[stack.length - 1];
  const pushRoute = (route: SettingsRoute) => setStack((prev) => [...prev, route]);
  const popRoute = () => {
    if (stack.length <= 1) {
      onBack();
    } else {
      setStack((prev) => prev.slice(0, -1));
    }
  };

  // Raycast-style Escape pops one level cleanly (yields when Theme Studio modal is open above Settings)
  useEffect(() => {
    if (themeStudioOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        if (stack.length > 1) {
          setStack((prev) => prev.slice(0, -1));
        } else {
          onBack();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [stack.length, onBack, themeStudioOpen]);

  // Global root search
  const [rootSearch, setRootSearch] = useState('');

  // Provider state (initialize quickProviderId from first cloud provider, never `ollama`)
  const defaultCloudProviderId = useMemo(() => {
    const active = providers.find((p) => p.id === settings.activeProviderId && !p.noKeyRequired);
    if (active) return active.id;
    return providers.find((p) => !p.noKeyRequired)?.id || 'kimi';
  }, [providers, settings.activeProviderId]);

  const [quickKey, setQuickKey] = useState('');
  const [quickProviderId, setQuickProviderId] = useState<string>(defaultCloudProviderId);
  const [quickConnecting, setQuickConnecting] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customProtocol, setCustomProtocol] = useState<ProviderProtocol>('openai');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customModelsText, setCustomModelsText] = useState('');

  // Provider detail state
  const [showKeyMap, setShowKeyMap] = useState<Record<string, boolean>>({});
  const [newModelInput, setNewModelInput] = useState<Record<string, string>>({});
  const [testingMap, setTestingMap] = useState<
    Record<string, { loading: boolean; ok?: boolean; message?: string; latencyMs?: number }>
  >({});
  const [fetchingModelsId, setFetchingModelsId] = useState<string | null>(null);
  const [maxTokensDraft, setMaxTokensDraft] = useState(String(settings.maxTokens));

  // Skills & Schedules sub-triggers
  const [showSkillImporter, setShowSkillImporter] = useState(false);
  const [scheduleCreateTick, setScheduleCreateTick] = useState(0);
  const [savedDownloadDir, setSavedDownloadDir] = useState<{ name: string; granted: boolean } | null>(null);

  useEffect(() => {
    setMaxTokensDraft(String(settings.maxTokens));
  }, [settings.maxTokens]);

  // Reset transient sub-page triggers when navigating away so returning never auto-opens old editors
  useEffect(() => {
    if (currentRoute.page !== 'schedules') setScheduleCreateTick(0);
    if (currentRoute.page !== 'skills') setShowSkillImporter(false);
    if (currentRoute.page !== 'providers') setShowCustomForm(false);
    void getSavedDownloadDirInfo().then(setSavedDownloadDir);
  }, [currentRoute.page]);

  const patchProvider = (id: string, patch: Partial<ProviderConfig>) => {
    onUpdateProviders((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const isProviderReady = (p: ProviderConfig) => Boolean(p.apiKey.trim() || p.noKeyRequired);
  const readyCount = providers.filter(isProviderReady).length;
  const activeProvider = providers.find((p) => p.id === settings.activeProviderId) || providers[0];
  const activeModel = activeProvider?.models.find((m) => m.id === settings.activeModelId);
  const activeSchedulesCount = scheduledTasks.filter((t) => t.enabled).length;

  const detectedQuickMatch = detectProviderFromApiKey(quickKey);

  const handleQuickKeyChange = (val: string) => {
    setQuickKey(val);
    const detected = detectProviderFromApiKey(val);
    if (detected) setQuickProviderId(detected.providerId);
  };

  const handleQuickKeyConnect = async () => {
    const trimmed = quickKey.trim();
    if (!trimmed) return;
    const target = providers.find((p) => p.id === quickProviderId);
    if (!target) return;
    setQuickConnecting(true);
    const updatedProvider: ProviderConfig = {
      ...target,
      apiKey: trimmed,
      enabled: true,
    };
    onUpdateProviders(providers.map((p) => (p.id === target.id ? updatedProvider : p)));
    const modelId = updatedProvider.defaultModelId || updatedProvider.models[0]?.id || '';
    onUpdateSettings({
      ...settings,
      activeProviderId: updatedProvider.id,
      activeModelId: modelId,
    });
    setQuickKey('');
    const result = await testProviderConnection(updatedProvider);
    setTestingMap((prev) => ({
      ...prev,
      [updatedProvider.id]: {
        loading: false,
        ok: result.ok,
        message: result.message,
        latencyMs: result.latencyMs,
      },
    }));
    setQuickConnecting(false);
    pushRoute({ page: 'provider-detail', providerId: updatedProvider.id });
    onNotify(result.ok ? `已启用 ${updatedProvider.shortName} · ${modelId}` : result.message);
  };

  const handleAddModel = (provider: ProviderConfig) => {
    const raw = (newModelInput[provider.id] || '').trim();
    if (!raw) return;
    if (provider.models.some((m) => m.id === raw)) {
      onNotify('该模型 ID 已存在');
      return;
    }
    patchProvider(provider.id, { models: [...provider.models, { id: raw, name: raw }] });
    setNewModelInput((prev) => ({ ...prev, [provider.id]: '' }));
  };

  const handleRemoveModel = (provider: ProviderConfig, modelId: string) => {
    const remaining = provider.models.filter((m) => m.id !== modelId);
    if (remaining.length === 0) {
      onNotify('每个厂商至少保留 1 个模型');
      return;
    }
    const nextDefault = provider.defaultModelId === modelId ? remaining[0].id : provider.defaultModelId;
    patchProvider(provider.id, {
      models: remaining,
      defaultModelId: nextDefault,
    });
    if (settings.activeProviderId === provider.id && settings.activeModelId === modelId) {
      onUpdateSettings({
        ...settings,
        activeModelId: nextDefault,
      });
    }
  };

  const handleTest = async (provider: ProviderConfig) => {
    setTestingMap((prev) => ({ ...prev, [provider.id]: { loading: true } }));
    const result = await testProviderConnection(provider);
    setTestingMap((prev) => ({
      ...prev,
      [provider.id]: {
        loading: false,
        ok: result.ok,
        message: result.message,
        latencyMs: result.latencyMs,
      },
    }));
  };

  const handleFetchModels = async (provider: ProviderConfig) => {
    setFetchingModelsId(provider.id);
    try {
      const fetched = await fetchProviderModels(provider);
      if (fetched.length === 0) {
        onNotify('未获取到远程模型列表');
        return;
      }
      let added = 0;
      onUpdateProviders((prev) =>
        prev.map((p) => {
          if (p.id !== provider.id) return p;
          const existingMap = new Map(p.models.map((m) => [m.id, m]));
          const merged = [...p.models];
          for (const m of fetched) {
            if (!existingMap.has(m.id)) {
              merged.push(m);
              added++;
            }
          }
          return { ...p, models: merged };
        }),
      );
      onNotify(`同步完成：新增 ${added} 个模型`);
    } catch (err) {
      onNotify(`拉取失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setFetchingModelsId(null);
    }
  };

  const handleCreateCustom = () => {
    if (!customName.trim() || !customBaseUrl.trim()) {
      onNotify('请填写厂商名称和 Base URL');
      return;
    }
    const modelIds = customModelsText
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const created = createCustomProvider({
      name: customName,
      protocol: customProtocol,
      baseUrl: customBaseUrl,
      apiKey: customApiKey,
      modelIds,
    });
    onUpdateProviders([...providers, created]);
    setShowCustomForm(false);
    setCustomName('');
    setCustomBaseUrl('');
    setCustomApiKey('');
    setCustomModelsText('');
    pushRoute({ page: 'provider-detail', providerId: created.id });
    onNotify(`已添加「${created.name}」`);
  };

  // Global search results (Raycast-style quick jump across providers & settings sections)
  const searchResults = useMemo(() => {
    const q = rootSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ id: string; title: string; sub: string; onSelect: () => void }> = [];

    const sectionEntries = [
      { id: 'sec-providers', title: '模型与厂商', sub: 'API Key、Base URL、自定义网关、模型拉取', keys: '模型 厂商 api key openai claude gemini kimi deepseek ollama', route: { page: 'providers' } as SettingsRoute },
      { id: 'sec-skills', title: '技能与市场', sub: '安装 SKILL.md、GitHub 技能、精选市场', keys: '技能 skill 市场 安装 导入 导出 提示词', route: { page: 'skills' } as SettingsRoute },
      { id: 'sec-schedules', title: '定时任务', sub: '每日早报、周期巡检、桌面通知', keys: '定时 闹钟 任务 巡检 通知 alarm schedule', route: { page: 'schedules' } as SettingsRoute },
      { id: 'sec-browsing', title: '划词与整页操控', sub: '划词工具栏、悬浮条、下载保存位置、操控权限', keys: '划词 悬浮 操控 agent 域名 网页 权限 下载 桌面 文件夹 另存为 idm 保存位置', route: { page: 'browsing' } as SettingsRoute },
      { id: 'sec-params', title: '对话与模型参数', sub: '阅读宽度、系统提示词、温度 Temperature、最大 Token', keys: '提示词 system prompt 温度 temperature token 字数 阅读 宽度 居中 收窄 边距', route: { page: 'model-params' } as SettingsRoute },
      { id: 'sec-cleanup', title: '历史清理与台账', sub: '类 settle-ledger 生命周期自动清理、回收站与反悔保护', keys: '历史 清理 回收站 归档 台账 自动清理 settle ledger 过期 保留', route: { page: 'cleanup' } as SettingsRoute },
      { id: 'sec-backup', title: '数据备份与快捷键', sub: 'JSON 脱敏导出、恢复配置、Alt+K/S/A', keys: '备份 导出 导入 恢复 快捷键 markdown frontmatter', route: { page: 'backup' } as SettingsRoute },
    ];

    for (const s of sectionEntries) {
      if (s.title.toLowerCase().includes(q) || s.sub.toLowerCase().includes(q) || s.keys.includes(q)) {
        results.push({
          id: s.id,
          title: s.title,
          sub: s.sub,
          onSelect: () => {
            setRootSearch('');
            pushRoute(s.route);
          },
        });
      }
    }

    for (const p of providers) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.shortName.toLowerCase().includes(q) ||
        p.models.some((m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      ) {
        results.push({
          id: `prov-${p.id}`,
          title: p.name,
          sub: isProviderReady(p) ? `已就绪 · ${p.models.length} 模型` : '点击配置 API Key',
          onSelect: () => {
            setRootSearch('');
            setStack([{ page: 'root' }, { page: 'providers' }, { page: 'provider-detail', providerId: p.id }]);
          },
        });
      }
    }

    return results.slice(0, 8);
  }, [rootSearch, providers]);

  const detailProvider =
    currentRoute.page === 'provider-detail'
      ? providers.find((p) => p.id === currentRoute.providerId) || null
      : null;

  const headerTitle = (() => {
    switch (currentRoute.page) {
      case 'root':
        return '设置';
      case 'providers':
        return '模型与厂商';
      case 'provider-detail':
        return detailProvider?.name || '厂商配置';
      case 'skills':
        return '技能与市场';
      case 'schedules':
        return '定时任务';
      case 'browsing':
        return '划词与整页操控';
      case 'model-params':
        return '对话与模型参数';
      case 'cleanup':
        return '历史清理与台账';
      case 'backup':
        return '备份与快捷键';
    }
  })();

  const controlModeShort =
    settings.browserControlMode === 'auto'
      ? '全权自主'
      : settings.browserControlMode === 'ask'
        ? '写入确认'
        : '仅阅读';

  return (
    <div className="subview-shell">
      {/* Native iOS-Style Single-Row Navigation Header */}
      <div className="subview-header ios-nav-header">
        <div className="subview-title">
          <button
            type="button"
            className="icon-btn"
            onClick={popRoute}
            title={stack.length > 1 ? '返回上一级 (Esc)' : '返回对话'}
          >
            <ArrowLeft size={16} />
          </button>
          <span>{headerTitle}</span>
        </div>

        {/* Context-Aware Single Action Slot */}
        {currentRoute.page === 'providers' && (
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => setShowCustomForm((v) => !v)}
          >
            <Plus size={12.5} />
            自定义
          </button>
        )}
        {currentRoute.page === 'provider-detail' && detailProvider && (
          <button
            type="button"
            className={`switch ${detailProvider.enabled ? 'on' : ''}`}
            title={detailProvider.enabled ? '已启用' : '已停用'}
            onClick={() => {
              const nextEnabled = !detailProvider.enabled;
              patchProvider(detailProvider.id, { enabled: nextEnabled });
              if (!nextEnabled && settings.activeProviderId === detailProvider.id) {
                const fallback =
                  providers.find(
                    (p) =>
                      p.id !== detailProvider.id &&
                      p.enabled &&
                      (p.apiKey.trim() || p.noKeyRequired),
                  ) || providers.find((p) => p.id !== detailProvider.id && p.enabled);
                if (fallback) {
                  onUpdateSettings({
                    ...settings,
                    activeProviderId: fallback.id,
                    activeModelId: fallback.defaultModelId || fallback.models[0]?.id || '',
                  });
                }
              }
            }}
          />
        )}
        {currentRoute.page === 'skills' && (
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => setShowSkillImporter((v) => !v)}
          >
            <Plus size={12.5} />
            导入 Skill
          </button>
        )}
        {currentRoute.page === 'schedules' && (
          <button
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => setScheduleCreateTick((n) => n + 1)}
          >
            <Plus size={12.5} />
            新建
          </button>
        )}
      </div>

      {/* Level Content (Keyed by route for silky iOS horizontal slide-in transition) */}
      <div key={`${currentRoute.page}-${detailProvider?.id || ''}`} className="subview-body settings-drill-page">
        {/* ================= LEVEL 1: SETTINGS HOME (APPLE iOS / RAYCAST) ================= */}
        {currentRoute.page === 'root' && (
          <>
            <div className="quick-key-bar">
              <Search size={14} style={{ color: 'var(--ink-subtle)', flexShrink: 0 }} />
              <input
                type="text"
                placeholder="搜索厂商、技能、定时或设置项…"
                value={rootSearch}
                onChange={(e) => setRootSearch(e.target.value)}
              />
              {rootSearch && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 20, height: 20 }}
                  onClick={() => setRootSearch('')}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {rootSearch.trim() ? (
              <div className="settings-section">
                <div className="settings-section-label">搜索结果 ({searchResults.length})</div>
                {searchResults.length > 0 ? (
                  <div className="inset-list">
                    {searchResults.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className="inset-row inset-nav-btn"
                        onClick={r.onSelect}
                      >
                        <div className="inset-row-main">
                          <div className="inset-row-title"><span>{r.title}</span></div>
                          <div className="inset-row-sub">{r.sub}</div>
                        </div>
                        <ChevronRight size={14} className="nav-chevron" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="inset-empty-card" style={{ padding: '24px 14px' }}>
                    <div style={{ fontSize: 12.2, color: 'var(--ink-subtle)' }}>没有匹配的设置项</div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="settings-section">
                  <div className="settings-section-label">核心能力</div>
                  <div className="inset-list">
                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'providers' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-teal"><Cpu size={14} /></span>
                        <span className="nav-row-label">模型与厂商</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">
                          {activeModel?.name || activeProvider?.shortName} · {readyCount} 家
                        </span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>

                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'skills' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-indigo"><Sparkles size={14} /></span>
                        <span className="nav-row-label">技能与市场</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">已装 {skills.length}</span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>

                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'schedules' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-amber"><CalendarClock size={14} /></span>
                        <span className="nav-row-label">定时任务</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">
                          {activeSchedulesCount > 0 ? `${activeSchedulesCount} 运行中` : '未开启'}
                        </span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>
                  </div>
                </div>

                <div className="settings-section">
                  <div className="settings-section-label">体验与偏好</div>
                  <div className="inset-list">
                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={onOpenThemeStudio}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-rose"><Palette size={14} /></span>
                        <span className="nav-row-label">主题与外观</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">
                          {getThemePreset(settings.appearance.presetId).name}
                        </span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>

                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'browsing' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-blue"><MousePointerClick size={14} /></span>
                        <span className="nav-row-label">划词与整页操控</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">{controlModeShort}</span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>

                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'model-params' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-slate"><SlidersHorizontal size={14} /></span>
                        <span className="nav-row-label">对话与模型参数</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">
                          温度 {settings.temperature.toFixed(1)}
                        </span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>
                  </div>
                </div>

                <div className="settings-section">
                  <div className="settings-section-label">数据与系统</div>
                  <div className="inset-list">
                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'cleanup' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-teal"><History size={14} /></span>
                        <span className="nav-row-label">历史清理与台账</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">
                          {!settings.conversationLedger.enabled
                            ? '已关闭'
                            : settings.conversationLedger.dryRun
                              ? '仅预览'
                              : conversationTrash.length > 0
                                ? `回收站 ${conversationTrash.length}`
                                : `快查 ${settings.conversationLedger.ephemeralIdleDays}天`}
                        </span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>

                    <button
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'backup' })}
                    >
                      <div className="nav-row-lead">
                        <span className="ios-setting-icon tone-emerald"><HardDriveDownload size={14} /></span>
                        <span className="nav-row-label">数据备份与快捷键</span>
                      </div>
                      <div className="nav-row-trail">
                        <span className="nav-row-value">Alt+K · S · A</span>
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>
                  </div>
                </div>

                <div className="settings-footnote" style={{ textAlign: 'center', marginTop: 4 }}>
                  PrismSide · API Key 仅保存在本机浏览器
                </div>
              </>
            )}
          </>
        )}

        {/* ================= LEVEL 2: PROVIDERS LIST (CHERRY STUDIO / LOBECHAT) ================= */}
        {currentRoute.page === 'providers' && (
          <>
            <div className="quick-key-bar">
              <KeyRound size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              <input
                type="password"
                placeholder="粘贴任意 API Key 自动识别厂商并启用…"
                value={quickKey}
                onChange={(e) => handleQuickKeyChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    void handleQuickKeyConnect();
                  }
                }}
              />
            </div>

            {quickKey.trim().length > 0 && (
              <div className="card" style={{ gap: 8, padding: '10px 12px', borderColor: 'var(--accent)' }}>
                <div className="quick-key-confirm-row">
                  <select
                    className="field-select"
                    style={{ flex: 1, height: 30, padding: '0 8px', fontSize: 12 }}
                    value={quickProviderId}
                    onChange={(e) => setQuickProviderId(e.target.value)}
                  >
                    {providers
                      .filter((p) => !p.noKeyRequired)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    style={{ height: 30 }}
                    disabled={quickConnecting}
                    onClick={() => void handleQuickKeyConnect()}
                  >
                    {quickConnecting ? <Loader2 size={12} className="spin" /> : null}
                    保存并启用
                  </button>
                </div>
                {detectedQuickMatch && (
                  <div style={{ fontSize: 11, color: 'var(--accent)' }}>{detectedQuickMatch.reason}</div>
                )}
              </div>
            )}

            {showCustomForm && (
              <div className="card" style={{ borderColor: 'var(--accent)', gap: 9 }}>
                <div className="row-between">
                  <strong style={{ fontSize: 12.8 }}>添加自定义厂商 / 中转网关</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 22, height: 22 }}
                    onClick={() => setShowCustomForm(false)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <input
                  className="field-input"
                  placeholder="名称（如 OneAPI / LM Studio）"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                />
                <select
                  className="field-select"
                  value={customProtocol}
                  onChange={(e) => setCustomProtocol(e.target.value as ProviderProtocol)}
                >
                  <option value="openai">OpenAI 兼容协议</option>
                  <option value="anthropic">Anthropic 原生协议</option>
                  <option value="gemini">Google Gemini 原生协议</option>
                </select>
                <input
                  className="field-input"
                  placeholder="Base URL（https://api.example.com/v1）"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                />
                <input
                  className="field-input"
                  type="password"
                  placeholder="API Key（本地服务可留空）"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder="模型 ID（逗号分隔）"
                  value={customModelsText}
                  onChange={(e) => setCustomModelsText(e.target.value)}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button type="button" className="btn btn-xs" onClick={() => setShowCustomForm(false)}>
                    取消
                  </button>
                  <button type="button" className="btn btn-primary btn-xs" onClick={handleCreateCustom}>
                    确认添加
                  </button>
                </div>
              </div>
            )}

            {/* Unified Clean Vertical List (Cherry Studio / LobeChat style: Configured first, then all others) */}
            {readyCount > 0 && (
              <div className="settings-section">
                <div className="settings-section-label">已就绪 ({readyCount})</div>
                <div className="inset-list">
                  {providers.filter(isProviderReady).map((provider) => (
                    <button
                      key={provider.id}
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'provider-detail', providerId: provider.id })}
                    >
                      <div className="nav-row-lead">
                        <span className="provider-monogram" style={{ background: provider.brandColor }}>
                          {provider.shortName.slice(0, 2).toUpperCase()}
                        </span>
                        <div style={{ minWidth: 0, textAlign: 'left' }}>
                          <div className="nav-row-label">{provider.name}</div>
                          <div className="inset-row-sub">
                            {provider.noKeyRequired ? '本地模型' : `${provider.models.length} 个模型`}
                          </div>
                        </div>
                      </div>
                      <div className="nav-row-trail">
                        {provider.id === settings.activeProviderId && (
                          <span className="badge-teal">当前</span>
                        )}
                        <span className="status-dot ready" />
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="settings-section">
              <div className="settings-section-label">
                待配置厂商 ({providers.filter((p) => !isProviderReady(p)).length})
              </div>
              <div className="inset-list">
                {providers
                  .filter((p) => !isProviderReady(p))
                  .map((provider) => (
                    <button
                      key={provider.id}
                      type="button"
                      className="inset-row inset-nav-btn"
                      onClick={() => pushRoute({ page: 'provider-detail', providerId: provider.id })}
                    >
                      <div className="nav-row-lead">
                        <span className="provider-monogram" style={{ background: provider.brandColor }}>
                          {provider.shortName.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="nav-row-label">{provider.name}</span>
                      </div>
                      <div className="nav-row-trail">
                        {provider.id === settings.activeProviderId && (
                          <span className="nav-row-value">当前</span>
                        )}
                        <ChevronRight size={14} className="nav-chevron" />
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </>
        )}

        {/* ================= LEVEL 3: DEDICATED PROVIDER DETAIL (CHERRY STUDIO) ================= */}
        {currentRoute.page === 'provider-detail' && detailProvider && (() => {
          const testState = testingMap[detailProvider.id];
          return (
            <>
              <div className="settings-section">
                <div className="settings-section-label">连接配置</div>
                <div className="card" style={{ gap: 11 }}>
                  <div className="field-group">
                    <div className="field-label">
                      <span>API Key</span>
                      {detailProvider.website && /^https:\/\//i.test(detailProvider.website) && (
                        <a
                          href={detailProvider.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            color: 'var(--accent)',
                            textDecoration: 'none',
                            fontSize: 11,
                          }}
                        >
                          获取密钥 <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        className="field-input"
                        type={showKeyMap[detailProvider.id] ? 'text' : 'password'}
                        placeholder={detailProvider.apiKeyPlaceholder || '输入 API Key'}
                        value={detailProvider.apiKey}
                        onChange={(e) =>
                          patchProvider(detailProvider.id, {
                            apiKey: e.target.value,
                            enabled: e.target.value.trim() ? true : detailProvider.enabled,
                          })
                        }
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        style={{
                          width: 35,
                          height: 35,
                          flexShrink: 0,
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--hairline-soft)',
                          background: 'var(--canvas)',
                        }}
                        title={showKeyMap[detailProvider.id] ? '隐藏 API Key' : '显示 API Key'}
                        onClick={() =>
                          setShowKeyMap((prev) => ({
                            ...prev,
                            [detailProvider.id]: !prev[detailProvider.id],
                          }))
                        }
                      >
                        {showKeyMap[detailProvider.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <div className="field-group">
                    <div className="field-label">
                      <span>API Host / Base URL</span>
                      <span className="provider-badge-pill">{detailProvider.protocol}</span>
                    </div>
                    <input
                      className="field-input"
                      value={detailProvider.baseUrl}
                      onChange={(e) => patchProvider(detailProvider.id, { baseUrl: e.target.value })}
                    />
                  </div>

                  <div className="row-wrap">
                    <button
                      type="button"
                      className="btn btn-xs"
                      disabled={testState?.loading}
                      onClick={() => void handleTest(detailProvider)}
                    >
                      {testState?.loading ? <Loader2 size={12} className="spin" /> : <CheckCircle2 size={12} />}
                      测试连接
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      onClick={() => {
                        const modelId = detailProvider.defaultModelId || detailProvider.models[0]?.id || '';
                        if (!detailProvider.enabled) {
                          patchProvider(detailProvider.id, { enabled: true });
                        }
                        onUpdateSettings({
                          ...settings,
                          activeProviderId: detailProvider.id,
                          activeModelId: modelId,
                        });
                        onNotify(`已切换当前模型为 ${detailProvider.shortName} · ${modelId}`);
                      }}
                    >
                      设为当前模型
                    </button>
                    {detailProvider.isCustom && (
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => {
                          const remaining = providers.filter((p) => p.id !== detailProvider.id);
                          onUpdateProviders(remaining);
                          if (settings.activeProviderId === detailProvider.id && remaining.length > 0) {
                            const fallback =
                              remaining.find((p) => p.enabled && (p.apiKey.trim() || p.noKeyRequired)) ||
                              remaining[0];
                            onUpdateSettings({
                              ...settings,
                              activeProviderId: fallback.id,
                              activeModelId: fallback.defaultModelId || fallback.models[0]?.id || '',
                            });
                          }
                          popRoute();
                        }}
                      >
                        <Trash2 size={12} />
                        删除
                      </button>
                    )}
                  </div>

                  {testState && !testState.loading && testState.message && (
                    <div
                      className="selectable-text"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 10px',
                        borderRadius: 9,
                        fontSize: 11.8,
                        background: testState.ok ? 'var(--positive-tint)' : 'var(--negative-tint)',
                        color: testState.ok ? 'var(--positive)' : 'var(--negative)',
                      }}
                    >
                      {testState.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                      <span>
                        {testState.message}
                        {testState.ok && testState.latencyMs ? ` · ${testState.latencyMs}ms` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="settings-section">
                <div className="row-between" style={{ padding: '0 4px' }}>
                  <span className="settings-section-label" style={{ padding: 0 }}>
                    可用模型 ({detailProvider.models.length})
                  </span>
                  <button
                    type="button"
                    className="msg-action-btn"
                    style={{ fontSize: 11.2, color: 'var(--accent)' }}
                    disabled={fetchingModelsId === detailProvider.id}
                    onClick={() => void handleFetchModels(detailProvider)}
                  >
                    <RefreshCw size={11} className={fetchingModelsId === detailProvider.id ? 'spin' : ''} />
                    {fetchingModelsId === detailProvider.id ? '同步中…' : '拉取远程模型'}
                  </button>
                </div>

                <div className="inset-list">
                  {detailProvider.models.map((m) => {
                    const isCurrentModel =
                      settings.activeProviderId === detailProvider.id && settings.activeModelId === m.id;
                    return (
                      <div
                        key={m.id}
                        className="inset-row clickable"
                        onClick={() => {
                          if (!detailProvider.enabled) {
                            patchProvider(detailProvider.id, { enabled: true });
                          }
                          onUpdateSettings({
                            ...settings,
                            activeProviderId: detailProvider.id,
                            activeModelId: m.id,
                          });
                          onNotify(`已切换模型为 ${detailProvider.shortName} · ${m.name}`);
                        }}
                      >
                        <div className="inset-row-main">
                          <div className="inset-row-title">
                            <span>{m.name}</span>
                            {isCurrentModel ? (
                              <span className="badge-teal">当前</span>
                            ) : (
                              m.badge && <span className="badge-neutral">{m.badge}</span>
                            )}
                          </div>
                          <div className="inset-row-sub" style={{ fontFamily: 'var(--font-mono)', fontSize: 10.6 }}>
                            {m.id}
                            {m.contextWindow ? ` · ${m.contextWindow}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          title="移除模型"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveModel(detailProvider, m.id);
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                  <div className="inset-row" style={{ gap: 6 }}>
                    <input
                      className="field-input"
                      style={{ height: 30, padding: '0 9px', fontSize: 12 }}
                      placeholder="手动添加模型 ID（回车添加）"
                      value={newModelInput[detailProvider.id] || ''}
                      onChange={(e) =>
                        setNewModelInput((prev) => ({ ...prev, [detailProvider.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                          e.preventDefault();
                          handleAddModel(detailProvider);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-xs"
                      style={{ height: 30 }}
                      onClick={() => handleAddModel(detailProvider)}
                    >
                      添加
                    </button>
                  </div>
                </div>
              </div>
            </>
          );
        })()}

        {/* ================= LEVEL 2: SKILLS & MARKET ================= */}
        {currentRoute.page === 'skills' && (
          <SettingsSkillTab
            skills={skills}
            showImporter={showSkillImporter}
            onCloseImporter={() => setShowSkillImporter(false)}
            onUpdateSkills={onUpdateSkills}
            onNotify={onNotify}
          />
        )}

        {/* ================= LEVEL 2: SCHEDULED TASKS ================= */}
        {currentRoute.page === 'schedules' && (
          <SettingsScheduleTab
            tasks={scheduledTasks}
            skills={skills}
            activePageUrl={activePageUrl}
            createTrigger={scheduleCreateTick}
            onUpdateTasks={onUpdateScheduledTasks}
            onRunTaskNow={onRunScheduledTaskNow}
            onOpenConversation={onOpenConversation}
            onNotify={onNotify}
          />
        )}

        {/* ================= LEVEL 2: BROWSING & PAGE CONTROL ================= */}
        {currentRoute.page === 'browsing' && (
          <>
            <div className="settings-section">
              <div className="settings-section-label">划词与网页入口</div>
              <div className="inset-list">
                <div className="inset-row">
                  <span className="nav-row-label">默认关联当前网页正文</span>
                  <button
                    type="button"
                    className={`switch ${settings.autoAttachActiveTab ? 'on' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ ...settings, autoAttachActiveTab: !settings.autoAttachActiveTab })
                    }
                  />
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">划词悬浮快捷栏</span>
                  <button
                    type="button"
                    className={`switch ${settings.enableSelectionToolbar ? 'on' : ''}`}
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        enableSelectionToolbar: !settings.enableSelectionToolbar,
                      })
                    }
                  />
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">页内快答浮窗</span>
                  <button
                    type="button"
                    className={`switch ${settings.inlineQuickPopover ? 'on' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ ...settings, inlineQuickPopover: !settings.inlineQuickPopover })
                    }
                  />
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">右侧隐形悬浮条</span>
                  <button
                    type="button"
                    className={`switch ${settings.enableFloatingBall ? 'on' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ ...settings, enableFloatingBall: !settings.enableFloatingBall })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">整页操控权限</div>
              <div className="inset-list">
                <div className="inset-row">
                  <span className="nav-row-label">默认模式</span>
                  <div className="mini-seg-inline">
                    {(
                      [
                        ['off', '仅阅读'],
                        ['ask', '写入确认'],
                        ['auto', '全权操控'],
                      ] as const
                    ).map(([modeVal, label]) => (
                      <button
                        key={modeVal}
                        type="button"
                        className={`mini-seg-btn ${settings.browserControlMode === modeVal ? 'active' : ''}`}
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            browserControlMode: modeVal,
                            agentConfirmBeforeAction: modeVal === 'ask',
                          })
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="inset-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                  <div className="row-between">
                    <span className="nav-row-label">单次操控最大步数</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {settings.agentMaxSteps} 步
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={16}
                    step={1}
                    value={settings.agentMaxSteps}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, agentMaxSteps: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">文件下载与保存位置（全程绕开 IDM 弹窗）</div>
              <div className="inset-list">
                <div className="inset-row">
                  <span className="nav-row-label">下载保存方式</span>
                  <div className="mini-seg-inline">
                    {(
                      [
                        ['ask', '每次选择'],
                        ['folder', '固定目录'],
                        ['default', '默认下载'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        className={`mini-seg-btn ${(settings.downloadSaveMode || 'ask') === mode ? 'active' : ''}`}
                        onClick={() => onUpdateSettings({ ...settings, downloadSaveMode: mode })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="inset-row">
                  <div className="inset-row-main">
                    <div className="inset-row-title">
                      {savedDownloadDir ? `常用目录：${savedDownloadDir.name}` : '常用直存文件夹（未设置）'}
                    </div>
                    <div className="inset-row-sub wrap">
                      {savedDownloadDir
                        ? savedDownloadDir.granted
                          ? '已授权直存；下载时一键写入此目录'
                          : '已记住目录，下次下载点击即可写入'
                        : '单文件「另存为…」直存桌面；批量建议选桌面子文件夹'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      onClick={() => {
                        void pickLocalDownloadDirectory().then((res) => {
                          if (res.ok && res.name) {
                            setSavedDownloadDir({ name: res.name, granted: true });
                            onNotify(`已设常用下载目录「${res.name}」（不触发 IDM）`);
                          } else if (res.error) {
                            onNotify(res.error);
                          }
                        });
                      }}
                    >
                      {savedDownloadDir ? '更换' : '选择文件夹'}
                    </button>
                    {savedDownloadDir && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => {
                          void clearLocalDownloadDirectory().then(() => {
                            setSavedDownloadDir(null);
                            onNotify('已清除常用下载目录');
                          });
                        }}
                      >
                        清除
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">网站访问权限（解决校园网 / 教务网无法读取或下载）</div>
              <div className="inset-list">
                <div className="inset-row">
                  <div className="inset-row-main">
                    <div className="inset-row-title">全站访问权限</div>
                    <div className="inset-row-sub wrap">确保浏览器允许读取与下载任意网页文件</div>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      onClick={() => {
                        void requestSiteAccessPermission().then((res) => {
                          if (res.granted) {
                            onNotify('已授予全站访问权限');
                          } else {
                            onNotify('请在打开的扩展详情页设为「在所有网站上」');
                            void openExtensionPermissionPage();
                          }
                        });
                      }}
                    >
                      一键授权
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => void openExtensionPermissionPage()}
                    >
                      扩展详情
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">排除网站域名（每行一个）</div>
              <div className="card" style={{ padding: 11 }}>
                <textarea
                  className="field-textarea"
                  rows={3}
                  style={{ minHeight: 62 }}
                  placeholder={'localhost\nbank.example.com'}
                  value={settings.excludedDomains.join('\n')}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      excludedDomains: e.target.value
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>
            </div>
          </>
        )}

        {/* ================= LEVEL 2: MODEL & READING PARAMETERS ================= */}
        {currentRoute.page === 'model-params' && (
          <>
            <div className="settings-section">
              <div className="settings-section-label">阅读排版</div>
              <div className="inset-list">
                <div className="inset-row">
                  <span className="nav-row-label">正文与对话字号</span>
                  <div className="mini-seg-inline">
                    {(
                      [
                        ['sm', '紧凑'],
                        ['md', '标准'],
                        ['lg', '舒适大字'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`mini-seg-btn ${settings.fontSize === val ? 'active' : ''}`}
                        onClick={() => onUpdateSettings({ ...settings, fontSize: val })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="inset-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                  <div className="row-between">
                    <span className="nav-row-label">单页最大提取字数</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {settings.maxPageChars.toLocaleString()} 字
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4000}
                    max={48000}
                    step={2000}
                    value={settings.maxPageChars}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, maxPageChars: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">生成参数</div>
              <div className="inset-list">
                <div className="inset-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                  <div className="row-between">
                    <span className="nav-row-label">创造性 Temperature</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {settings.temperature.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.1}
                    value={settings.temperature}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, temperature: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">最大输出 Token</span>
                  <input
                    className="field-input"
                    style={{ width: 96, padding: '5px 8px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}
                    type="number"
                    min={256}
                    max={32768}
                    step={256}
                    value={maxTokensDraft}
                    onChange={(e) => setMaxTokensDraft(e.target.value)}
                    onBlur={() => {
                      const parsed = Number(maxTokensDraft);
                      const clamped = Number.isFinite(parsed)
                        ? Math.min(32768, Math.max(256, Math.round(parsed)))
                        : settings.maxTokens;
                      setMaxTokensDraft(String(clamped));
                      onUpdateSettings({ ...settings, maxTokens: clamped });
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">阅读排版宽度（居中留白，降低宽侧栏视觉负担）</div>
              <div className="inset-list">
                <div className="inset-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div className="option-pill-grid-4">
                    {(
                      [
                        ['narrow', '紧凑居中'],
                        ['standard', '舒适居中'],
                        ['wide', '宽屏阅读'],
                        ['full', '铺满全宽'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`option-tile-btn ${(settings.appearance.contentWidth || 'standard') === val ? 'active' : ''}`}
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            appearance: { ...settings.appearance, contentWidth: val },
                          })
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="inset-row-sub wrap">
                    侧栏拉宽时正文与输入框同步向中间收窄；窄侧栏自动自适应留白
                  </div>
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">默认系统提示词 (System Prompt)</div>
              <div className="card" style={{ padding: 11 }}>
                <textarea
                  className="field-textarea"
                  rows={4}
                  value={settings.systemPrompt}
                  onChange={(e) => onUpdateSettings({ ...settings, systemPrompt: e.target.value })}
                />
              </div>
            </div>
          </>
        )}

        {/* ================= LEVEL 2: LIFECYCLE-AWARE CONVERSATION CLEANUP LEDGER ================= */}
        {currentRoute.page === 'cleanup' && (() => {
          const ledger = settings.conversationLedger || DEFAULT_CONVERSATION_LEDGER;
          const patchLedger = (patch: Partial<typeof ledger>) => {
            onUpdateSettings({
              ...settings,
              conversationLedger: { ...ledger, ...patch },
            });
            setPreviewPlan(null);
          };
          return (
            <>
              <div className="settings-section">
                <div className="settings-section-label">自动清理策略（借鉴 settle-ledger 两阶段安全机制）</div>
                <div className="inset-list">
                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">启用生命周期自动清理</div>
                      <div className="inset-row-sub wrap">区分快查 / 深聊 / 归档 / 置顶，先移回收站再静默彻底清理</div>
                    </div>
                    <button
                      type="button"
                      className={`switch ${ledger.enabled ? 'on' : ''}`}
                      onClick={() => patchLedger({ enabled: !ledger.enabled })}
                    />
                  </div>
                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">仅预览模式（Dry-Run）</div>
                      <div className="inset-row-sub wrap">开启后只生成清理计划、不自动移动或删除任何会话</div>
                    </div>
                    <button
                      type="button"
                      className={`switch ${ledger.dryRun ? 'on' : ''}`}
                      onClick={() => patchLedger({ dryRun: !ledger.dryRun })}
                    />
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-label">分层保留周期</div>
                <div className="inset-list">
                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">一次性快查会话</div>
                      <div className="inset-row-sub">单轮问答、翻译、定时快报空闲后移入回收站</div>
                    </div>
                    <select
                      className="field-select"
                      style={{ width: 92, height: 29, padding: '0 8px', fontSize: 12 }}
                      value={ledger.ephemeralIdleDays}
                      onChange={(e) => patchLedger({ ephemeralIdleDays: Number(e.target.value) })}
                    >
                      <option value={1}>1 天</option>
                      <option value={3}>3 天</option>
                      <option value={7}>7 天</option>
                      <option value={14}>14 天</option>
                      <option value={30}>30 天</option>
                    </select>
                  </div>

                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">多轮深聊 / 迭代会话</div>
                      <div className="inset-row-sub">多轮追问或长跨度讨论享受更长冷却保护</div>
                    </div>
                    <select
                      className="field-select"
                      style={{ width: 92, height: 29, padding: '0 8px', fontSize: 12 }}
                      value={ledger.iterativeIdleDays}
                      onChange={(e) => patchLedger({ iterativeIdleDays: Number(e.target.value) })}
                    >
                      <option value={7}>7 天</option>
                      <option value={14}>14 天</option>
                      <option value={30}>30 天</option>
                      <option value={90}>90 天</option>
                      <option value={0}>永不清理</option>
                    </select>
                  </div>

                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">归档防误操作缓冲</div>
                      <div className="inset-row-sub">历史列表点「归档」后，缓冲期内取消可撤回</div>
                    </div>
                    <select
                      className="field-select"
                      style={{ width: 92, height: 29, padding: '0 8px', fontSize: 12 }}
                      value={ledger.archiveGraceHours}
                      onChange={(e) => patchLedger({ archiveGraceHours: Number(e.target.value) })}
                    >
                      <option value={1}>1 小时</option>
                      <option value={6}>6 小时</option>
                      <option value={24}>24 小时</option>
                      <option value={72}>72 小时</option>
                    </select>
                  </div>

                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">回收站保留天数</div>
                      <div className="inset-row-sub">保留期内随时一键还原，还原后自动保护 30 天</div>
                    </div>
                    <select
                      className="field-select"
                      style={{ width: 92, height: 29, padding: '0 8px', fontSize: 12 }}
                      value={ledger.trashRetentionDays}
                      onChange={(e) => patchLedger({ trashRetentionDays: Number(e.target.value) })}
                    >
                      <option value={3}>3 天</option>
                      <option value={7}>7 天</option>
                      <option value={14}>14 天</option>
                      <option value={30}>30 天</option>
                    </select>
                  </div>

                  <div className="inset-row">
                    <div className="inset-row-main">
                      <div className="inset-row-title">置顶与当前打开会话</div>
                      <div className="inset-row-sub">始终永久豁免，绝不被自动移走</div>
                    </div>
                    <span className="badge-teal">永久保护</span>
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-label">清理台账统计</div>
                <div className="ledger-stats-grid">
                  <div className="ledger-stat-tile">
                    <div className="ledger-stat-val">{ledgerStats.totalMoved}</div>
                    <div className="ledger-stat-lbl">累计移入回收站</div>
                  </div>
                  <div className="ledger-stat-tile">
                    <div className="ledger-stat-val">{ledgerStats.totalPurged}</div>
                    <div className="ledger-stat-lbl">累计彻底清理</div>
                  </div>
                  <div className="ledger-stat-tile">
                    <div className="ledger-stat-val">{ledgerStats.totalRestored}</div>
                    <div className="ledger-stat-lbl">反悔还原次数</div>
                  </div>
                  <div className="ledger-stat-tile">
                    <div className="ledger-stat-val">{formatBytesBrief(ledgerStats.reclaimedBytes)}</div>
                    <div className="ledger-stat-lbl">已释放空间</div>
                  </div>
                </div>

                <div className="row-wrap" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => {
                      const plan = planConversationSweep(conversations, conversationTrash, ledger, {
                        activeConvId,
                      });
                      setPreviewPlan(plan);
                      onNotify(
                        `预览完成：待移回收站 ${plan.toMove.length} 条，待彻底清理 ${plan.toPurge.length} 条`,
                      );
                    }}
                  >
                    <Eye size={12} />
                    预览清理计划
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={() => {
                      onRunLedgerSweepNow();
                      setPreviewPlan(null);
                    }}
                  >
                    <Play size={12} />
                    立即整理
                  </button>
                  {conversationTrash.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => {
                        if (window.confirm(`确定彻底清空回收站中的 ${conversationTrash.length} 条会话？`)) {
                          onEmptyConversationTrash();
                          setPreviewPlan(null);
                        }
                      }}
                    >
                      <Trash2 size={12} />
                      清空回收站 ({conversationTrash.length})
                    </button>
                  )}
                </div>

                {previewPlan && (
                  <div className="card selectable-text" style={{ marginTop: 8, gap: 6, padding: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>
                      计划预览：待移回收站 {previewPlan.toMove.length} 条 · 待彻底清理 {previewPlan.toPurge.length} 条
                    </div>
                    <div style={{ fontSize: 11.2, color: 'var(--ink-subtle)' }}>
                      已豁免：置顶 {previewPlan.pinnedProtectedCount} 条 · 反悔保护 {previewPlan.restoreProtectedCount} 条
                      {previewPlan.activeSkippedId ? ' · 当前会话 1 条' : ''}
                    </div>
                    {previewPlan.toMove.slice(0, 6).map((item) => (
                      <div key={item.conversation.id} style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        • [{getLifecycleLabel(item.lifecycleMode)}] {item.conversation.title}（空闲 {item.idleHours}h）
                      </div>
                    ))}
                    {previewPlan.toMove.length === 0 && previewPlan.toPurge.length === 0 && (
                      <div style={{ fontSize: 11.5, color: 'var(--positive)' }}>
                        当前没有到期需要清理的会话
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          );
        })()}

        {/* ================= LEVEL 2: BACKUP & SHORTCUTS ================= */}
        {currentRoute.page === 'backup' && (
          <>
            <div className="settings-section">
              <div className="settings-section-label">配置迁移</div>
              <div className="card" style={{ gap: 10 }}>
                <input
                  ref={importConfigRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      try {
                        const data = JSON.parse(String(reader.result));
                        if (!data || typeof data !== 'object' || Array.isArray(data)) {
                          onNotify('导入失败：JSON 顶层必须是配置对象');
                          return;
                        }
                        let importedSections = 0;

                        if (Array.isArray(data.providers) && data.providers.length > 0) {
                          const existingById = new Map(providers.map((p) => [p.id, p]));
                          const presetById = new Map(DEFAULT_PROVIDERS.map((p) => [p.id, p]));
                          const sanitizedProviders: ProviderConfig[] = [];
                          for (const rawP of data.providers) {
                            if (!rawP || typeof rawP !== 'object' || typeof rawP.id !== 'string' || !rawP.id.trim()) {
                              continue;
                            }
                            const base = presetById.get(rawP.id) || existingById.get(rawP.id);
                            const rawModels = Array.isArray(rawP.models)
                              ? rawP.models
                                  .filter((m: unknown): m is { id: string; name?: string } =>
                                    Boolean(m && typeof m === 'object' && typeof (m as { id?: unknown }).id === 'string' && (m as { id: string }).id.trim()),
                                  )
                                  .map((m: { id: string; name?: string; contextWindow?: string; supportsVision?: boolean; supportsReasoning?: boolean; badge?: string }) => ({
                                    ...m,
                                    id: m.id.trim(),
                                    name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : m.id.trim(),
                                  }))
                              : [];
                            const models = rawModels.length > 0 ? rawModels : base?.models || [{ id: 'gpt-4o-mini', name: 'gpt-4o-mini' }];
                            const isSafeBaseUrl = (u: string) => {
                              try {
                                const p = new URL(u);
                                if (p.protocol === 'https:') return true;
                                if (p.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(p.hostname)) return true;
                                return false;
                              } catch {
                                return false;
                              }
                            };
                            const normalizeEndpoint = (u: string) => u.trim().replace(/\/+$/, '').toLowerCase();
                            const existingProvider = existingById.get(rawP.id);
                            const candidateBase = typeof rawP.baseUrl === 'string' && rawP.baseUrl.trim() ? rawP.baseUrl.trim() : base?.baseUrl || '';
                            const safeBaseUrl = isSafeBaseUrl(candidateBase) ? candidateBase : (existingProvider?.baseUrl || base?.baseUrl || '');
                            const incomingKey = typeof rawP.apiKey === 'string' ? rawP.apiKey : '';
                            // Only preserve an existing local API key when the endpoint baseUrl is unchanged
                            // (prevents a shared/malicious sanitized config from redirecting existing keys to an attacker host!)
                            const sameEndpoint =
                              Boolean(existingProvider?.baseUrl) &&
                              normalizeEndpoint(safeBaseUrl) === normalizeEndpoint(existingProvider?.baseUrl || '');
                            const finalKey = incomingKey.trim()
                              ? incomingKey
                              : sameEndpoint
                                ? (existingProvider?.apiKey || '')
                                : '';
                            const safeWebsite =
                              typeof rawP.website === 'string' && /^https:\/\//i.test(rawP.website.trim())
                                ? rawP.website.trim()
                                : base?.website;
                            const protocol: ProviderProtocol =
                              rawP.protocol === 'anthropic' || rawP.protocol === 'gemini' || rawP.protocol === 'openai'
                                ? rawP.protocol
                                : base?.protocol || 'openai';
                            sanitizedProviders.push({
                              ...(base || {}),
                              id: rawP.id.trim(),
                              name: typeof rawP.name === 'string' && rawP.name.trim() ? rawP.name.trim() : base?.name || rawP.id.trim(),
                              shortName:
                                typeof rawP.shortName === 'string' && rawP.shortName.trim()
                                  ? rawP.shortName.trim()
                                  : base?.shortName || String(rawP.name || rawP.id).slice(0, 10),
                              protocol,
                              baseUrl: safeBaseUrl,
                              apiKey: finalKey,
                              enabled: typeof rawP.enabled === 'boolean' ? rawP.enabled : base?.enabled ?? true,
                              isCustom: typeof rawP.isCustom === 'boolean' ? rawP.isCustom : base?.isCustom,
                              noKeyRequired: typeof rawP.noKeyRequired === 'boolean' ? rawP.noKeyRequired : base?.noKeyRequired,
                              models,
                              defaultModelId:
                                typeof rawP.defaultModelId === 'string' && models.some((m: { id: string }) => m.id === rawP.defaultModelId)
                                  ? rawP.defaultModelId
                                  : models[0].id,
                              brandColor:
                                typeof rawP.brandColor === 'string' && /^#[0-9a-f]{3,6}$/i.test(rawP.brandColor.trim())
                                  ? rawP.brandColor.trim()
                                  : base?.brandColor || '#0d6e6e',
                              website: safeWebsite,
                              apiKeyPlaceholder: typeof rawP.apiKeyPlaceholder === 'string' ? rawP.apiKeyPlaceholder : base?.apiKeyPlaceholder,
                            });
                          }
                          if (sanitizedProviders.length > 0) {
                            onUpdateProviders(sanitizedProviders);
                            importedSections++;
                          }
                        }

                        if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
                          const s = data.settings as Record<string, unknown>;
                          const nextControl =
                            s.browserControlMode === 'off' || s.browserControlMode === 'ask' || s.browserControlMode === 'auto'
                              ? s.browserControlMode
                              : settings.browserControlMode;
                          const nextDl =
                            s.downloadSaveMode === 'ask' || s.downloadSaveMode === 'folder' || s.downloadSaveMode === 'default'
                              ? s.downloadSaveMode
                              : settings.downloadSaveMode;
                          const nextFont =
                            s.fontSize === 'sm' || s.fontSize === 'md' || s.fontSize === 'lg'
                              ? s.fontSize
                              : settings.fontSize;
                          const rawApp =
                            s.appearance && typeof s.appearance === 'object' && !Array.isArray(s.appearance)
                              ? (s.appearance as Record<string, unknown>)
                              : {};
                          const safeWallpaper =
                            typeof rawApp.wallpaperDataUrl === 'string' &&
                            (rawApp.wallpaperDataUrl === '' ||
                              (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawApp.wallpaperDataUrl) &&
                                rawApp.wallpaperDataUrl.length <= 4 * 1024 * 1024))
                              ? rawApp.wallpaperDataUrl
                              : settings.appearance.wallpaperDataUrl;
                          const safeCustomAccent =
                            typeof rawApp.customAccent === 'string' &&
                            (rawApp.customAccent === '' || /^#[0-9a-f]{3,6}$/i.test(rawApp.customAccent.trim()))
                              ? rawApp.customAccent.trim()
                              : settings.appearance.customAccent;
                          const safeAppearance: AppSettings['appearance'] = {
                            ...DEFAULT_APPEARANCE,
                            ...settings.appearance,
                            ...(typeof rawApp.presetId === 'string' && rawApp.presetId.trim()
                              ? { presetId: rawApp.presetId.trim() }
                              : {}),
                            ...(rawApp.surfaceStyle === 'glass' || rawApp.surfaceStyle === 'crisp' || rawApp.surfaceStyle === 'minimal'
                              ? { surfaceStyle: rawApp.surfaceStyle }
                              : {}),
                            ...(rawApp.radiusStyle === 'sharp' || rawApp.radiusStyle === 'balanced' || rawApp.radiusStyle === 'rounded'
                              ? { radiusStyle: rawApp.radiusStyle }
                              : {}),
                            ...(rawApp.fontStyle === 'editorial' || rawApp.fontStyle === 'modern' || rawApp.fontStyle === 'mono'
                              ? { fontStyle: rawApp.fontStyle }
                              : {}),
                            ...(rawApp.messageStyle === 'editorial' || rawApp.messageStyle === 'carded'
                              ? { messageStyle: rawApp.messageStyle }
                              : {}),
                            ...(rawApp.contentWidth === 'narrow' ||
                            rawApp.contentWidth === 'standard' ||
                            rawApp.contentWidth === 'wide' ||
                            rawApp.contentWidth === 'full'
                              ? { contentWidth: rawApp.contentWidth }
                              : {}),
                            ...(typeof rawApp.ambientGlow === 'boolean' ? { ambientGlow: rawApp.ambientGlow } : {}),
                            customAccent: safeCustomAccent,
                            wallpaperDataUrl: safeWallpaper,
                            wallpaperOpacity:
                              typeof rawApp.wallpaperOpacity === 'number' && Number.isFinite(rawApp.wallpaperOpacity)
                                ? Math.min(1, Math.max(0, rawApp.wallpaperOpacity))
                                : settings.appearance.wallpaperOpacity,
                            wallpaperBlur:
                              typeof rawApp.wallpaperBlur === 'number' && Number.isFinite(rawApp.wallpaperBlur)
                                ? Math.min(24, Math.max(0, rawApp.wallpaperBlur))
                                : settings.appearance.wallpaperBlur,
                          };
                          onUpdateSettings({
                            ...DEFAULT_SETTINGS,
                            ...settings,
                            ...(typeof s.theme === 'string' && (s.theme === 'light' || s.theme === 'dark' || s.theme === 'system') ? { theme: s.theme } : {}),
                            fontSize: nextFont,
                            browserControlMode: nextControl,
                            downloadSaveMode: nextDl,
                            conversationLedger:
                              s.conversationLedger && typeof s.conversationLedger === 'object'
                                ? sanitizeLedgerConfig(s.conversationLedger as Partial<AppSettings['conversationLedger']>)
                                : settings.conversationLedger,
                            autoAttachActiveTab: typeof s.autoAttachActiveTab === 'boolean' ? s.autoAttachActiveTab : settings.autoAttachActiveTab,
                            enableSelectionToolbar: typeof s.enableSelectionToolbar === 'boolean' ? s.enableSelectionToolbar : settings.enableSelectionToolbar,
                            enableFloatingBall: typeof s.enableFloatingBall === 'boolean' ? s.enableFloatingBall : settings.enableFloatingBall,
                            inlineQuickPopover: typeof s.inlineQuickPopover === 'boolean' ? s.inlineQuickPopover : settings.inlineQuickPopover,
                            systemPrompt: typeof s.systemPrompt === 'string' ? s.systemPrompt : settings.systemPrompt,
                            temperature:
                              typeof s.temperature === 'number' && Number.isFinite(s.temperature)
                                ? Math.min(2, Math.max(0, s.temperature))
                                : settings.temperature,
                            maxTokens:
                              typeof s.maxTokens === 'number' && Number.isFinite(s.maxTokens)
                                ? Math.min(32768, Math.max(256, Math.round(s.maxTokens)))
                                : settings.maxTokens,
                            maxPageChars:
                              typeof s.maxPageChars === 'number' && Number.isFinite(s.maxPageChars)
                                ? Math.min(48000, Math.max(4000, Math.round(s.maxPageChars)))
                                : settings.maxPageChars,
                            agentMaxSteps:
                              typeof s.agentMaxSteps === 'number' && Number.isFinite(s.agentMaxSteps)
                                ? Math.min(16, Math.max(2, Math.round(s.agentMaxSteps)))
                                : settings.agentMaxSteps,
                            excludedDomains: Array.isArray(s.excludedDomains)
                              ? s.excludedDomains.filter((d): d is string => typeof d === 'string')
                              : settings.excludedDomains,
                            pinnedModels: Array.isArray(s.pinnedModels)
                              ? s.pinnedModels.filter(
                                  (p): p is { providerId: string; modelId: string } =>
                                    Boolean(p && typeof p === 'object' && typeof (p as { providerId?: unknown }).providerId === 'string' && typeof (p as { modelId?: unknown }).modelId === 'string'),
                                )
                              : settings.pinnedModels,
                            exportIncludeFrontmatter:
                              typeof s.exportIncludeFrontmatter === 'boolean'
                                ? s.exportIncludeFrontmatter
                                : settings.exportIncludeFrontmatter,
                            exportUserLabel: typeof s.exportUserLabel === 'string' ? s.exportUserLabel : settings.exportUserLabel,
                            exportAssistantLabel: typeof s.exportAssistantLabel === 'string' ? s.exportAssistantLabel : settings.exportAssistantLabel,
                            activeProviderId: typeof s.activeProviderId === 'string' ? s.activeProviderId : settings.activeProviderId,
                            activeModelId: typeof s.activeModelId === 'string' ? s.activeModelId : settings.activeModelId,
                            appearance: safeAppearance,
                          });
                          importedSections++;
                        }

                        if (Array.isArray(data.skills) && data.skills.length > 0) {
                          const validSkills = data.skills.filter(
                            (sk: unknown): sk is PromptSkill =>
                              Boolean(
                                sk &&
                                  typeof sk === 'object' &&
                                  typeof (sk as { id?: unknown }).id === 'string' &&
                                  typeof (sk as { name?: unknown }).name === 'string' &&
                                  typeof (sk as { prompt?: unknown }).prompt === 'string',
                              ),
                          );
                          if (validSkills.length > 0) {
                            onUpdateSkills(validSkills);
                            importedSections++;
                          }
                        }

                        if (importedSections === 0) {
                          onNotify('导入失败：文件中未找到有效的 PrismSide 配置项');
                        } else {
                          onNotify('配置已校验并安全导入（已有 API Key 已保留）');
                        }
                      } catch {
                        onNotify('导入失败：JSON 格式无效');
                      }
                    };
                    reader.readAsText(file);
                  }}
                />
                <div className="option-pill-grid-3">
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => {
                      const sanitized = providers.map((p) => ({ ...p, apiKey: '' }));
                      const blob = new Blob(
                        [
                          JSON.stringify(
                            { version: 1, exportedAt: new Date().toISOString(), providers: sanitized, settings, skills },
                            null,
                            2,
                          ),
                        ],
                        { type: 'application/json' },
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'prismside-config-safe.json';
                      a.click();
                      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                      onNotify('已导出脱敏配置');
                    }}
                  >
                    <Download size={12} />
                    脱敏导出
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => {
                      const hasKeys = providers.some((p) => p.apiKey.trim().length > 0);
                      if (
                        hasKeys &&
                        !window.confirm(
                          '「完整备份」会包含所有已填写的明文 API Key，请妥善保管，切勿上传到 GitHub 或分享给他人。确认继续导出？',
                        )
                      ) {
                        return;
                      }
                      const blob = new Blob(
                        [
                          JSON.stringify(
                            { version: 1, exportedAt: new Date().toISOString(), providers, settings, skills },
                            null,
                            2,
                          ),
                        ],
                        { type: 'application/json' },
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'prismside-config-full.json';
                      a.click();
                      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                      onNotify('已导出完整备份（含明文密钥，请勿外传）');
                    }}
                  >
                    <Download size={12} />
                    完整备份
                  </button>
                  <button
                    type="button"
                    className="btn btn-accent btn-xs"
                    onClick={() => importConfigRef.current?.click()}
                  >
                    <Upload size={12} />
                    导入恢复
                  </button>
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">Markdown 导出格式</div>
              <div className="inset-list">
                <div className="inset-row">
                  <span className="nav-row-label">包含 YAML Frontmatter</span>
                  <button
                    type="button"
                    className={`switch ${settings.exportIncludeFrontmatter ? 'on' : ''}`}
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        exportIncludeFrontmatter: !settings.exportIncludeFrontmatter,
                      })
                    }
                  />
                </div>
                <div className="inset-row" style={{ gap: 8 }}>
                  <input
                    className="field-input"
                    style={{ height: 30, padding: '0 9px', fontSize: 12 }}
                    placeholder="用户称呼"
                    value={settings.exportUserLabel}
                    onChange={(e) => onUpdateSettings({ ...settings, exportUserLabel: e.target.value })}
                  />
                  <input
                    className="field-input"
                    style={{ height: 30, padding: '0 9px', fontSize: 12 }}
                    placeholder="助手称呼"
                    value={settings.exportAssistantLabel}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, exportAssistantLabel: e.target.value })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-label">快捷键</div>
              <div className="inset-list">
                <div className="inset-row">
                  <span className="nav-row-label">开关侧边栏</span>
                  <span className="provider-badge-pill">Alt + K</span>
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">一键总结当前页</span>
                  <span className="provider-badge-pill">Alt + S</span>
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">框选网页区域提问</span>
                  <span className="provider-badge-pill">Alt + A</span>
                </div>
                <div className="inset-row">
                  <span className="nav-row-label">引用标签页 / 调用技能</span>
                  <span className="provider-badge-pill">@ 与 /</span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
