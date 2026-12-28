import {
  DEFAULT_CONVERSATION_LEDGER,
  DEFAULT_CONVERSATION_LEDGER_STATS,
  sanitizeLedgerConfig,
} from './conversationLedger';
import { DEFAULT_PROVIDERS } from './providers';
import { DEFAULT_SKILLS } from './skills';
import { DEFAULT_APPEARANCE } from './themes';
import type {
  AppSettings,
  Conversation,
  ConversationLedgerStats,
  ConversationTrashEntry,
  PendingActionPayload,
  PromptSkill,
  ProviderConfig,
  ScheduledTask,
} from './types';

export const STORAGE_KEYS = {
  PROVIDERS: 'prismside_providers_v1',
  SETTINGS: 'prismside_settings_v1',
  SKILLS: 'prismside_skills_v1',
  CONVERSATIONS: 'prismside_conversations_v1',
  CONVERSATION_TRASH: 'prismside_conv_trash_v1',
  CONVERSATION_LEDGER_STATS: 'prismside_conv_ledger_stats_v1',
  SCHEDULES: 'prismside_schedules_v1',
  PENDING_ACTION: 'prismside_pending_action_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  appearance: { ...DEFAULT_APPEARANCE },
  fontSize: 'md',
  autoAttachActiveTab: true,
  maxPageChars: 18000,
  enableSelectionToolbar: true,
  enableFloatingBall: true,
  inlineQuickPopover: true,
  excludedDomains: [],
  systemPrompt:
    '你是 PrismSide（棱镜侧栏），嵌入在浏览器中的专业多模型 AI 阅读、解题与全页面助手。回答严谨清晰、逻辑分明；当涉及数学推导、物理或统计公式时，请使用规范的 LaTeX 语法（行内公式 `$...$`，独立公式 `$$...$$`，最终核心结论可用 `\\boxed{...}` 突出）。当提供了当前网页或引用标签页内容时，优先基于实际页面作答，不编造不存在的细节。默认使用中文回复。',
  temperature: 0.6,
  maxTokens: 4096,
  browserControlMode: 'ask',
  downloadSaveMode: 'ask',
  conversationLedger: { ...DEFAULT_CONVERSATION_LEDGER },
  agentMaxSteps: 8,
  agentConfirmBeforeAction: true,
  exportIncludeFrontmatter: true,
  exportUserLabel: '用户',
  exportAssistantLabel: 'AI 助手',
  activeProviderId: 'kimi',
  activeModelId: 'kimi-k2.5',
  pinnedModels: [
    { providerId: 'kimi', modelId: 'kimi-k2.5' },
    { providerId: 'deepseek', modelId: 'deepseek-reasoner' },
    { providerId: 'anthropic', modelId: 'claude-sonnet-4-6' },
    { providerId: 'gemini', modelId: 'gemini-2.5-flash' },
  ],
};

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

async function rawGet<T>(key: string): Promise<T | undefined> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get(key);
    return res[key] as T | undefined;
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

async function rawSet(key: string, value: unknown): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors in preview mode
  }
}

async function rawRemove(key: string): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.remove(key);
    return;
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage restriction in sandboxed preview
  }
}

export async function loadProviders(): Promise<ProviderConfig[]> {
  const stored = await rawGet<ProviderConfig[]>(STORAGE_KEYS.PROVIDERS);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_PROVIDERS.map((p) => ({ ...p, models: [...p.models] }));
  }

  const storedMap = new Map(stored.map((p) => [p.id, p]));
  const merged: ProviderConfig[] = [];

  for (const preset of DEFAULT_PROVIDERS) {
    const existing = storedMap.get(preset.id);
    if (existing) {
      merged.push({
        ...preset,
        ...existing,
        models: existing.models && existing.models.length > 0 ? existing.models : [...preset.models],
      });
      storedMap.delete(preset.id);
    } else {
      merged.push({ ...preset, models: [...preset.models] });
    }
  }

  for (const custom of storedMap.values()) {
    merged.push(custom);
  }
  return merged;
}

export async function saveProviders(providers: ProviderConfig[]): Promise<void> {
  await rawSet(STORAGE_KEYS.PROVIDERS, providers);
}

export async function loadSettings(): Promise<AppSettings> {
  const stored = await rawGet<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS);
  const rawControl = stored?.browserControlMode;
  const browserControlMode =
    rawControl === 'off' || rawControl === 'ask' || rawControl === 'auto'
      ? rawControl
      : DEFAULT_SETTINGS.browserControlMode;
  const rawDl = stored?.downloadSaveMode;
  const downloadSaveMode =
    rawDl === 'ask' || rawDl === 'folder' || rawDl === 'default'
      ? rawDl
      : DEFAULT_SETTINGS.downloadSaveMode;
  const rawFont = stored?.fontSize;
  const fontSize =
    rawFont === 'sm' || rawFont === 'md' || rawFont === 'lg' ? rawFont : DEFAULT_SETTINGS.fontSize;

  return {
    ...DEFAULT_SETTINGS,
    ...(stored || {}),
    browserControlMode,
    downloadSaveMode,
    conversationLedger: sanitizeLedgerConfig(stored?.conversationLedger),
    fontSize,
    temperature:
      typeof stored?.temperature === 'number' && Number.isFinite(stored.temperature)
        ? Math.min(2, Math.max(0, stored.temperature))
        : DEFAULT_SETTINGS.temperature,
    maxTokens:
      typeof stored?.maxTokens === 'number' && Number.isFinite(stored.maxTokens)
        ? Math.max(256, Math.round(stored.maxTokens))
        : DEFAULT_SETTINGS.maxTokens,
    maxPageChars:
      typeof stored?.maxPageChars === 'number' && Number.isFinite(stored.maxPageChars)
        ? Math.max(2000, Math.round(stored.maxPageChars))
        : DEFAULT_SETTINGS.maxPageChars,
    agentMaxSteps:
      typeof stored?.agentMaxSteps === 'number' && Number.isFinite(stored.agentMaxSteps)
        ? Math.min(20, Math.max(1, Math.round(stored.agentMaxSteps)))
        : DEFAULT_SETTINGS.agentMaxSteps,
    appearance: {
      ...DEFAULT_APPEARANCE,
      ...(stored?.appearance || {}),
    },
    excludedDomains: Array.isArray(stored?.excludedDomains)
      ? stored.excludedDomains.filter((d): d is string => typeof d === 'string')
      : DEFAULT_SETTINGS.excludedDomains,
    pinnedModels: Array.isArray(stored?.pinnedModels)
      ? stored.pinnedModels.filter(
          (p): p is { providerId: string; modelId: string } =>
            Boolean(p && typeof p.providerId === 'string' && typeof p.modelId === 'string'),
        )
      : DEFAULT_SETTINGS.pinnedModels,
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await rawSet(STORAGE_KEYS.SETTINGS, settings);
}

export async function loadSkills(): Promise<PromptSkill[]> {
  const stored = await rawGet<PromptSkill[]>(STORAGE_KEYS.SKILLS);
  // Distinguish uninitialized (`undefined`) from intentionally emptied (`[]`) so deleting all skills never resurrects defaults
  if (stored === undefined || !Array.isArray(stored)) {
    return [...DEFAULT_SKILLS];
  }
  return stored;
}

export async function saveSkills(skills: PromptSkill[]): Promise<void> {
  await rawSet(STORAGE_KEYS.SKILLS, skills);
}

export async function loadConversations(): Promise<Conversation[]> {
  const stored = await rawGet<Conversation[]>(STORAGE_KEYS.CONVERSATIONS);
  if (!stored || !Array.isArray(stored)) return [];
  // Clear any stale `isStreaming: true` left behind if Side Panel was closed mid-stream
  const sanitized = stored.map((conv) => ({
    ...conv,
    messages: Array.isArray(conv.messages)
      ? conv.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
      : [],
  }));
  return sanitized.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export async function saveConversations(conversations: Conversation[]): Promise<void> {
  // Always keep pinned conversations first before trimming to 80
  const sorted = [...conversations].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
  const trimmed = sorted.slice(0, 80);
  await rawSet(STORAGE_KEYS.CONVERSATIONS, trimmed);
}

export async function loadScheduledTasks(): Promise<ScheduledTask[]> {
  const stored = await rawGet<ScheduledTask[]>(STORAGE_KEYS.SCHEDULES);
  if (!stored || !Array.isArray(stored)) return [];
  return stored;
}

export async function loadConversationTrash(): Promise<ConversationTrashEntry[]> {
  const stored = await rawGet<ConversationTrashEntry[]>(STORAGE_KEYS.CONVERSATION_TRASH);
  if (!stored || !Array.isArray(stored)) return [];
  return stored.filter((e) => Boolean(e && typeof e.id === 'string' && e.conversation));
}

export async function saveConversationTrash(entries: ConversationTrashEntry[]): Promise<void> {
  await rawSet(STORAGE_KEYS.CONVERSATION_TRASH, entries.slice(0, 120));
}

export async function loadConversationLedgerStats(): Promise<ConversationLedgerStats> {
  const stored = await rawGet<Partial<ConversationLedgerStats>>(
    STORAGE_KEYS.CONVERSATION_LEDGER_STATS,
  );
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_CONVERSATION_LEDGER_STATS };
  }
  return {
    ...DEFAULT_CONVERSATION_LEDGER_STATS,
    ...stored,
  };
}

export async function saveConversationLedgerStats(stats: ConversationLedgerStats): Promise<void> {
  await rawSet(STORAGE_KEYS.CONVERSATION_LEDGER_STATS, stats);
}

export async function saveScheduledTasks(tasks: ScheduledTask[]): Promise<void> {
  await rawSet(STORAGE_KEYS.SCHEDULES, tasks);
}

export async function setPendingAction(payload: PendingActionPayload): Promise<void> {
  await rawSet(STORAGE_KEYS.PENDING_ACTION, payload);
}

export async function clearPendingAction(): Promise<void> {
  await rawRemove(STORAGE_KEYS.PENDING_ACTION);
}

export async function consumePendingAction(): Promise<PendingActionPayload | null> {
  const pending = await rawGet<PendingActionPayload>(STORAGE_KEYS.PENDING_ACTION);
  if (!pending) return null;
  await rawRemove(STORAGE_KEYS.PENDING_ACTION);
  if (Date.now() - pending.createdAt > 120_000) return null;
  return pending;
}
