import type {
  AgentAction,
  AppSettings,
  PageContext,
  PageSnapshot,
  PendingActionPayload,
  PromptSkill,
  RegionRect,
  ScheduledTask,
  TabBrief,
  TabPermissionState,
} from '../shared/types';

export function isExtensionRuntime(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
}

const DEMO_TABS: TabBrief[] = [
  {
    id: 101,
    title: '超几何分布方差推导与有限总体修正系数 — 概率论笔记',
    url: 'https://example.com/math/hypergeometric-variance',
    active: true,
  },
  {
    id: 102,
    title: 'API Pricing Comparison: OpenAI, Claude, Gemini, DeepSeek & Kimi',
    url: 'https://example.com/benchmarks/llm-pricing-2026',
    active: false,
  },
  {
    id: 103,
    title: 'Chrome Extension Manifest V3 Side Panel & Tab Control API',
    url: 'https://developer.chrome.com/docs/extensions/reference/api/sidePanel',
    active: false,
  },
];

const DEMO_PAGE_CONTEXT: PageContext = {
  tabId: 101,
  url: 'https://example.com/math/hypergeometric-variance',
  title: '超几何分布方差推导与有限总体修正系数 — 概率论笔记',
  description: '利用示性随机变量分解推导不放回抽样（超几何分布）的方差公式与有限总体修正系数（FPC）。',
  headings: [
    '示性随机变量分解',
    '协方差计算与有限总体修正系数',
    '与二项分布方差的对比',
  ],
  text: [
    '# 超几何分布方差推导',
    '从包含 N 个元素（其中 K 个成功，p = K/N, q = 1-p）的总体中不放回抽取 n 个元素，设 X 为成功次数，可写为 X = I_1 + I_2 + ... + I_n。',
    '每个示性变量方差为 pq，任意两个不同示性变量协方差为 -pq/(N-1)。由此推出 Var(X) = np(1-p)(N-n)/(N-1)。',
  ].join('\n\n'),
  extractedAt: Date.now(),
  charCount: 428,
};

async function sendBgMessage<T = any>(msg: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response as T);
    });
  });
}

export async function fetchActiveTabContext(maxChars = 18000): Promise<PageContext | null> {
  if (!isExtensionRuntime()) return { ...DEMO_PAGE_CONTEXT, extractedAt: Date.now() };
  try {
    const res = await sendBgMessage<{ ok: boolean; data?: PageContext }>({
      type: 'GET_ACTIVE_TAB_CONTEXT',
      maxChars,
    });
    return res?.ok && res.data ? res.data : null;
  } catch {
    return null;
  }
}

export async function fetchTabContextById(
  tabId: number,
  maxChars = 18000,
): Promise<PageContext | null> {
  if (!isExtensionRuntime()) {
    const tab = DEMO_TABS.find((t) => t.id === tabId);
    return {
      ...DEMO_PAGE_CONTEXT,
      tabId,
      title: tab?.title || DEMO_PAGE_CONTEXT.title,
      url: tab?.url || DEMO_PAGE_CONTEXT.url,
    };
  }
  try {
    const res = await sendBgMessage<{ ok: boolean; data?: PageContext }>({
      type: 'GET_TAB_CONTEXT',
      tabId,
      maxChars,
    });
    return res?.ok && res.data ? res.data : null;
  } catch {
    return null;
  }
}

export async function listOpenTabs(allWindows = true): Promise<TabBrief[]> {
  if (!isExtensionRuntime()) return DEMO_TABS;
  try {
    const res = await sendBgMessage<{ ok: boolean; data?: TabBrief[] }>({
      type: 'LIST_OPEN_TABS',
      allWindows,
    });
    return res?.ok && Array.isArray(res.data) ? res.data : [];
  } catch {
    return [];
  }
}

export async function captureVisibleTabScreenshot(): Promise<string> {
  if (!isExtensionRuntime()) {
    throw new Error('截屏功能需要在 Chrome / Edge 扩展环境中运行');
  }
  const res = await sendBgMessage<{ ok: boolean; dataUrl?: string; error?: string }>({
    type: 'CAPTURE_VISIBLE_TAB',
  });
  if (!res?.ok || !res.dataUrl) {
    throw new Error(res?.error || '无法截取当前页面画面');
  }
  return res.dataUrl;
}

export async function consumePendingSidePanelAction(): Promise<PendingActionPayload | null> {
  if (!isExtensionRuntime()) return null;
  try {
    const res = await sendBgMessage<{ ok: boolean; data?: PendingActionPayload | null }>({
      type: 'CONSUME_PENDING_ACTION',
    });
    return res?.ok ? res.data ?? null : null;
  } catch {
    return null;
  }
}

export async function notifySettingsUpdated(settings: AppSettings): Promise<void> {
  if (!isExtensionRuntime()) return;
  await sendBgMessage({ type: 'SETTINGS_UPDATED', settings }).catch(() => {});
}

export async function notifySkillsUpdated(skills: PromptSkill[]): Promise<void> {
  if (!isExtensionRuntime()) return;
  await sendBgMessage({ type: 'SKILLS_UPDATED', skills }).catch(() => {});
}

export async function notifySchedulesUpdated(tasks: ScheduledTask[]): Promise<void> {
  if (!isExtensionRuntime()) return;
  await sendBgMessage({ type: 'SCHEDULES_UPDATED', tasks }).catch(() => {});
}

export async function runScheduledTaskNow(taskId: string): Promise<{
  ok: boolean;
  conversationId?: string;
  summary?: string;
  error?: string;
}> {
  if (!isExtensionRuntime()) {
    return {
      ok: false,
      error: '当前为浏览器预览模式，后台定时执行需在 Chrome / Edge 扩展环境中运行',
    };
  }
  try {
    const res = await sendBgMessage<{
      ok: boolean;
      conversationId?: string;
      summary?: string;
      error?: string;
    }>({ type: 'RUN_SCHEDULE_NOW', taskId });
    return res || { ok: false, error: '执行无响应' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '执行失败' };
  }
}

export async function getAgentDomSnapshot(tabId: number): Promise<PageSnapshot> {
  if (!isExtensionRuntime()) {
    return {
      tabId,
      url: DEMO_PAGE_CONTEXT.url,
      title: DEMO_PAGE_CONTEXT.title,
      scrollY: 0,
      scrollHeight: 2400,
      viewportHeight: 900,
      textExcerpt: DEMO_PAGE_CONTEXT.text,
      elements: [
        { id: 1, tag: 'input', type: 'search', placeholder: '搜索公式或题目…', text: '' },
        { id: 2, tag: 'button', text: '展开详细解答' },
        { id: 3, tag: 'a', text: '相关例题练习', href: 'https://example.com/exercises' },
      ],
    };
  }
  const res = await sendBgMessage<{ ok: boolean; data?: PageSnapshot; error?: string }>({
    type: 'AGENT_GET_SNAPSHOT_ON_TAB',
    tabId,
  });
  if (!res?.ok || !res.data) {
    throw new Error(res?.error || '无法读取页面 DOM 快照');
  }
  return res.data;
}

export async function runMultiTabAgentAction(
  action: AgentAction,
  tabId?: number,
): Promise<{
  ok: boolean;
  result: string;
  focusedTabId?: number;
  snapshot?: PageSnapshot;
  screenshotDataUrl?: string;
}> {
  if (!isExtensionRuntime()) {
    return {
      ok: true,
      result: `[预览模拟] 已在标签页 #${action.tabId ?? tabId ?? 101} 执行 ${action.type}`,
      focusedTabId: action.tabId ?? tabId ?? 101,
    };
  }
  const res = await sendBgMessage<{
    ok: boolean;
    result?: string;
    error?: string;
    focusedTabId?: number;
    snapshot?: PageSnapshot;
    screenshotDataUrl?: string;
  }>({
    type: 'AGENT_RUN_ACTION',
    tabId,
    action,
  });
  return {
    ok: Boolean(res?.ok),
    result: res?.result || res?.error || '操作完成',
    focusedTabId: res?.focusedTabId,
    snapshot: res?.snapshot,
    screenshotDataUrl: res?.screenshotDataUrl,
  };
}

export async function setAgentBanner(active: boolean, text?: string, tabId?: number): Promise<void> {
  if (!isExtensionRuntime()) return;
  await sendBgMessage({ type: 'AGENT_BROADCAST_BANNER', active, text, tabId }).catch(() => {});
}

export async function setRecordingActive(active: boolean): Promise<void> {
  if (!isExtensionRuntime()) return;
  await sendBgMessage({ type: 'RECORDING_SET_ACTIVE', active }).catch(() => {});
}

export async function seekActiveTabVideo(
  seconds: number,
  tabId?: number,
): Promise<{ ok: boolean; result: string }> {
  if (!isExtensionRuntime()) {
    return { ok: true, result: `预览模式：模拟跳转到 ${Math.floor(seconds)} 秒` };
  }
  const res = await sendBgMessage<{ ok: boolean; result?: string; error?: string }>({
    type: 'SEEK_ACTIVE_TAB_VIDEO',
    seconds,
    tabId,
  });
  return {
    ok: Boolean(res?.ok),
    result: res?.result || res?.error || '跳转失败',
  };
}

export async function startRegionSelectOnActiveTab(): Promise<{ ok: boolean; error?: string }> {
  if (!isExtensionRuntime()) {
    return { ok: false, error: '框选截图需在 Chrome / Edge 扩展中使用' };
  }
  try {
    const res = await sendBgMessage<{ ok: boolean; error?: string }>({
      type: 'START_REGION_SELECT_ACTIVE',
    });
    return { ok: Boolean(res?.ok), error: res?.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '启动框选失败' };
  }
}

export async function insertTextIntoActiveTab(
  text: string,
  tabId?: number,
): Promise<{ ok: boolean; result: string }> {
  if (!isExtensionRuntime()) {
    return { ok: false, result: '当前为预览模式，已复制到剪贴板' };
  }
  try {
    const res = await sendBgMessage<{ ok: boolean; result?: string; error?: string }>({
      type: 'INSERT_TEXT_TO_ACTIVE_TAB',
      text,
      tabId,
    });
    return { ok: Boolean(res?.ok), result: res?.result || res?.error || '回填失败' };
  } catch (err) {
    return { ok: false, result: err instanceof Error ? err.message : '回填失败' };
  }
}

export async function fetchActiveTabPermissionState(
  tabId?: number,
): Promise<TabPermissionState | null> {
  if (!isExtensionRuntime()) {
    return {
      url: DEMO_PAGE_CONTEXT.url,
      origin: 'https://example.com',
      hasHostPermission: true,
      hasAllSitesPermission: true,
      restricted: false,
    };
  }
  try {
    const res = await sendBgMessage<{ ok: boolean; data?: TabPermissionState }>({
      type: 'GET_TAB_PERMISSION_STATE',
      tabId,
    });
    return res?.ok && res.data ? res.data : null;
  } catch {
    return null;
  }
}

/**
 * Must be called directly from a user click handler (user gesture) in the Side Panel.
 * Attempts runtime permission grant AND verifies actual tab script injection.
 */
export async function requestSiteAccessPermission(origin?: string): Promise<{
  granted: boolean;
  error?: string;
}> {
  if (!isExtensionRuntime()) {
    return { granted: false, error: '当前环境不支持动态申请权限' };
  }
  const verifyInjection = async (): Promise<{ granted: boolean; error?: string }> => {
    const inject = await sendBgMessage<{ ok: boolean; error?: string }>({
      type: 'REINJECT_ACTIVE_TAB',
    }).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    if (inject?.ok) {
      return { granted: true };
    }
    return {
      granted: false,
      error: inject?.error || '浏览器仍禁止向此标签页注入脚本',
    };
  };

  if (chrome.permissions?.request) {
    // MV3 requires a single chrome.permissions.request call directly inside the user gesture (no sequential awaits)
    const targetOrigins =
      origin && /^https?:\/\//i.test(origin)
        ? [`${origin}/*`]
        : ['http://*/*', 'https://*/*'];
    try {
      const ok = await chrome.permissions.request({ origins: targetOrigins });
      if (ok) {
        return await verifyInjection();
      }
    } catch {
      // Fall through to injection diagnostic
    }
  }

  return await verifyInjection();
}

export async function openExtensionPermissionPage(): Promise<void> {
  if (!isExtensionRuntime()) return;
  await sendBgMessage({ type: 'OPEN_EXTENSION_SETTINGS' }).catch(() => {});
}

export interface ResolvedDownloadItem {
  ok: boolean;
  originalUrl: string;
  downloadUrl?: string;
  wrapperTitle?: string;
  filename?: string;
  note?: string;
  error?: string;
}

export async function resolveDownloadItems(
  items: Array<{ url: string; filename?: string }>,
  tabId?: number,
): Promise<ResolvedDownloadItem[]> {
  if (!isExtensionRuntime()) {
    return items.map((i) => ({ ok: true, originalUrl: i.url, downloadUrl: i.url, filename: i.filename }));
  }
  try {
    const res = await sendBgMessage<{ ok: boolean; data?: ResolvedDownloadItem[]; error?: string }>({
      type: 'RESOLVE_DOWNLOAD_ITEMS',
      tabId,
      items,
    });
    if (res?.ok && Array.isArray(res.data)) {
      return res.data;
    }
    return items.map((i) => ({
      ok: false,
      originalUrl: i.url,
      filename: i.filename,
      error: res?.error || '后台解析资源链接失败',
    }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return items.map((i) => ({
      ok: false,
      originalUrl: i.url,
      filename: i.filename,
      error: `无法连接后台解析链接：${msg}`,
    }));
  }
}

/**
 * Crops a full-viewport screenshot PNG data URL to the exact user-dragged region.
 * Computes the true pixel scale from natural image width vs viewport width so HiDPI displays stay razor-sharp.
 */
export function cropImageDataUrl(fullDataUrl: string, rect: RegionRect): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(fullDataUrl);
    img.onload = () => {
      const scaleX = rect.viewportWidth > 0 ? img.naturalWidth / rect.viewportWidth : rect.dpr || 1;
      const scaleY = rect.viewportHeight > 0 ? img.naturalHeight / rect.viewportHeight : rect.dpr || 1;
      const sx = Math.max(0, Math.round(rect.x * scaleX));
      const sy = Math.max(0, Math.round(rect.y * scaleY));
      const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(rect.width * scaleX)));
      const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(rect.height * scaleY)));

      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(fullDataUrl);
        return;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL('image/png'));
    };
    img.src = fullDataUrl;
  });
}
