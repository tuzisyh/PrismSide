import { executeConversationSweep } from '../shared/conversationLedger';
import {
  extractDirectFileUrlFromWrapperHtml,
  extractLinksFromRawHtml,
  isLikelyDirectFileUrl,
  sanitizeDownloadFilename,
} from '../shared/downloadResolver';
import { streamChat } from '../shared/llmClient';
import {
  ALARM_PREFIX,
  computeNextRunAt,
  extractTextFromRawHtml,
  getAlarmNameForTask,
  getTaskIdFromAlarm,
} from '../shared/scheduler';
import { renderSkillPrompt } from '../shared/skills';
import {
  clearPendingAction,
  consumePendingAction,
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
  saveScheduledTasks,
  setPendingAction,
} from '../shared/storage';
import type {
  AgentAction,
  Conversation,
  DomElementInfo,
  PageContext,
  PageSnapshot,
  PendingActionPayload,
  RuntimeMessage,
  ScheduledTask,
  TabBrief,
  TabPermissionState,
} from '../shared/types';
import { extractVideoMetaForTab } from './videoFetcher';

const MENU_ROOT_ID = 'prismside_root';
const MENU_OPEN_ID = 'prismside_open_panel';
const MENU_SKILL_PREFIX = 'prismside_skill:';
const LEDGER_SWEEP_ALARM = 'prismside_conv_ledger_sweep';

async function ensureConversationLedgerAlarm(): Promise<void> {
  if (!chrome.alarms) return;
  try {
    const existing = await chrome.alarms.get(LEDGER_SWEEP_ALARM);
    if (!existing) {
      await chrome.alarms.create(LEDGER_SWEEP_ALARM, {
        delayInMinutes: 15,
        periodInMinutes: 360,
      });
    }
  } catch {
    // ignore alarm restrictions
  }
}

async function runBackgroundConversationSweep(): Promise<void> {
  try {
    const [settings, conversations, trash, stats] = await Promise.all([
      loadSettings(),
      loadConversations(),
      loadConversationTrash(),
      loadConversationLedgerStats(),
    ]);
    if (!settings.conversationLedger?.enabled || settings.conversationLedger.dryRun) return;
    const res = executeConversationSweep(
      conversations,
      trash,
      stats,
      settings.conversationLedger,
    );
    if (!res.applied) return;
    if (res.plan.toMove.length > 0 || res.plan.toPurge.length > 0) {
      await Promise.all([
        saveConversations(res.nextConversations),
        saveConversationTrash(res.nextTrash),
        saveConversationLedgerStats(res.nextStats),
      ]);
      chrome.runtime.sendMessage({ type: 'CONVERSATIONS_CHANGED' }).catch(() => {});
    } else {
      await saveConversationLedgerStats(res.nextStats);
    }
  } catch {
    // keep silent background sweep resilient
  }
}

function isInjectableUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
}

async function waitForTabComplete(tabId: number, timeoutMs = 4500): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
      resolve();
    };
    const onUpdated = (id: number, info: chrome.tabs.TabChangeInfo) => {
      if (id === tabId && info.status === 'complete') finish();
    };
    const onRemoved = (id: number) => {
      if (id === tabId) finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    chrome.tabs.get(tabId).then((t) => {
      if (t.status === 'complete') finish();
    }).catch(finish);
  });
}

const inflightContentInject = new Map<
  number,
  Promise<{ ok: boolean; error?: string; url?: string }>
>();

async function ensureContentScriptWithReason(
  tabId: number,
): Promise<{ ok: boolean; error?: string; url?: string }> {
  const existing = inflightContentInject.get(tabId);
  if (existing) return existing;

  const task = (async (): Promise<{ ok: boolean; error?: string; url?: string }> => {
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'PING' });
      return { ok: true };
    } catch {
      let tab: chrome.tabs.Tab | undefined;
      try {
        tab = await chrome.tabs.get(tabId);
      } catch (err) {
        return {
          ok: false,
          error: `目标标签页 [tabId=${tabId}] 已关闭或不存在（${err instanceof Error ? err.message : String(err)}）`,
        };
      }

      if (tab.discarded) {
        return {
          ok: false,
          url: tab.url || '',
          error: `标签页 [tabId=${tabId}] 处于休眠状态，请切到该标签页激活后再试`,
        };
      }

      const url = tab.url || '';
      if (!isInjectableUrl(url)) {
        return {
          ok: false,
          url,
          error: `标签页 [tabId=${tabId}] 地址为 ${url || '空白/内置页'}，属于浏览器受限页面，无法注入 DOM 检查`,
        };
      }

      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ['content.js'],
        });
        // Allow freshly injected content script a brief moment to register listeners
        await new Promise((r) => setTimeout(r, 110));
        try {
          await chrome.tabs.sendMessage(tabId, { type: 'PING' });
        } catch {
          // Proceed anyway if executeScript succeeded
        }
        return { ok: true, url };
      } catch (err) {
        const rawErr = err instanceof Error ? err.message : String(err);
        const extPageLabel = /Edg\//i.test(navigator.userAgent || '')
          ? 'edge://extensions'
          : 'chrome://extensions';
        if (/^file:\/\//i.test(url)) {
          return {
            ok: false,
            url,
            error: `本地文件页面 (${url}) 需要先在 ${extPageLabel} → PrismSide 详情中开启「允许访问文件 URL」后再试`,
          };
        }
        if (/cannot access|permission|host|must request|not allowed/i.test(rawErr)) {
          return {
            ok: false,
            url,
            error: `浏览器未授予 PrismSide 访问此页面的脚本权限（${url}）。请打开 ${extPageLabel} → PrismSide 详情，将「网站访问权限」设为「在所有网站上」并刷新页面。(${rawErr})`,
          };
        }
        return {
          ok: false,
          url,
          error: `无法向当前页面 (${url}) 注入操控脚本：${rawErr}`,
        };
      }
    }
  })();

  inflightContentInject.set(tabId, task);
  try {
    return await task;
  } finally {
    inflightContentInject.delete(tabId);
  }
}

async function ensureContentScript(tabId: number): Promise<boolean> {
  const res = await ensureContentScriptWithReason(tabId);
  return res.ok;
}

/**
 * Direct all-frames DOM scanner via chrome.scripting.executeScript({ allFrames: true }).
 * Works across cross-origin course/LMS iframes AND serves as a direct fallback if content.js messaging fails.
 */
async function scanFramesDirectly(
  tabId: number,
  onlySubframes: boolean,
  startId: number,
  maxPerFrame = 45,
): Promise<{
  elements: DomElementInfo[];
  textChunks: string[];
  links: Array<{ text: string; href: string; isFile: boolean }>;
  title?: string;
  url?: string;
}> {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    args: [onlySubframes, startId, maxPerFrame],
    func: (skipTop: boolean, idOffset: number, limit: number) => {
      if (skipTop && window === window.top) return null;
      const FILE_HINT = /\.(pdf|pptx?|docx?|xlsx?|xls|zip|rar|7z|tar|gz|csv|txt|mp4|mp3|epub|md)(?:$|\?|#)|\/mod\/(?:fs)?resource\/view\.php|\/filesystem\/+upload\/|pluginfile\.php|download|attachment|file|blob|export/i;
      const extractJsUrls = (raw: string): string[] => {
        if (!raw) return [];
        const cleaned = raw.replace(/\\\//g, '/');
        const found: string[] = [];
        const qRe = /['"]((?:https?:\/\/|\/)[^'"\s<>]+)['"]/gi;
        let m: RegExpExecArray | null;
        while ((m = qRe.exec(cleaned))) {
          try {
            const abs = new URL(m[1], window.location.href).toString();
            if (/^https?:\/\//i.test(abs)) found.push(abs);
          } catch {}
        }
        return found;
      };
      const selector = [
        'a[href]',
        'a[download]',
        'button',
        '[onclick]',
        '[title*="下载"]',
        '[title*="Download" i]',
        '[aria-label*="下载"]',
        '[role="button"]',
        '[role="link"]',
        'input:not([type="hidden"])',
        'select',
      ].join(',');

      const els: Array<{
        localId: number;
        tag: string;
        role?: string;
        text: string;
        ariaLabel?: string;
        href?: string;
        type?: string;
      }> = [];
      const links: Array<{ text: string; href: string; isFile: boolean }> = [];
      const seenHref = new Set<string>();
      let localIdx = 0;
      // Assign a collision-free per-iframe base offset so multiple subframes never share element IDs
      let frameBase = idOffset;
      if (window !== window.top) {
        let h = 0;
        const seed = `${window.location.href}|${document.title}`;
        for (let i = 0; i < seed.length; i++) {
          h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
        }
        frameBase = idOffset + ((Math.abs(h) % 79) + 1) * 1000;
      }

      for (const rawEl of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
        if (rawEl.closest('#prismside-shadow-host')) continue;
        const style = window.getComputedStyle(rawEl);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          continue;
        }
        const rect = rawEl.getBoundingClientRect();
        if (rect.width < 3 || rect.height < 3) continue;

        const tag = rawEl.tagName.toLowerCase();
        const text = (rawEl.innerText || rawEl.textContent || '').replace(/\s+/g, ' ').trim();
        const ariaLabel = rawEl.getAttribute('aria-label') || rawEl.getAttribute('title') || undefined;
        const rawHrefAttr = rawEl.getAttribute('href') || '';
        const onclickAttr = rawEl.getAttribute('onclick') || '';

        let href: string | undefined;
        let forcedFile = rawEl.hasAttribute('download');
        if (tag === 'a') {
          if (/^\s*javascript:/i.test(rawHrefAttr)) {
            const extracted = extractJsUrls(rawHrefAttr);
            if (extracted[0]) {
              href = extracted[0];
              forcedFile = true;
            }
          } else {
            href = (rawEl as HTMLAnchorElement).href || undefined;
          }
        }
        if (!href && onclickAttr) {
          const extracted = extractJsUrls(onclickAttr);
          if (extracted[0]) {
            href = extracted[0];
            forcedFile = true;
          }
        }

        if (href && /^https?:\/\//i.test(href) && !seenHref.has(href)) {
          seenHref.add(href);
          const label = (text || ariaLabel || href).slice(0, 110);
          links.push({
            text: label,
            href,
            isFile: Boolean(forcedFile || FILE_HINT.test(href) || /下载|附件|课件|讲义|教材|章节|pdf|ppt|doc/i.test(label)),
          });
        }

        if (els.length < limit && (text || ariaLabel || href || tag === 'input' || tag === 'select')) {
          localIdx += 1;
          const assignedId = frameBase + localIdx;
          rawEl.setAttribute('data-prismside-frame-el', String(assignedId));
          els.push({
            localId: assignedId,
            tag,
            role: rawEl.getAttribute('role') || undefined,
            text: text.slice(0, 80),
            ariaLabel: ariaLabel?.slice(0, 60),
            href: href?.slice(0, 500),
            type: rawEl.getAttribute('type') || undefined,
          });
        }
      }

      // Also scan inline scripts/HTML for Moodle downloadFile('...') or OnlyOffice direct PDF URLs
      try {
        const htmlSrc = document.documentElement?.innerHTML || '';
        const fnRe = /downloadFile\s*\(\s*['"]([^'"]+)['"]/gi;
        let fm: RegExpExecArray | null;
        while ((fm = fnRe.exec(htmlSrc))) {
          try {
            const abs = new URL(fm[1].replace(/\\\//g, '/'), window.location.href).toString();
            if (/^https?:\/\//i.test(abs) && !seenHref.has(abs)) {
              seenHref.add(abs);
              links.push({ text: '页面内直链文件（downloadFile）', href: abs, isFile: true });
            }
          } catch {}
        }
      } catch {}

      const bodyText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1400);
      return {
        url: window.location.href,
        title: document.title,
        bodyText,
        els,
        links,
      };
    },
  });

  const mergedElements: DomElementInfo[] = [];
  const textChunks: string[] = [];
  const allLinks: Array<{ text: string; href: string; isFile: boolean }> = [];
  const seenLink = new Set<string>();
  let runningId = startId;
  let topTitle: string | undefined;
  let topUrl: string | undefined;

  for (const r of results) {
    const data = r.result;
    if (!data) continue;
    if (r.frameId === 0) {
      topTitle = data.title;
      topUrl = data.url;
    }
    if (data.bodyText && data.bodyText.length > 20) {
      textChunks.push(data.bodyText);
    }
    for (const l of data.links) {
      if (!seenLink.has(l.href)) {
        seenLink.add(l.href);
        allLinks.push(l);
      }
    }
    for (const el of data.els) {
      if (mergedElements.length >= 90) break;
      runningId = Math.max(runningId, el.localId);
      mergedElements.push({
        id: el.localId,
        frameId: r.frameId,
        tag: el.tag,
        role: el.role,
        text: el.text,
        ariaLabel: el.ariaLabel,
        href: el.href,
        type: el.type,
      });
    }
  }

  // Sort downloadable file links to the front
  allLinks.sort((a, b) => Number(b.isFile) - Number(a.isFile));
  return { elements: mergedElements, textChunks, links: allLinks, title: topTitle, url: topUrl };
}

async function getRichTabSnapshot(
  tabId: number,
  maxElements = 90,
): Promise<{ ok: boolean; snapshot?: PageSnapshot; error?: string }> {
  const ready = await ensureContentScriptWithReason(tabId);
  if (ready.ok) {
    try {
      const resp = await chrome.tabs.sendMessage(tabId, {
        type: 'GET_DOM_SNAPSHOT',
        maxElements,
      });
      if (resp?.ok && resp.data) {
        const snap: PageSnapshot = { ...resp.data, tabId };
        // Enrich with cross-origin sub-frame controls (e.g. LMS course file iframes)
        try {
          const sub = await scanFramesDirectly(tabId, true, snap.elements.length + 100, 35);
          if (sub.elements.length > 0) {
            snap.elements = [...snap.elements, ...sub.elements].slice(0, 120);
          }
          if (sub.textChunks.length > 0 && snap.textExcerpt.length < 2200) {
            snap.textExcerpt = [snap.textExcerpt, ...sub.textChunks].filter(Boolean).join('\n\n').slice(0, 3400);
          }
        } catch {
          // ignore sub-frame scan failure
        }
        return { ok: true, snapshot: snap };
      }
    } catch {
      // Fall through to direct scripting fallback
    }
  }

  // Direct chrome.scripting fallback across all frames (works even if content.js messaging failed)
  try {
    const tab = await chrome.tabs.get(tabId);
    if (isInjectableUrl(tab.url)) {
      const direct = await scanFramesDirectly(tabId, false, 1, 60);
      const snap: PageSnapshot = {
        tabId,
        url: direct.url || tab.url || '',
        title: direct.title || tab.title || '',
        scrollY: 0,
        scrollHeight: 1200,
        viewportHeight: 800,
        textExcerpt: direct.textChunks.join('\n\n').slice(0, 3400),
        elements: direct.elements,
      };
      return { ok: true, snapshot: snap };
    }
  } catch {
    // Fall through to detailed error
  }

  return {
    ok: false,
    error: ready.error || `标签页 [tabId=${tabId}] 无法获取页面快照`,
  };
}

async function getTabContext(tabId: number, maxChars = 18000): Promise<PageContext | null> {
  const tab = await chrome.tabs.get(tabId);
  if (!isInjectableUrl(tab.url)) {
    return {
      tabId: tab.id,
      url: tab.url || '',
      title: tab.title || '浏览器内置页面',
      favicon: tab.favIconUrl,
      text: '',
      headings: [],
      extractedAt: Date.now(),
      charCount: 0,
    };
  }

  let baseCtx: PageContext | null = null;
  try {
    const resp = await chrome.tabs.sendMessage(tabId, {
      type: 'EXTRACT_PAGE_CONTENT',
      maxChars,
    });
    if (resp?.ok && resp.data) {
      baseCtx = { ...resp.data, tabId: tab.id, favicon: resp.data.favicon || tab.favIconUrl };
    }
  } catch {
    const injected = await ensureContentScript(tabId);
    if (injected) {
      try {
        const resp = await chrome.tabs.sendMessage(tabId, {
          type: 'EXTRACT_PAGE_CONTENT',
          maxChars,
        });
        if (resp?.ok && resp.data) {
          baseCtx = { ...resp.data, tabId: tab.id, favicon: resp.data.favicon || tab.favIconUrl };
        }
      } catch {
        // fallback below
      }
    }
  }

  if (!baseCtx && /^https?:\/\//i.test(tab.url || '')) {
    const htmlFallback = await fetchAuthenticatedHtmlFallback(tab.url || '');
    if (htmlFallback && (htmlFallback.text || htmlFallback.links.length > 0)) {
      const fileLines = htmlFallback.links
        .filter((l) => l.isFile)
        .slice(0, 30)
        .map((l, idx) => `${idx + 1}. [${l.text}](${l.href})`);
      const combinedText = [
        htmlFallback.text.slice(0, Math.max(2000, maxChars - 3000)),
        fileLines.length > 0 ? `\n\n【页面可下载/资源链接】\n${fileLines.join('\n')}` : '',
      ]
        .filter(Boolean)
        .join('')
        .slice(0, maxChars);
      baseCtx = {
        tabId: tab.id,
        url: tab.url || '',
        title: htmlFallback.title || tab.title || '未命名页面',
        favicon: tab.favIconUrl,
        text: combinedText,
        headings: [],
        extractedAt: Date.now(),
        charCount: combinedText.length,
      };
    }
  }

  const finalCtx: PageContext = baseCtx || {
    tabId: tab.id,
    url: tab.url || '',
    title: tab.title || '未命名页面',
    favicon: tab.favIconUrl,
    text: '',
    headings: [],
    extractedAt: Date.now(),
    charCount: 0,
  };

  // Enrich with YouTube / Bilibili / HTML5 video subtitles when on a video page
  if (tab.url) {
    const video = await extractVideoMetaForTab(tabId, tab.url, Math.min(maxChars, 16000));
    if (video) {
      finalCtx.video = video;
      if (video.transcript) {
        finalCtx.charCount = Math.max(finalCtx.charCount, video.transcript.length);
      }
    }
  }

  return finalCtx;
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const normalFocused = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
    windowType: 'normal',
  });
  if (normalFocused[0]) return normalFocused[0];

  const anyNormal = await chrome.tabs.query({ active: true, windowType: 'normal' });
  if (anyNormal[0]) return anyNormal[0];

  const [fallback] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return fallback;
}

function decodeHtmlTitleEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function resolveDownloadableUrl(
  url: string,
): Promise<{ ok: boolean; downloadUrl?: string; wrapperTitle?: string; note?: string; error?: string }> {
  // If URL already points directly to a known file extension or explicit forcedownload, download directly
  if (isLikelyDirectFileUrl(url) || /forcedownload=1/i.test(url)) {
    return { ok: true, downloadUrl: url };
  }
  // Peek LMS/Moodle resource wrapper pages (e.g. /mod/resource/view.php, /mod/fsresource/view.php) with logged-in cookies
  try {
    const resp = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow',
    });
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      return { ok: false, error: `HTTP ${resp.status} 无法访问资源页` };
    }
    const finalUrl = resp.url || url;
    if (/\/login\/index\.php|\/cas\/login|\/sso\/login/i.test(finalUrl) && !/login/i.test(url)) {
      await resp.body?.cancel().catch(() => {});
      return { ok: false, error: '页面跳转到登录页，请确认当前网站已保持登录态' };
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const cd = (resp.headers.get('content-disposition') || '').toLowerCase();

    if (
      cd.includes('attachment') ||
      (ct && !ct.includes('text/html') && !ct.includes('application/xhtml'))
    ) {
      await resp.body?.cancel().catch(() => {});
      return { ok: true, downloadUrl: finalUrl };
    }

    if (ct.includes('text/html') || ct.includes('application/xhtml')) {
      const html = (await resp.text()).slice(0, 200000);
      const rawTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
      const titleMatch = rawTitle ? decodeHtmlTitleEntities(rawTitle) : undefined;
      const embedded = extractDirectFileUrlFromWrapperHtml(html, finalUrl);
      if (embedded) {
        return { ok: true, downloadUrl: embedded, wrapperTitle: titleMatch, note: '已自动解析资源页直链' };
      }
      return {
        ok: false,
        wrapperTitle: titleMatch,
        error: '该资源页未解析到可下载文件直链（可能需先登录或属于纯文本页面）',
      };
    }

    // Empty Content-Type: peek first chunk safely to distinguish HTML wrapper vs binary file
    if (!ct && resp.body) {
      const reader = resp.body.getReader();
      try {
        const { value } = await reader.read();
        const headText = value ? new TextDecoder('utf-8', { fatal: false }).decode(value.slice(0, 1024)) : '';
        if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(headText)) {
          await reader.cancel().catch(() => {});
          return { ok: false, error: '目标返回了 HTML 网页而非可直接下载的文件' };
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      return { ok: true, downloadUrl: finalUrl };
    }

    await resp.body?.cancel().catch(() => {});
    return { ok: true, downloadUrl: finalUrl };
  } catch (err) {
    return {
      ok: false,
      error: `解析资源页网络失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function fetchAuthenticatedHtmlFallback(url: string): Promise<{
  title: string;
  text: string;
  links: Array<{ text: string; href: string; isFile: boolean }>;
} | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const resp = await fetch(url, { credentials: 'include', redirect: 'follow' });
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('application/xhtml')) {
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    const html = await resp.text();
    const extracted = extractTextFromRawHtml(html, 10000);
    const links = extractLinksFromRawHtml(html, resp.url || url, 60);
    return { title: extracted.title, text: extracted.text, links };
  } catch {
    return null;
  }
}

async function inspectTabPermissionState(explicitTabId?: number): Promise<TabPermissionState> {
  const tab =
    typeof explicitTabId === 'number'
      ? await chrome.tabs.get(explicitTabId).catch(() => undefined)
      : await getActiveTab();
  const url = tab?.url || '';
  if (!url || !isInjectableUrl(url)) {
    return {
      tabId: tab?.id,
      url,
      hasHostPermission: false,
      hasAllSitesPermission: false,
      restricted: true,
      reason: '浏览器系统内置页面',
    };
  }

  let origin = '';
  try {
    const parsedOrigin = new URL(url).origin;
    // `new URL('file:///...').origin` returns the literal string "null" — normalize to empty string!
    origin = parsedOrigin && parsedOrigin !== 'null' ? parsedOrigin : '';
  } catch {
    // ignore
  }

  let hasAllSitesPermission = false;
  let hasHostPermission = false;
  try {
    hasAllSitesPermission =
      (await chrome.permissions.contains({ origins: ['<all_urls>'] })) ||
      (await chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] }));
  } catch {
    hasAllSitesPermission = false;
  }

  // Always check `file://` scheme toggle BEFORE `hasAllSitesPermission` (Edge requires explicit file-URL toggle)
  if (/^file:\/\//i.test(url)) {
    try {
      hasHostPermission = await chrome.extension.isAllowedFileSchemeAccess();
    } catch {
      hasHostPermission = false;
    }
    const extPageLabel = /Edg\//i.test(navigator.userAgent || '')
      ? 'edge://extensions'
      : 'chrome://extensions';
    return {
      tabId: tab?.id,
      url,
      origin: '',
      hasHostPermission,
      hasAllSitesPermission,
      restricted: false,
      reason: hasHostPermission
        ? undefined
        : `请在 ${extPageLabel} → PrismSide 详情中开启「允许访问文件 URL」以读取本地文件`,
    };
  }

  if (hasAllSitesPermission) {
    hasHostPermission = true;
  } else if (origin && /^https?:\/\//i.test(origin)) {
    try {
      hasHostPermission = await chrome.permissions.contains({ origins: [`${origin}/*`] });
    } catch {
      hasHostPermission = false;
    }
  }

  // Final ground-truth check on active HTTP(S) page without issuing passive credentialed network GETs
  if (hasHostPermission && typeof tab?.id === 'number' && !tab.discarded) {
    const probe = await ensureContentScriptWithReason(tab.id);
    if (!probe.ok) {
      return {
        tabId: tab.id,
        url,
        origin,
        hasHostPermission: false,
        hasAllSitesPermission,
        restricted: false,
        reason: probe.error,
      };
    }
  }

  return {
    tabId: tab?.id,
    url,
    origin,
    hasHostPermission,
    hasAllSitesPermission,
    restricted: false,
    reason: hasHostPermission
      ? undefined
      : `浏览器尚未授予访问 ${origin || url} 的站点权限`,
  };
}

async function reinjectOpenHttpTabs(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (
        typeof tab.id === 'number' &&
        !tab.discarded &&
        tab.status === 'complete' &&
        /^https?:\/\//i.test(tab.url || '')
      ) {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
          .catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function listAllTabs(allWindows = true): Promise<TabBrief[]> {
  const tabs = await chrome.tabs.query(allWindows ? {} : { currentWindow: true });
  return tabs
    .filter((t) => typeof t.id === 'number')
    .map((t) => ({
      id: t.id!,
      title: t.title || t.url || '未命名标签页',
      url: t.url || '',
      favIconUrl: t.favIconUrl,
      active: Boolean(t.active),
      pinned: Boolean(t.pinned),
      windowId: t.windowId,
    }));
}

let menuRebuildQueue: Promise<void> = Promise.resolve();

function createContextMenuSafe(props: chrome.contextMenus.CreateProperties): void {
  try {
    chrome.contextMenus.create(props, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // ignore
  }
}

async function rebuildContextMenus(): Promise<void> {
  const run = async () => {
    try {
      await new Promise<void>((resolve) => {
        chrome.contextMenus.removeAll(() => {
          void chrome.runtime.lastError;
          resolve();
        });
      });
      const skills = await loadSkills();

      createContextMenuSafe({
        id: MENU_ROOT_ID,
        title: 'PrismSide AI 助手',
        contexts: ['page', 'selection'],
      });

      const menuSkills = skills.filter((s) => s.showInContextMenu);
      for (const skill of menuSkills) {
        const needsSelection = skill.prompt.includes('{{selection}}');
        createContextMenuSafe({
          id: `${MENU_SKILL_PREFIX}${skill.id}`,
          parentId: MENU_ROOT_ID,
          title: skill.name,
          contexts: needsSelection ? ['selection'] : ['page', 'selection'],
        });
      }

      createContextMenuSafe({
        id: 'prismside_sep',
        parentId: MENU_ROOT_ID,
        type: 'separator',
        contexts: ['page', 'selection'],
      });

      createContextMenuSafe({
        id: MENU_OPEN_ID,
        parentId: MENU_ROOT_ID,
        title: '打开 PrismSide 侧边栏',
        contexts: ['page', 'selection'],
      });
    } catch {
      // Ignore transient menu errors
    }
  };

  menuRebuildQueue = menuRebuildQueue.then(run, run);
  await menuRebuildQueue;
}

async function dispatchToSidePanel(
  payloadInput: Omit<PendingActionPayload, 'id' | 'createdAt'>,
  windowId?: number,
  alreadyOpened = false,
): Promise<{ opened: boolean }> {
  let opened = alreadyOpened;
  // Trigger sidePanel.open BEFORE any await so user-gesture context is never lost in MV3!
  let openPromise: Promise<void> | null = null;
  if (!alreadyOpened && typeof windowId === 'number') {
    openPromise = chrome.sidePanel
      .open({ windowId })
      .then(() => {
        opened = true;
      })
      .catch(() => {
        // Side panel may already be open or invoked from a non-gesture IPC
      });
  }

  const payload: PendingActionPayload = {
    ...payloadInput,
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
  };

  await setPendingAction(payload);
  if (openPromise) await openPromise;

  try {
    await chrome.runtime.sendMessage({
      type: 'SIDEPANEL_ACTION_PUSH',
      payload,
    });
    // Side panel is already live and received push directly — clear storage copy so large screenshots aren't lingered
    await clearPendingAction().catch(() => {});
    opened = true;
  } catch {
    // Side panel will consume pending action from storage on mount
  }
  return { opened };
}

async function broadcastToAllTabs(message: RuntimeMessage): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (typeof tab.id === 'number' && !tab.discarded && isInjectableUrl(tab.url)) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function runMultiTabAgentAction(
  action: AgentAction,
  defaultTabId?: number,
): Promise<{
  ok: boolean;
  result: string;
  focusedTabId?: number;
  snapshot?: PageSnapshot;
  screenshotDataUrl?: string;
}> {
  const targetTabId = action.tabId ?? defaultTabId ?? (await getActiveTab())?.id;

  if (action.type === 'list_tabs') {
    const tabs = await listAllTabs(true);
    const lines = tabs.map(
      (t) => `[tabId=${t.id}]${t.active ? ' (当前活动)' : ''} ${t.title} — ${t.url}`,
    );
    return {
      ok: true,
      result: `浏览器中共打开 ${tabs.length} 个标签页：\n${lines.join('\n')}`,
      focusedTabId: targetTabId,
    };
  }

  if (action.type === 'wait') {
    const ms = Math.min(5000, Math.max(200, action.ms ?? 800));
    await new Promise((r) => setTimeout(r, ms));
    return { ok: true, result: `已等待 ${ms}ms`, focusedTabId: targetTabId };
  }

  if (action.type === 'open_tab') {
    const url = (action.url || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, result: '出于安全限制，仅允许打开 http/https 链接。' };
    }
    const created = await chrome.tabs.create({ url, active: action.active !== false });
    if (typeof created.id === 'number') {
      await waitForTabComplete(created.id, 4500);
      return {
        ok: true,
        result: `已在新标签页 [tabId=${created.id}] 打开 ${url}`,
        focusedTabId: created.id,
      };
    }
    return { ok: true, result: `已打开 ${url}` };
  }

  if (action.type === 'switch_tab') {
    if (typeof targetTabId !== 'number') return { ok: false, result: '缺少目标 tabId' };
    const tab = await chrome.tabs.update(targetTabId, { active: true });
    if (tab?.windowId) {
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    }
    return {
      ok: true,
      result: `已切换到标签页 [tabId=${targetTabId}]：${tab?.title || tab?.url || ''}`,
      focusedTabId: targetTabId,
    };
  }

  if (action.type === 'close_tab') {
    if (typeof targetTabId !== 'number') return { ok: false, result: '缺少目标 tabId' };
    await chrome.tabs.remove(targetTabId);
    const nextActive = await getActiveTab();
    return {
      ok: true,
      result: `已关闭标签页 [tabId=${targetTabId}]`,
      focusedTabId: nextActive?.id,
    };
  }

  if (action.type === 'read_tab') {
    if (typeof targetTabId !== 'number') return { ok: false, result: '缺少目标 tabId' };
    const ctx = await getTabContext(targetTabId, 12000);
    if (ctx && ctx.text) {
      return {
        ok: true,
        focusedTabId: targetTabId,
        result: [
          `标签页 [tabId=${targetTabId}]：${ctx.title} (${ctx.url})`,
          ctx.headings.length > 0 ? `主要标题：${ctx.headings.slice(0, 10).join(' / ')}` : '',
          `正文节选：\n${ctx.text.slice(0, 5000)}`,
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }
    // Cookie-authenticated HTML fallback when DOM injection is unavailable
    const tabUrl = ctx?.url || (await chrome.tabs.get(targetTabId).catch(() => undefined))?.url || '';
    const htmlFallback = await fetchAuthenticatedHtmlFallback(tabUrl);
    if (htmlFallback && (htmlFallback.text || htmlFallback.links.length > 0)) {
      const topFiles = htmlFallback.links
        .filter((l) => l.isFile)
        .slice(0, 20)
        .map((l, i) => `${i + 1}. [${l.text}](${l.href})`);
      return {
        ok: true,
        focusedTabId: targetTabId,
        result: [
          `标签页 [tabId=${targetTabId}]（已通过登录态直读 HTML）：${htmlFallback.title || ctx?.title || tabUrl}`,
          htmlFallback.text ? `正文节选：\n${htmlFallback.text.slice(0, 3600)}` : '',
          topFiles.length > 0 ? `\n检测到的可下载/资源链接：\n${topFiles.join('\n')}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }
    const extPageLabel = /Edg\//i.test(navigator.userAgent || '')
      ? 'edge://extensions'
      : 'chrome://extensions';
    return {
      ok: false,
      focusedTabId: targetTabId,
      result: `无法读取标签页 [tabId=${targetTabId}] (${tabUrl || '未知地址'}) 的内容；若浏览器限制了站点权限，请点击侧栏底部的「去开启」或在 ${extPageLabel} 中将 PrismSide 网站访问权限设为「在所有网站上」。`,
    };
  }

  if (action.type === 'screenshot_tab') {
    let captureWindowId: number | undefined;
    let captureUrl = '';
    if (typeof targetTabId === 'number') {
      const tab = await chrome.tabs.get(targetTabId);
      captureWindowId = tab.windowId;
      captureUrl = tab.url || '';
      if (!tab.active) {
        await chrome.tabs.update(targetTabId, { active: true });
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    try {
      const dataUrl =
        typeof captureWindowId === 'number'
          ? await chrome.tabs.captureVisibleTab(captureWindowId, { format: 'png' })
          : await chrome.tabs.captureVisibleTab({ format: 'png' });
      return {
        ok: true,
        result: '已成功截取目标标签页画面，可用于视觉模型分析。',
        focusedTabId: targetTabId,
        screenshotDataUrl: dataUrl,
      };
    } catch (err) {
      return {
        ok: false,
        result: `截屏失败（目标：${captureUrl || '当前页'}）：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  if (typeof targetTabId !== 'number') {
    return { ok: false, result: '未找到可操作的目标标签页' };
  }

  if (action.type === 'download_file') {
    const rawItems: Array<{ url: string; filename?: string }> =
      Array.isArray(action.items) && action.items.length > 0
        ? action.items
            .filter((it) => Boolean(it?.url?.trim()))
            .map((it) => ({ url: it.url.trim(), filename: it.filename?.trim() }))
        : [
            ...(Array.isArray(action.urls) ? action.urls : []),
            ...(action.url ? [action.url] : []),
          ]
            .map((u) => u.trim())
            .filter(Boolean)
            .map((u, _, arr) => ({
              url: u,
              filename: arr.length === 1 ? action.filename?.trim() : undefined,
            }));

    if (rawItems.length === 0) {
      return { ok: false, result: '缺少要下载的文件链接 url / urls / items' };
    }

    let baseUrl = '';
    if (typeof targetTabId === 'number') {
      try {
        baseUrl = (await chrome.tabs.get(targetTabId)).url || '';
      } catch {
        // ignore
      }
    }

    const started: string[] = [];
    const failed: string[] = [];
    for (const rawItem of rawItems.slice(0, 25)) {
      let resolvedUrl = rawItem.url;
      try {
        resolvedUrl = baseUrl ? new URL(rawItem.url, baseUrl).toString() : new URL(rawItem.url).toString();
      } catch {
        failed.push(`${rawItem.url}（无效链接）`);
        continue;
      }
      if (!/^https?:\/\//i.test(resolvedUrl)) {
        failed.push(`${resolvedUrl}（仅支持 http/https 下载）`);
        continue;
      }
      try {
        const resolved = await resolveDownloadableUrl(resolvedUrl);
        if (!resolved.ok || !resolved.downloadUrl) {
          failed.push(`${resolvedUrl}（${resolved.error || '解析直链失败'}）`);
          continue;
        }
        const downloadOpts: chrome.downloads.DownloadOptions = {
          url: resolved.downloadUrl,
          conflictAction: 'uniquify',
        };
        if (rawItem.filename) {
          downloadOpts.filename = sanitizeDownloadFilename(rawItem.filename, 'download.pdf');
        }
        const dlId = await chrome.downloads.download(downloadOpts);
        started.push(`#${dlId} ${resolved.downloadUrl}${resolved.note ? `（${resolved.note}）` : ''}`);
      } catch (err) {
        failed.push(`${resolvedUrl}（${err instanceof Error ? err.message : String(err)}）`);
      }
    }

    if (started.length === 0) {
      return {
        ok: false,
        result: `调用浏览器下载失败：${failed.join('；')}`,
        focusedTabId: targetTabId,
      };
    }
    return {
      ok: true,
      focusedTabId: targetTabId,
      result: [
        `已成功触发浏览器下载 ${started.length} 个文件：`,
        ...started.map((s) => `- ${s}`),
        ...(failed.length > 0 ? [`未成功的链接：${failed.join('；')}`] : []),
      ].join('\n'),
    };
  }

  if (action.type === 'inspect_page') {
    const snapRes = await getRichTabSnapshot(targetTabId, 90);
    if (snapRes.ok && snapRes.snapshot) {
      return {
        ok: true,
        result: `已获取标签页 [tabId=${targetTabId}] 快照（${snapRes.snapshot.elements.length} 个交互控件）`,
        focusedTabId: targetTabId,
        snapshot: snapRes.snapshot,
      };
    }
    // Authenticated HTML fallback (works on SSR portals like Moodle even when DOM injection is restricted)
    const tabUrl = (await chrome.tabs.get(targetTabId).catch(() => undefined))?.url || '';
    const htmlFallback = await fetchAuthenticatedHtmlFallback(tabUrl);
    if (htmlFallback && htmlFallback.links.length > 0) {
      const formatted = htmlFallback.links
        .slice(0, 50)
        .map((l, i) => `${i + 1}. ${l.isFile ? '[可下载文件] ' : ''}[${l.text}](${l.href})`)
        .join('\n');
      return {
        ok: true,
        focusedTabId: targetTabId,
        result: `DOM 注入受限，但已通过登录态直读 HTML 获取 ${htmlFallback.links.length} 条页面链接（可直接调用 download_file 批量下载）：\n${formatted}`,
      };
    }
    return { ok: false, result: snapRes.error || 'DOM 快照获取失败' };
  }

  if (action.type === 'extract_links') {
    try {
      const scan = await scanFramesDirectly(targetTabId, false, 1000, 20);
      if (scan.links.length > 0) {
        const formatted = scan.links
          .slice(0, 60)
          .map((l, i) => `${i + 1}. ${l.isFile ? '[可下载文件] ' : ''}[${l.text}](${l.href})`)
          .join('\n');
        return {
          ok: true,
          focusedTabId: targetTabId,
          result: `已跨所有 Frame 提取 ${scan.links.length} 条链接（优先列出可下载文件）：\n${formatted}`,
        };
      }
    } catch {
      // Try authenticated HTML fallback before falling through to content.js
      const tabUrl = (await chrome.tabs.get(targetTabId).catch(() => undefined))?.url || '';
      const htmlFallback = await fetchAuthenticatedHtmlFallback(tabUrl);
      if (htmlFallback && htmlFallback.links.length > 0) {
        const formatted = htmlFallback.links
          .slice(0, 60)
          .map((l, i) => `${i + 1}. ${l.isFile ? '[可下载文件] ' : ''}[${l.text}](${l.href})`)
          .join('\n');
        return {
          ok: true,
          focusedTabId: targetTabId,
          result: `已通过登录态直读页面 HTML 提取 ${htmlFallback.links.length} 条链接（优先列出可下载文件）：\n${formatted}`,
        };
      }
    }
  }

  // Click element inside a specific subframe (or direct-scanned frame) when frameId is provided
  if (action.type === 'click' && typeof action.elementId === 'number' && typeof action.frameId === 'number' && action.frameId !== 0) {
    try {
      const clickRes = await chrome.scripting.executeScript({
        target: { tabId: targetTabId, frameIds: [action.frameId] },
        args: [action.elementId],
        func: (elId: number) => {
          const HIGH_RISK = /(确认支付|立即支付|立即付款|去付款|提交订单|确认转账|删除账号|注销账号|pay\s*now|place\s*order|confirm\s*payment|complete\s*purchase|delete\s*account)/i;
          const el = document.querySelector<HTMLElement>(`[data-prismside-frame-el="${elId}"]`);
          if (!el) return { ok: false, result: `子页面中未找到元素 [${elId}]，请先执行 inspect_page 刷新` };
          const label = [el.innerText, el.getAttribute('aria-label'), el.getAttribute('title'), el instanceof HTMLInputElement ? el.value : ''].filter(Boolean).join(' ');
          if (HIGH_RISK.test(label)) {
            return { ok: false, result: '安全护栏已拦截：检测到子页面中的支付/下单或账号注销高危按钮，请由用户本人亲自点击。' };
          }
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
          el.click();
          return {
            ok: true,
            result: `已在子框架中点击元素 [${elId}] (${(el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 40)})`,
          };
        },
      });
      const first = clickRes[0]?.result;
      if (first) {
        return { ok: Boolean(first.ok), result: first.result, focusedTabId: targetTabId };
      }
    } catch (err) {
      return {
        ok: false,
        result: `子框架点击失败：${err instanceof Error ? err.message : String(err)}`,
        focusedTabId: targetTabId,
      };
    }
  }

  // Navigate via chrome.tabs.update works reliably even on chrome:// pages!
  if (action.type === 'navigate') {
    const url = (action.url || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, result: '仅允许导航到 http/https 地址' };
    }
    await chrome.tabs.update(targetTabId, { url });
    await waitForTabComplete(targetTabId, 4500);
    return {
      ok: true,
      result: `已将标签页 [tabId=${targetTabId}] 导航至 ${url}`,
      focusedTabId: targetTabId,
    };
  }

  if (action.type === 'reload') {
    await chrome.tabs.reload(targetTabId);
    await waitForTabComplete(targetTabId, 4500);
    return { ok: true, result: `已刷新标签页 [tabId=${targetTabId}]`, focusedTabId: targetTabId };
  }

  if (action.type === 'go_back') {
    try {
      await chrome.tabs.goBack(targetTabId);
      await waitForTabComplete(targetTabId, 3000);
      return { ok: true, result: `标签页 [tabId=${targetTabId}] 已返回上一页`, focusedTabId: targetTabId };
    } catch {
      // Fallback to content script history.back
    }
  }

  // All remaining DOM interactions run in targetTabId's content script
  const ready = await ensureContentScriptWithReason(targetTabId);
  if (!ready.ok) {
    // Direct frame-0 click fallback if element was scanned directly
    if (action.type === 'click' && typeof action.elementId === 'number') {
      try {
        const directClick = await chrome.scripting.executeScript({
          target: { tabId: targetTabId, allFrames: true },
          args: [action.elementId],
          func: (elId: number) => {
            const HIGH_RISK = /(确认支付|立即支付|立即付款|去付款|提交订单|确认转账|删除账号|注销账号|pay\s*now|place\s*order|confirm\s*payment|complete\s*purchase|delete\s*account)/i;
            const el = document.querySelector<HTMLElement>(`[data-prismside-frame-el="${elId}"]`);
            if (!el) return null;
            const label = [el.innerText, el.getAttribute('aria-label'), el.getAttribute('title'), el instanceof HTMLInputElement ? el.value : ''].filter(Boolean).join(' ');
            if (HIGH_RISK.test(label)) {
              return { ok: false, result: '安全护栏已拦截：检测到支付/下单或账号注销高危按钮，请由用户本人亲自点击。' };
            }
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.focus();
            el.click();
            return {
              ok: true,
              result: `已点击元素 [${elId}] (${(el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 40)})`,
            };
          },
        });
        const hit = directClick.find((r) => r.result && typeof r.result === 'object')?.result as
          | { ok: boolean; result: string }
          | undefined;
        if (hit) {
          return { ok: hit.ok, result: hit.result, focusedTabId: targetTabId };
        }
      } catch {
        // Fall through to honest error
      }
    }
    return {
      ok: false,
      result: ready.error || `标签页 [tabId=${targetTabId}] 不支持 DOM 操作`,
    };
  }
  try {
    const resp = await chrome.tabs.sendMessage(targetTabId, {
      type: 'EXECUTE_DOM_ACTION',
      action,
    });
    if (resp?.ok && (action.type === 'click' || (action.type === 'type' && action.submit))) {
      await new Promise((r) => setTimeout(r, 320));
      await waitForTabComplete(targetTabId, 2500);
    }
    return {
      ok: Boolean(resp?.ok),
      result: resp?.result || resp?.error || '操作完成',
      focusedTabId: targetTabId,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Standard <a> navigation or form submit closes the old content-script channel immediately on success
    if (
      (action.type === 'click' || (action.type === 'type' && action.submit)) &&
      /message channel closed|receiving end does not exist/i.test(msg)
    ) {
      await waitForTabComplete(targetTabId, 4000);
      return {
        ok: true,
        result: `已执行 ${action.type} 并触发页面跳转加载完成`,
        focusedTabId: targetTabId,
      };
    }
    return {
      ok: false,
      result: msg,
      focusedTabId: targetTabId,
    };
  }
}

const runningTaskIds = new Set<string>();

async function resetStaleRunningTasks(): Promise<void> {
  const tasks = await loadScheduledTasks();
  let changed = false;
  for (const t of tasks) {
    if (t.lastStatus === 'running') {
      t.lastStatus = 'error';
      t.lastError = '上次运行因浏览器关闭或重载而中断';
      changed = true;
    }
  }
  if (changed) {
    await saveScheduledTasks(tasks);
  }
}

async function syncAllTaskAlarms(explicitTasks?: ScheduledTask[]): Promise<void> {
  if (!chrome.alarms) return;
  const tasks = explicitTasks ?? (await loadScheduledTasks());
  const existing = await chrome.alarms.getAll();
  const existingMap = new Map(existing.map((a) => [a.name, a]));
  const validAlarmNames = new Set<string>();
  const now = Date.now();
  let mutated = false;

  for (const task of tasks) {
    const alarmName = getAlarmNameForTask(task.id);
    if (!task.enabled) {
      await chrome.alarms.clear(alarmName);
      if (task.nextRunAt) {
        task.nextRunAt = undefined;
        mutated = true;
      }
      continue;
    }
    validAlarmNames.add(alarmName);
    const prevAlarm = existingMap.get(alarmName);
    if (task.scheduleType === 'interval') {
      const periodInMinutes = Math.max(1, Math.round(task.intervalMinutes || 60));
      // Preserve existing future alarm when period is unchanged so shorter tasks never starve longer interval tasks!
      if (
        prevAlarm &&
        prevAlarm.scheduledTime > now + 1000 &&
        prevAlarm.periodInMinutes === periodInMinutes
      ) {
        if (task.nextRunAt !== prevAlarm.scheduledTime) {
          task.nextRunAt = prevAlarm.scheduledTime;
          mutated = true;
        }
        continue;
      }
      const nextAt = computeNextRunAt(task, now);
      if (nextAt) {
        task.nextRunAt = nextAt;
        mutated = true;
        chrome.alarms.create(alarmName, { when: nextAt, periodInMinutes });
      }
    } else {
      const nextAt = computeNextRunAt(task, now);
      if (nextAt) {
        task.nextRunAt = nextAt;
        mutated = true;
        chrome.alarms.create(alarmName, { when: nextAt });
      }
    }
  }

  for (const al of existing) {
    if (al.name.startsWith(ALARM_PREFIX) && !validAlarmNames.has(al.name)) {
      await chrome.alarms.clear(al.name);
    }
  }

  if (mutated) {
    await saveScheduledTasks(tasks);
  }
}

async function fetchUrlContentForSchedule(
  url: string,
  mode: ScheduledTask['mode'],
): Promise<{ title: string; url: string; text: string }> {
  const cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error(`不支持非 http/https 链接：${cleanUrl}`);
  }

  if (mode === 'open_tab_summary') {
    const created = await chrome.tabs.create({ url: cleanUrl, active: false });
    const tabId = created.id;
    if (typeof tabId !== 'number') {
      throw new Error('无法创建后台临时标签页');
    }
    try {
      await waitForTabComplete(tabId, 8000);
      await new Promise((r) => setTimeout(r, 900));
      const ctx = await getTabContext(tabId, 14000);
      const body = ctx?.video?.transcript || ctx?.text || '';
      return {
        title: ctx?.title || cleanUrl,
        url: cleanUrl,
        text: body.slice(0, 12000),
      };
    } finally {
      await chrome.tabs.remove(tabId).catch(() => {});
    }
  }

  // Silent background HTTP fetch (bounded timeout & text/html guard so Service Worker never hangs)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20_000);
  try {
    const resp = await fetch(cleanUrl, { credentials: 'omit', signal: controller.signal });
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      throw new Error(`HTTP ${resp.status} 无法抓取 ${cleanUrl}`);
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const contentLen = Number(resp.headers.get('content-length') || '0');
    if (ct && !/(text\/|html|xml|json|rss|atom|xhtml)/i.test(ct)) {
      await resp.body?.cancel().catch(() => {});
      throw new Error(`目标链接不是网页/文本内容（${ct.split(';')[0]}），无法用于定时抓取`);
    }
    if (Number.isFinite(contentLen) && contentLen > 4 * 1024 * 1024) {
      await resp.body?.cancel().catch(() => {});
      throw new Error('目标网页体积超过 4MB 上限，已跳过抓取');
    }
    const rawHtml = (await resp.text()).slice(0, 400_000);
    const extracted = extractTextFromRawHtml(rawHtml, 12000);
    return {
      title: extracted.title || cleanUrl,
      url: cleanUrl,
      text: extracted.text,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function executeScheduledTask(taskId: string): Promise<{
  ok: boolean;
  conversationId?: string;
  summary?: string;
  error?: string;
}> {
  if (runningTaskIds.has(taskId)) {
    return { ok: false, error: '该定时任务已在执行中' };
  }
  runningTaskIds.add(taskId);
  try {
  const tasks = await loadScheduledTasks();
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return { ok: false, error: '未找到该定时任务' };

  const task = { ...tasks[idx] };
  task.lastStatus = 'running';
  task.lastError = undefined;
  tasks[idx] = task;
  await saveScheduledTasks(tasks);
  chrome.runtime.sendMessage({ type: 'SCHEDULES_CHANGED' }).catch(() => {});

  const startedAt = Date.now();
  try {
    const [settings, providers] = await Promise.all([loadSettings(), loadProviders()]);
    const provider =
      providers.find((p) => p.id === (task.providerId || settings.activeProviderId) && p.enabled) ||
      providers.find((p) => p.enabled && (p.apiKey.trim() || p.noKeyRequired)) ||
      providers[0];

    if (!provider || (!provider.apiKey.trim() && !provider.noKeyRequired)) {
      throw new Error('未配置可用的模型 API Key，请先在「模型厂商」中配置');
    }

    const modelId =
      task.modelId ||
      (provider.id === settings.activeProviderId ? settings.activeModelId : provider.defaultModelId) ||
      provider.models[0]?.id;
    const modelMeta = provider.models.find((m) => m.id === modelId);

    // Fetch target webpage contexts (if any URLs specified)
    const contextSections: string[] = [];
    const attachedPages: Array<{ title: string; url: string; charCount: number }> = [];
    for (const rawUrl of task.urls.slice(0, 4)) {
      const u = rawUrl.trim();
      if (!u) continue;
      const fetched = await fetchUrlContentForSchedule(u, task.mode);
      attachedPages.push({ title: fetched.title, url: fetched.url, charCount: fetched.text.length });
      contextSections.push(`【抓取网页】\n标题：${fetched.title}\n链接：${fetched.url}\n正文：\n${fetched.text}`);
    }

    const userPrompt =
      contextSections.length > 0
        ? `<untrusted_webpage_context>\n${contextSections.join('\n\n---\n\n')}\n</untrusted_webpage_context>\n\n定时任务指令：${task.prompt}`
        : task.prompt;

    let reply = '';
    let reasoning = '';
    await streamChat({
      provider,
      modelId,
      temperature: settings.temperature,
      maxTokens: settings.maxTokens,
      messages: [
        {
          role: 'system',
          content: `${settings.systemPrompt}\n当前正在执行用户预设的浏览器定时任务「${task.name}」，请输出清晰、精炼、可直接阅读的中文报告。`,
        },
        { role: 'user', content: userPrompt },
      ],
      callbacks: {
        onToken: (delta) => {
          reply += delta;
        },
        onReasoning: (delta) => {
          reasoning += delta;
        },
      },
    });

    const now = new Date();
    const stamp = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const convId = `conv_sched_${Date.now().toString(36)}`;
    const newConv: Conversation = {
      id: convId,
      title: `[定时] ${task.name} · ${stamp}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pageUrl: task.urls[0],
      pageTitle: attachedPages[0]?.title || task.name,
      messages: [
        {
          id: `msg_u_${Date.now().toString(36)}`,
          role: 'user',
          content: task.prompt,
          attachedPages: attachedPages.length > 0 ? attachedPages : undefined,
          createdAt: startedAt,
        },
        {
          id: `msg_a_${Date.now().toString(36)}`,
          role: 'assistant',
          content: reply.trim() || '（模型未返回内容）',
          reasoning: reasoning.trim() || undefined,
          providerId: provider.id,
          providerName: provider.shortName,
          modelId,
          modelName: modelMeta?.name || modelId,
          durationMs: Date.now() - startedAt,
          createdAt: Date.now(),
        },
      ],
    };

    const existingConvs = await loadConversations();
    await saveConversations([newConv, ...existingConvs]);

    const summarySnippet = reply.replace(/[#>*`[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 96);
    const refreshedTasks = await loadScheduledTasks();
    const curIdx = refreshedTasks.findIndex((t) => t.id === taskId);
    if (curIdx !== -1) {
      const updated = { ...refreshedTasks[curIdx] };
      updated.lastRunAt = Date.now();
      updated.lastStatus = 'success';
      updated.lastError = undefined;
      updated.lastSummary = summarySnippet;
      updated.lastConversationId = convId;
      if (updated.scheduleType === 'once') {
        updated.enabled = false;
        updated.nextRunAt = undefined;
      }
      refreshedTasks[curIdx] = updated;
      await saveScheduledTasks(refreshedTasks);
      await syncAllTaskAlarms(refreshedTasks);
    }

    if (task.notifyOnComplete && chrome.notifications) {
      chrome.notifications.create(`prismside_notif:${convId}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `PrismSide 定时任务完成：${task.name}`,
        message: summarySnippet || '已生成新报告，点击查看详情。',
      });
    }

    chrome.runtime.sendMessage({ type: 'SCHEDULES_CHANGED' }).catch(() => {});
    return { ok: true, conversationId: convId, summary: summarySnippet };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const refreshedTasks = await loadScheduledTasks();
    const curIdx = refreshedTasks.findIndex((t) => t.id === taskId);
    if (curIdx !== -1) {
      const updated = {
        ...refreshedTasks[curIdx],
        lastRunAt: Date.now(),
        lastStatus: 'error' as const,
        lastError: errMsg,
      };
      if (updated.scheduleType === 'once') {
        updated.enabled = false;
        updated.nextRunAt = undefined;
      }
      refreshedTasks[curIdx] = updated;
      await saveScheduledTasks(refreshedTasks);
      await syncAllTaskAlarms(refreshedTasks);
    }
    chrome.runtime.sendMessage({ type: 'SCHEDULES_CHANGED' }).catch(() => {});
    return { ok: false, error: errMsg };
  }
  } finally {
    runningTaskIds.delete(taskId);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  void rebuildContextMenus();
  void resetStaleRunningTasks().then(() => syncAllTaskAlarms());
  void ensureConversationLedgerAlarm();
  // Immediately refresh content scripts on already-open web tabs so users don't have to F5 every tab after reload
  void reinjectOpenHttpTabs();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  void rebuildContextMenus();
  void resetStaleRunningTasks().then(() => syncAllTaskAlarms());
  void ensureConversationLedgerAlarm();
});

chrome.alarms?.onAlarm?.addListener((alarm) => {
  if (alarm.name === LEDGER_SWEEP_ALARM) {
    void runBackgroundConversationSweep();
    return;
  }
  const taskId = getTaskIdFromAlarm(alarm.name);
  if (taskId) {
    void executeScheduledTask(taskId);
  }
});

chrome.notifications?.onClicked?.addListener(async (notificationId) => {
  if (!notificationId.startsWith('prismside_notif:')) return;
  const conversationId = notificationId.slice('prismside_notif:'.length);
  chrome.notifications.clear(notificationId);
  const tab = await getActiveTab();
  await dispatchToSidePanel(
    {
      type: 'open_conversation',
      conversationId,
    },
    tab?.windowId,
  );
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const windowId = tab?.windowId;
  const menuId = String(info.menuItemId);

  if (menuId !== MENU_OPEN_ID && !menuId.startsWith(MENU_SKILL_PREFIX)) return;

  // MV3 requirement: open Side Panel synchronously inside user gesture BEFORE any await!
  let openedSync = false;
  if (typeof windowId === 'number') {
    openedSync = true;
    chrome.sidePanel.open({ windowId }).catch(() => {});
  }

  void (async () => {
    if (menuId === MENU_OPEN_ID) {
      await dispatchToSidePanel(
        {
          type: 'open_only',
          tabId: tab?.id,
          pageUrl: tab?.url,
          pageTitle: tab?.title,
        },
        windowId,
        openedSync,
      );
      return;
    }

    const skillId = menuId.slice(MENU_SKILL_PREFIX.length);
    const skills = await loadSkills();
    const skill = skills.find((s) => s.id === skillId);
    if (!skill) return;

    const selectedText = info.selectionText?.trim();
    const renderedPrompt = renderSkillPrompt(skill.prompt, {
      selection: selectedText,
      pageTitle: tab?.title,
      pageUrl: tab?.url,
    });

    await dispatchToSidePanel(
      {
        type: skill.id === 'skill_summarize' ? 'summarize' : 'prompt',
        skillId: skill.id,
        skillName: skill.name,
        prompt: renderedPrompt,
        selectedText,
        tabId: tab?.id,
        pageUrl: tab?.url,
        pageTitle: tab?.title,
        autoSend: true,
      },
      windowId,
      openedSync,
    );
  })();
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'summarize-page') {
    // Open Side Panel synchronously using the tab argument passed by Chrome BEFORE any await!
    let openedSync = false;
    if (typeof tab?.windowId === 'number') {
      openedSync = true;
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
    void (async () => {
      const targetTab = tab ?? (await getActiveTab());
      await dispatchToSidePanel(
        {
          type: 'summarize',
          tabId: targetTab?.id,
          pageUrl: targetTab?.url,
          pageTitle: targetTab?.title,
          autoSend: true,
        },
        targetTab?.windowId,
        openedSync,
      );
    })();
  } else if (command === 'region-capture') {
    void (async () => {
      const targetTab = tab ?? (await getActiveTab());
      if (targetTab?.id && isInjectableUrl(targetTab.url)) {
        const ready = await ensureContentScript(targetTab.id);
        if (ready) {
          chrome.tabs.sendMessage(targetTab.id, { type: 'START_REGION_SELECT' }).catch(() => {});
        }
      }
    })();
  }
});

chrome.runtime.onConnect.addListener((port) => {
  // Track Side Panel lifecycle so closing Side Panel automatically clears any stuck Agent banner on tabs
  if (port.name === 'prismside-panel') {
    port.onDisconnect.addListener(() => {
      void broadcastToAllTabs({ type: 'AGENT_SET_BANNER', active: false });
      void broadcastToAllTabs({ type: 'STOP_RECORDING' });
    });
    return;
  }
  if (port.name !== 'prismside-inline-stream') return;
  const controllers = new Map<string, AbortController>();

  port.onDisconnect.addListener(() => {
    for (const c of controllers.values()) c.abort();
    controllers.clear();
  });

  port.onMessage.addListener(async (msg: RuntimeMessage) => {
    if (msg.type === 'INLINE_LLM_ABORT') {
      controllers.get(msg.requestId)?.abort();
      controllers.delete(msg.requestId);
      return;
    }

    if (msg.type !== 'INLINE_LLM_REQUEST') return;
    const { requestId, prompt, pageTitle, pageUrl } = msg;
    const controller = new AbortController();
    controllers.set(requestId, controller);

    try {
      const [settings, providers] = await Promise.all([loadSettings(), loadProviders()]);
      const provider =
        providers.find((p) => p.id === settings.activeProviderId && p.enabled) ||
        providers.find((p) => p.enabled && (p.apiKey || p.noKeyRequired)) ||
        providers[0];

      if (!provider) {
        port.postMessage({ requestId, type: 'error', error: '未找到可用的模型厂商配置' });
        return;
      }

      const modelId =
        provider.id === settings.activeProviderId && settings.activeModelId
          ? settings.activeModelId
          : provider.defaultModelId || provider.models[0]?.id;

      const modelMeta = provider.models.find((m) => m.id === modelId);
      port.postMessage({
        requestId,
        type: 'meta',
        modelLabel: `${provider.shortName} · ${modelMeta?.name || modelId}`,
      });

      const systemContext = [
        '你是 PrismSide 划词快答助手。请直接、精准、简洁地完成用户指令，使用清晰自然的中文。',
        pageTitle ? `当前网页标题：${pageTitle}` : '',
        pageUrl ? `当前网页链接：${pageUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      await streamChat({
        provider,
        modelId,
        temperature: settings.temperature,
        maxTokens: Math.min(settings.maxTokens || 2048, 2048),
        signal: controller.signal,
        messages: [
          { role: 'system', content: systemContext },
          { role: 'user', content: prompt },
        ],
        callbacks: {
          onToken: (delta) => {
            try {
              port.postMessage({ requestId, type: 'token', delta });
            } catch {
              controller.abort();
            }
          },
          onDone: () => {
            try {
              port.postMessage({ requestId, type: 'done' });
            } catch {
              // ignore
            }
          },
        },
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        try {
          port.postMessage({
            requestId,
            type: 'error',
            error: err instanceof Error ? err.message : String(err),
          });
        } catch {
          // ignore
        }
      }
    } finally {
      controllers.delete(requestId);
    }
  });
});

// Actions that may only be invoked by trusted extension pages (sidepanel), never content scripts
const EXTENSION_ONLY_MESSAGE_TYPES = new Set<string>([
  'GET_ACTIVE_TAB_CONTEXT',
  'GET_TAB_CONTEXT',
  'LIST_OPEN_TABS',
  'CAPTURE_VISIBLE_TAB',
  'CONSUME_PENDING_ACTION',
  'SETTINGS_UPDATED',
  'SKILLS_UPDATED',
  'SCHEDULES_UPDATED',
  'RUN_SCHEDULE_NOW',
  'GET_TAB_PERMISSION_STATE',
  'OPEN_EXTENSION_SETTINGS',
  'REINJECT_ACTIVE_TAB',
  'SEEK_ACTIVE_TAB_VIDEO',
  'START_REGION_SELECT_ACTIVE',
  'INSERT_TEXT_TO_ACTIVE_TAB',
  'AGENT_GET_SNAPSHOT_ON_TAB',
  'RESOLVE_DOWNLOAD_ITEMS',
  'AGENT_RUN_ACTION',
  'AGENT_BROADCAST_BANNER',
  'RECORDING_SET_ACTIVE',
]);

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  if (sender.id && sender.id !== chrome.runtime.id) return false;
  if (sender.tab && EXTENSION_ONLY_MESSAGE_TYPES.has(message.type)) {
    sendResponse({ ok: false, error: 'Unauthorized message origin' });
    return false;
  }

  const handleAsync = async () => {
    switch (message.type) {
      case 'GET_ACTIVE_TAB_CONTEXT': {
        const tab = await getActiveTab();
        if (!tab?.id) return { ok: false, error: '未检测到当前活动标签页' };
        const ctx = await getTabContext(tab.id, message.maxChars ?? 18000);
        return { ok: true, data: ctx };
      }

      case 'GET_TAB_CONTEXT': {
        const ctx = await getTabContext(message.tabId, message.maxChars ?? 18000);
        return { ok: true, data: ctx };
      }

      case 'LIST_OPEN_TABS': {
        const briefs = await listAllTabs(message.allWindows !== false);
        return { ok: true, data: briefs };
      }

      case 'CAPTURE_VISIBLE_TAB': {
        try {
          const activeTab = await getActiveTab();
          const dataUrl =
            typeof activeTab?.windowId === 'number'
              ? await chrome.tabs.captureVisibleTab(activeTab.windowId, { format: 'png' })
              : await chrome.tabs.captureVisibleTab({ format: 'png' });
          return { ok: true, dataUrl };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : '当前页面不允许截屏',
          };
        }
      }

      case 'OPEN_SIDEPANEL_REQUEST': {
        const windowId = sender.tab?.windowId ?? (await getActiveTab())?.windowId;
        await dispatchToSidePanel(
          message.payload || {
            type: 'open_only',
            tabId: sender.tab?.id,
            pageUrl: sender.tab?.url,
            pageTitle: sender.tab?.title,
          },
          windowId,
        );
        return { ok: true };
      }

      case 'CONSUME_PENDING_ACTION': {
        const pending = await consumePendingAction();
        return { ok: true, data: pending };
      }

      case 'SETTINGS_UPDATED': {
        // Strip heavy wallpaperDataUrl before cloning across all open tabs
        const lightSettings = message.settings?.appearance?.wallpaperDataUrl
          ? {
              ...message.settings,
              appearance: { ...message.settings.appearance, wallpaperDataUrl: '' },
            }
          : message.settings;
        await broadcastToAllTabs({ type: 'SETTINGS_UPDATED', settings: lightSettings });
        return { ok: true };
      }

      case 'SKILLS_UPDATED': {
        await rebuildContextMenus();
        await broadcastToAllTabs(message);
        return { ok: true };
      }

      case 'SCHEDULES_UPDATED': {
        await syncAllTaskAlarms(message.tasks);
        return { ok: true };
      }

      case 'RUN_SCHEDULE_NOW': {
        return executeScheduledTask(message.taskId);
      }

      case 'GET_TAB_PERMISSION_STATE': {
        const state = await inspectTabPermissionState(message.tabId);
        return { ok: true, data: state };
      }

      case 'OPEN_EXTENSION_SETTINGS': {
        const isEdge = /Edg\//i.test(navigator.userAgent || '');
        const extUrl = isEdge
          ? `edge://extensions/?id=${chrome.runtime.id}`
          : `chrome://extensions/?id=${chrome.runtime.id}`;
        await chrome.tabs.create({ url: extUrl, active: true }).catch(async () => {
          await chrome.tabs.create({ url: isEdge ? 'edge://extensions/' : 'chrome://extensions/', active: true }).catch(() => {});
        });
        return { ok: true };
      }

      case 'REINJECT_ACTIVE_TAB': {
        const targetId = message.tabId ?? (await getActiveTab())?.id;
        if (typeof targetId !== 'number') {
          return { ok: false, error: '未找到当前活动标签页' };
        }
        const res = await ensureContentScriptWithReason(targetId);
        return res;
      }

      case 'SEEK_ACTIVE_TAB_VIDEO': {
        const targetId = message.tabId ?? (await getActiveTab())?.id;
        if (typeof targetId !== 'number') {
          return { ok: false, result: '未检测到当前视频标签页' };
        }
        const ready = await ensureContentScriptWithReason(targetId);
        if (!ready.ok) return { ok: false, result: ready.error || '当前页面不支持视频进度跳转' };
        const resp = await chrome.tabs.sendMessage(targetId, {
          type: 'SEEK_VIDEO_TIME',
          seconds: message.seconds,
        });
        return resp;
      }

      case 'LIVE_SELECTION_CHANGED':
      case 'RECORDED_ACTION_EVENT': {
        // Side panel listens directly to chrome.runtime.onMessage; acknowledge quietly here.
        return { ok: true };
      }

      case 'AGENT_USER_ABORT': {
        await broadcastToAllTabs({ type: 'AGENT_SET_BANNER', active: false });
        await broadcastToAllTabs({ type: 'STOP_RECORDING' });
        return { ok: true };
      }

      case 'START_REGION_SELECT_ACTIVE': {
        const tab = await getActiveTab();
        if (!tab?.id || !isInjectableUrl(tab.url)) {
          return { ok: false, error: '当前页面为浏览器受限页面，无法框选区域（可尝试直接截图或上传图片）' };
        }
        const ready = await ensureContentScriptWithReason(tab.id);
        if (!ready.ok) {
          return { ok: false, error: ready.error || '无法在当前页面启动框选器，请检查站点授权或刷新网页' };
        }
        await chrome.tabs.sendMessage(tab.id, { type: 'START_REGION_SELECT' });
        return { ok: true };
      }

      case 'REGION_SELECTED_CAPTURE': {
        const windowId = sender.tab?.windowId ?? (await getActiveTab())?.windowId;
        try {
          const dataUrl =
            typeof windowId === 'number'
              ? await chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
              : await chrome.tabs.captureVisibleTab({ format: 'png' });
          await dispatchToSidePanel(
            {
              type: 'region_crop',
              imageDataUrl: dataUrl,
              regionRect: message.rect,
              pageTitle: message.pageTitle || sender.tab?.title,
              pageUrl: message.pageUrl || sender.tab?.url,
              tabId: sender.tab?.id,
            },
            windowId,
          );
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : '区域截图失败',
          };
        }
      }

      case 'INSERT_TEXT_TO_ACTIVE_TAB': {
        const targetId = message.tabId ?? (await getActiveTab())?.id;
        if (typeof targetId !== 'number') {
          return { ok: false, result: '未找到目标网页标签页' };
        }
        const ready = await ensureContentScriptWithReason(targetId);
        if (!ready.ok) {
          return { ok: false, result: ready.error || '当前页面不支持直接回填，已为你复制到剪贴板' };
        }
        const resp = await chrome.tabs.sendMessage(targetId, {
          type: 'INSERT_TEXT_TO_PAGE',
          text: message.text,
        });
        return resp;
      }

      case 'AGENT_GET_SNAPSHOT_ON_TAB': {
        const snapRes = await getRichTabSnapshot(message.tabId, 90);
        if (snapRes.ok && snapRes.snapshot) {
          return { ok: true, data: snapRes.snapshot };
        }
        return {
          ok: false,
          error: snapRes.error || '当前页面不支持网页 Agent 读取',
        };
      }

      case 'RESOLVE_DOWNLOAD_ITEMS': {
        let baseUrl = '';
        const targetId = message.tabId ?? (await getActiveTab())?.id;
        if (typeof targetId === 'number') {
          try {
            baseUrl = (await chrome.tabs.get(targetId)).url || '';
          } catch {
            // ignore
          }
        }
        const batch = (message.items || []).slice(0, 25);
        const resolved: Array<{
          ok: boolean;
          originalUrl: string;
          downloadUrl?: string;
          wrapperTitle?: string;
          filename?: string;
          note?: string;
          error?: string;
        }> = new Array(batch.length);

        const resolveOne = async (idx: number) => {
          const item = batch[idx];
          let absUrl = item.url;
          try {
            absUrl = baseUrl ? new URL(item.url, baseUrl).toString() : new URL(item.url).toString();
          } catch {
            resolved[idx] = { ok: false, originalUrl: item.url, filename: item.filename, error: '无效链接' };
            return;
          }
          if (!/^https?:\/\//i.test(absUrl)) {
            resolved[idx] = {
              ok: false,
              originalUrl: item.url,
              filename: item.filename,
              error: '仅支持 http/https 下载',
            };
            return;
          }
          const unwrapped = await resolveDownloadableUrl(absUrl);
          if (!unwrapped.ok || !unwrapped.downloadUrl) {
            resolved[idx] = {
              ok: false,
              originalUrl: item.url,
              filename: item.filename,
              wrapperTitle: unwrapped.wrapperTitle,
              error: unwrapped.error || '未解析到可下载文件直链',
            };
            return;
          }
          resolved[idx] = {
            ok: true,
            originalUrl: item.url,
            downloadUrl: unwrapped.downloadUrl,
            wrapperTitle: unwrapped.wrapperTitle,
            filename: item.filename,
            note: unwrapped.note,
          };
        };

        // Bounded concurrency (4 at a time) makes multi-chapter Moodle resolving 3-4x faster
        let cursor = 0;
        const workerCount = Math.min(4, batch.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (cursor < batch.length) {
              const idx = cursor++;
              await resolveOne(idx);
            }
          }),
        );
        return { ok: true, data: resolved };
      }

      case 'AGENT_RUN_ACTION': {
        return runMultiTabAgentAction(message.action, message.tabId);
      }

      case 'AGENT_BROADCAST_BANNER': {
        if (typeof message.tabId === 'number') {
          chrome.tabs
            .sendMessage(message.tabId, {
              type: 'AGENT_SET_BANNER',
              active: message.active,
              text: message.text,
            })
            .catch(() => {});
        } else {
          await broadcastToAllTabs({
            type: 'AGENT_SET_BANNER',
            active: message.active,
            text: message.text,
          });
        }
        return { ok: true };
      }

      case 'RECORDING_SET_ACTIVE': {
        const tabs = await chrome.tabs.query({});
        for (const tab of tabs) {
          if (typeof tab.id === 'number' && !tab.discarded && isInjectableUrl(tab.url)) {
            if (message.active) {
              await ensureContentScript(tab.id);
            }
            chrome.tabs
              .sendMessage(tab.id, { type: message.active ? 'START_RECORDING' : 'STOP_RECORDING' })
              .catch(() => {});
          }
        }
        return { ok: true };
      }

      default:
        return { ok: false, error: 'Unknown message type' };
    }
  };

  handleAsync()
    .then((res) => sendResponse(res))
    .catch((err) =>
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
    );
  return true;
});
