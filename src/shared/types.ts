export type ProviderProtocol = 'openai' | 'anthropic' | 'gemini';

export interface ModelOption {
  id: string;
  name: string;
  contextWindow?: string;
  contextTokens?: number;
  supportsVision?: boolean;
  supportsReasoning?: boolean;
  badge?: string;
}

export interface ProviderConfig {
  id: string;
  name: string;
  shortName: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;
  isCustom?: boolean;
  noKeyRequired?: boolean;
  models: ModelOption[];
  defaultModelId: string;
  extraHeaders?: Record<string, string>;
  website?: string;
  apiKeyPlaceholder?: string;
  brandColor: string;
}

export interface PromptSkill {
  id: string;
  name: string;
  description: string;
  prompt: string;
  category: 'builtin' | 'custom' | 'agent';
  icon: string;
  showInSelectionBar: boolean;
  showInContextMenu: boolean;
  showInSlashMenu: boolean;
  isAgentSkill?: boolean;
  recordedSteps?: RecordedAction[];
  createdAt: number;
}

export interface RecordedAction {
  id: string;
  type: 'click' | 'type' | 'select' | 'navigate';
  url: string;
  pageTitle?: string;
  selector?: string;
  label: string;
  value?: string;
  timestamp: number;
}

export interface VideoPageMeta {
  platform: 'youtube' | 'bilibili' | 'html5';
  videoId?: string;
  author?: string;
  durationSec?: number;
  subtitleLang?: string;
  hasTranscript: boolean;
  transcript?: string;
  note?: string;
}

export interface PageContext {
  tabId?: number;
  url: string;
  title: string;
  favicon?: string;
  description?: string;
  text: string;
  headings: string[];
  selectedText?: string;
  tables?: string[];
  links?: Array<{ text: string; href: string }>;
  video?: VideoPageMeta;
  extractedAt: number;
  charCount: number;
}

export interface TabBrief {
  id: number;
  title: string;
  url: string;
  favIconUrl?: string;
  active: boolean;
  pinned?: boolean;
  windowId?: number;
}

export interface DomElementInfo {
  id: number;
  frameId?: number;
  tag: string;
  role?: string;
  text: string;
  label?: string;
  group?: string;
  type?: string;
  placeholder?: string;
  href?: string;
  value?: string;
  checked?: boolean;
  options?: string[];
  ariaLabel?: string;
}

export interface PageSnapshot {
  tabId?: number;
  url: string;
  title: string;
  scrollY: number;
  scrollHeight: number;
  viewportHeight: number;
  textExcerpt: string;
  elements: DomElementInfo[];
}

export type BrowserControlMode = 'off' | 'ask' | 'auto';
export type DownloadSaveMode = 'ask' | 'folder' | 'default';
export type ContentWidthMode = 'narrow' | 'standard' | 'wide' | 'full';

export interface ThemeAppearanceConfig {
  presetId: string;
  customAccent: string;
  surfaceStyle: 'crisp' | 'glass' | 'minimal';
  radiusStyle: 'sharp' | 'balanced' | 'rounded';
  fontStyle: 'editorial' | 'modern' | 'mono';
  messageStyle: 'editorial' | 'carded';
  contentWidth: ContentWidthMode;
  ambientGlow: boolean;
  wallpaperDataUrl: string;
  wallpaperOpacity: number;
  wallpaperBlur: number;
}

export type AgentActionType =
  | 'list_tabs'
  | 'switch_tab'
  | 'open_tab'
  | 'close_tab'
  | 'read_tab'
  | 'inspect_page'
  | 'screenshot_tab'
  | 'click'
  | 'type'
  | 'select_option'
  | 'check_toggle'
  | 'press_key'
  | 'scroll'
  | 'wait'
  | 'navigate'
  | 'go_back'
  | 'reload'
  | 'extract_links'
  | 'extract_tables'
  | 'highlight_text'
  | 'download_file'
  | 'done';

export interface AgentAction {
  type: AgentActionType;
  tabId?: number;
  frameId?: number;
  elementId?: number;
  text?: string;
  value?: string;
  checked?: boolean;
  key?: string;
  submit?: boolean;
  clear?: boolean;
  active?: boolean;
  direction?: 'up' | 'down';
  amount?: number;
  toBottom?: boolean;
  toTop?: boolean;
  ms?: number;
  url?: string;
  urls?: string[];
  items?: Array<{ url: string; filename?: string }>;
  filename?: string;
  subfolder?: string;
  query?: string;
  reason?: string;
  summary?: string;
}

export interface AgentStepRecord {
  id: string;
  stepNumber: number;
  action: AgentAction;
  status: 'pending' | 'running' | 'success' | 'error' | 'skipped';
  result?: string;
  targetTabTitle?: string;
  timestamp: number;
}

export interface ChatImage {
  id: string;
  dataUrl: string;
  mimeType: string;
  name?: string;
}

export interface ChatFileAttachment {
  id: string;
  name: string;
  mimeType: string;
  content: string;
  size: number;
}

export interface AttachedPageRef {
  tabId?: number;
  title: string;
  url: string;
  favicon?: string;
  charCount: number;
  isSelection?: boolean;
}

export interface RegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface LiveSelectionState {
  text: string;
  pageTitle: string;
  pageUrl: string;
  tabId?: number;
  locked: boolean;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  providerId?: string;
  providerName?: string;
  modelId?: string;
  modelName?: string;
  images?: ChatImage[];
  files?: ChatFileAttachment[];
  attachedPages?: AttachedPageRef[];
  agentSteps?: AgentStepRecord[];
  createdAt: number;
  durationMs?: number;
  error?: string;
  isStreaming?: boolean;
}

export type ConversationLifecycleMode = 'pinned' | 'archived' | 'iterative' | 'ephemeral';

export interface ConversationLedgerConfig {
  enabled: boolean;
  dryRun: boolean;
  ephemeralIdleDays: number;
  iterativeIdleDays: number; // 0 means never auto-clean iterative chats
  archiveGraceHours: number;
  trashRetentionDays: number;
  restoreProtectionDays: number;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  archivedAt?: number;
  restoreProtectedUntil?: number;
  pageUrl?: string;
  pageTitle?: string;
}

export interface ConversationTrashEntry {
  id: string;
  conversation: Conversation;
  lifecycleMode: ConversationLifecycleMode;
  reason: 'ephemeral_idle' | 'iterative_idle' | 'archived_grace' | 'manual_delete';
  movedAt: number;
  expiresAt: number;
  batchId: string;
  estimatedBytes: number;
}

export interface ConversationLedgerStats {
  totalMoved: number;
  totalPurged: number;
  totalRestored: number;
  reclaimedBytes: number;
  lastSweepAt?: number;
  lastBatchMoved: number;
  lastBatchPurged: number;
}

export interface AppSettings {
  theme: 'system' | 'light' | 'dark';
  appearance: ThemeAppearanceConfig;
  fontSize: 'sm' | 'md' | 'lg';
  autoAttachActiveTab: boolean;
  maxPageChars: number;
  enableSelectionToolbar: boolean;
  enableFloatingBall: boolean;
  inlineQuickPopover: boolean;
  excludedDomains: string[];
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  browserControlMode: BrowserControlMode;
  downloadSaveMode: DownloadSaveMode;
  conversationLedger: ConversationLedgerConfig;
  agentMaxSteps: number;
  agentConfirmBeforeAction: boolean;
  exportIncludeFrontmatter: boolean;
  exportUserLabel: string;
  exportAssistantLabel: string;
  activeProviderId: string;
  activeModelId: string;
  pinnedModels: Array<{ providerId: string; modelId: string }>;
}

export type ScheduleFrequency = 'interval' | 'daily' | 'weekly' | 'once';

export interface ScheduledTask {
  id: string;
  name: string;
  enabled: boolean;
  urls: string[];
  prompt: string;
  skillId?: string;
  mode: 'fetch_summary' | 'open_tab_summary';
  scheduleType: ScheduleFrequency;
  intervalMinutes?: number;
  timeOfDay?: string; // "HH:MM"
  weekdays?: number[]; // 0=Sun..6=Sat
  onceAt?: number;
  providerId?: string;
  modelId?: string;
  notifyOnComplete: boolean;
  lastRunAt?: number;
  lastStatus?: 'success' | 'error' | 'running';
  lastSummary?: string;
  lastError?: string;
  lastConversationId?: string;
  nextRunAt?: number;
  createdAt: number;
}

export interface PendingActionPayload {
  id: string;
  type: 'prompt' | 'summarize' | 'ask_selection' | 'handoff_qa' | 'region_crop' | 'open_conversation' | 'open_only';
  prompt?: string;
  assistantReply?: string;
  modelLabel?: string;
  skillId?: string;
  skillName?: string;
  selectedText?: string;
  imageDataUrl?: string;
  regionRect?: RegionRect;
  conversationId?: string;
  pageUrl?: string;
  pageTitle?: string;
  tabId?: number;
  autoSend?: boolean;
  createdAt: number;
}

export interface TabPermissionState {
  tabId?: number;
  url: string;
  origin?: string;
  hasHostPermission: boolean;
  hasAllSitesPermission: boolean;
  restricted: boolean;
  reason?: string;
}

export type RuntimeMessage =
  | { type: 'PING' }
  | { type: 'GET_TAB_PERMISSION_STATE'; tabId?: number }
  | { type: 'OPEN_EXTENSION_SETTINGS' }
  | { type: 'REINJECT_ACTIVE_TAB'; tabId?: number }
  | { type: 'EXTRACT_PAGE_CONTENT'; maxChars?: number }
  | { type: 'EXTRACT_HTML5_VIDEO_TRACKS' }
  | { type: 'SEEK_VIDEO_TIME'; seconds: number }
  | { type: 'SEEK_ACTIVE_TAB_VIDEO'; seconds: number; tabId?: number }
  | { type: 'LIVE_SELECTION_CHANGED'; text: string; pageTitle: string; pageUrl: string; tabId?: number }
  | { type: 'START_REGION_SELECT' }
  | { type: 'START_REGION_SELECT_ACTIVE' }
  | { type: 'REGION_SELECTED_CAPTURE'; rect: RegionRect; pageTitle: string; pageUrl: string }
  | { type: 'INSERT_TEXT_TO_PAGE'; text: string }
  | { type: 'INSERT_TEXT_TO_ACTIVE_TAB'; text: string; tabId?: number }
  | { type: 'GET_DOM_SNAPSHOT'; maxElements?: number }
  | { type: 'EXECUTE_DOM_ACTION'; action: AgentAction }
  | { type: 'AGENT_SET_BANNER'; active: boolean; text?: string }
  | { type: 'START_RECORDING' }
  | { type: 'STOP_RECORDING' }
  | { type: 'RECORDED_ACTION_EVENT'; action: RecordedAction }
  | { type: 'GET_ACTIVE_TAB_CONTEXT'; maxChars?: number }
  | { type: 'GET_TAB_CONTEXT'; tabId: number; maxChars?: number }
  | { type: 'LIST_OPEN_TABS'; allWindows?: boolean }
  | { type: 'CAPTURE_VISIBLE_TAB'; tabId?: number }
  | { type: 'OPEN_SIDEPANEL_REQUEST'; payload?: Omit<PendingActionPayload, 'id' | 'createdAt'> }
  | { type: 'INLINE_LLM_REQUEST'; requestId: string; prompt: string; selectedText?: string; pageTitle?: string; pageUrl?: string }
  | { type: 'INLINE_LLM_ABORT'; requestId: string }
  | { type: 'CONSUME_PENDING_ACTION' }
  | { type: 'SIDEPANEL_ACTION_PUSH'; payload: PendingActionPayload }
  | { type: 'SETTINGS_UPDATED'; settings: AppSettings }
  | { type: 'SKILLS_UPDATED'; skills: PromptSkill[] }
  | { type: 'SCHEDULES_UPDATED'; tasks: ScheduledTask[] }
  | { type: 'SCHEDULES_CHANGED' }
  | { type: 'CONVERSATIONS_CHANGED' }
  | { type: 'RUN_SCHEDULE_NOW'; taskId: string }
  | { type: 'AGENT_RUN_ACTION'; tabId?: number; action: AgentAction }
  | {
      type: 'RESOLVE_DOWNLOAD_ITEMS';
      tabId?: number;
      items: Array<{ url: string; filename?: string }>;
    }
  | { type: 'AGENT_GET_SNAPSHOT_ON_TAB'; tabId: number }
  | { type: 'AGENT_BROADCAST_BANNER'; tabId?: number; active: boolean; text?: string }
  | { type: 'AGENT_USER_ABORT' }
  | { type: 'RECORDING_SET_ACTIVE'; active: boolean };
