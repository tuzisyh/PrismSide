import { loadSettings, loadSkills, STORAGE_KEYS } from '../shared/storage';
import type { RuntimeMessage } from '../shared/types';
import { captureDomSnapshot, executeDomAction, setAgentLiveBanner } from './domAgent';
import { extractPageContext } from './extractor';
import { PrismSideOverlay } from './overlay';
import { ActionRecorder } from './recorder';
import { startRegionSelector } from './regionSelector';
import { inspectHtml5VideoOnPage, seekVideoOnPage } from './videoHelper';

declare global {
  interface Window {
    __PRISMSIDE_CONTENT_LOADED__?: boolean;
  }
}

if (
  typeof chrome !== 'undefined' &&
  Boolean(chrome?.runtime?.id) &&
  Boolean(chrome?.runtime?.onMessage) &&
  !window.__PRISMSIDE_CONTENT_LOADED__
) {
  window.__PRISMSIDE_CONTENT_LOADED__ = true;

  let overlay: PrismSideOverlay | null = null;
  let lastEditableEl: HTMLElement | null = null;
  const recorder = new ActionRecorder();

  const isSafeEditableTarget = (el: Element | null): el is HTMLElement => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.closest('#prismside-shadow-host')) return false;
    if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
    if (el instanceof HTMLInputElement) {
      const safeTypes = new Set(['text', 'search', 'email', 'url', 'tel']);
      return safeTypes.has((el.type || 'text').toLowerCase()) && !el.disabled && !el.readOnly;
    }
    return el.isContentEditable;
  };

  document.addEventListener(
    'focusin',
    (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (isSafeEditableTarget(target)) {
        lastEditableEl = target;
      }
    },
    true,
  );

  const insertTextToEditable = (text: string): { ok: boolean; result: string } => {
    const active = isSafeEditableTarget(document.activeElement)
      ? document.activeElement
      : lastEditableEl && document.contains(lastEditableEl)
        ? lastEditableEl
        : null;

    if (!active) {
      return { ok: false, result: '请先在左侧网页点击一个文本输入框或编辑区域' };
    }

    active.focus();
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      const start = active.selectionStart ?? active.value.length;
      const end = active.selectionEnd ?? active.value.length;
      const nextVal = `${active.value.slice(0, start)}${text}${active.value.slice(end)}`;
      const proto =
        active instanceof HTMLTextAreaElement
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(active, nextVal);
      else active.value = nextVal;
      active.setSelectionRange(start + text.length, start + text.length);
      active.dispatchEvent(new Event('input', { bubbles: true }));
      active.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, result: '已回填到网页输入框' };
    }

    if (active.isContentEditable) {
      const ok = document.execCommand('insertText', false, text);
      if (!ok) {
        active.textContent = `${active.textContent || ''}${text}`;
        active.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return { ok: true, result: '已插入到网页编辑区' };
    }

    return { ok: false, result: '当前焦点元素不支持插入文本' };
  };

  const triggerRegionCapture = () => {
    void startRegionSelector().then((rect) => {
      if (!rect) return;
      chrome?.runtime
        ?.sendMessage({
          type: 'REGION_SELECTED_CAPTURE',
          rect,
          pageTitle: document.title || window.location.hostname,
          pageUrl: window.location.href,
        })
        ?.catch(() => {});
    });
  };

  async function initOverlay() {
    try {
      const [settings, skills] = await Promise.all([loadSettings(), loadSkills()]);
      overlay = new PrismSideOverlay(settings, skills, triggerRegionCapture);
      overlay.mount();
    } catch {
      // Ignore restricted frames
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void initOverlay(), { once: true });
  } else {
    void initOverlay();
  }

  // Keep overlays automatically synchronized when settings or skills change anywhere
  chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (!chrome?.runtime?.id) return;
    if (area !== 'local') return;
    if (changes[STORAGE_KEYS.SETTINGS] || changes[STORAGE_KEYS.SKILLS]) {
      void Promise.all([loadSettings(), loadSkills()])
        .then(([settings, skills]) => {
          overlay?.updateConfig(settings, skills);
        })
        .catch(() => {});
    }
  });

  chrome?.runtime?.onMessage?.addListener((message: RuntimeMessage, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'PING') {
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'EXTRACT_PAGE_CONTENT') {
      try {
        const ctx = extractPageContext(message.maxChars ?? 18000);
        sendResponse({ ok: true, data: ctx });
      } catch (err) {
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return true;
    }

    if (message.type === 'EXTRACT_HTML5_VIDEO_TRACKS') {
      inspectHtml5VideoOnPage(16000)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) =>
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
        );
      return true;
    }

    if (message.type === 'SEEK_VIDEO_TIME') {
      sendResponse(seekVideoOnPage(message.seconds));
      return false;
    }

    if (message.type === 'START_REGION_SELECT') {
      triggerRegionCapture();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'INSERT_TEXT_TO_PAGE') {
      sendResponse(insertTextToEditable(message.text));
      return false;
    }

    if (message.type === 'GET_DOM_SNAPSHOT') {
      try {
        const snapshot = captureDomSnapshot(message.maxElements ?? 90);
        sendResponse({ ok: true, data: snapshot });
      } catch (err) {
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return true;
    }

    if (message.type === 'EXECUTE_DOM_ACTION') {
      executeDomAction(message.action)
        .then((res) => sendResponse(res))
        .catch((err) =>
          sendResponse({ ok: false, result: err instanceof Error ? err.message : String(err) }),
        );
      return true;
    }

    if (message.type === 'AGENT_SET_BANNER') {
      setAgentLiveBanner(message.active, message.text);
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'START_RECORDING') {
      recorder.start();
      setAgentLiveBanner(true, 'PrismSide 正在录制你的网页操作（完成后点击侧栏停止）…');
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'STOP_RECORDING') {
      recorder.stop();
      setAgentLiveBanner(false);
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'SETTINGS_UPDATED') {
      void loadSkills()
        .then((skills) => {
          overlay?.updateConfig(message.settings, skills);
        })
        .catch(() => {});
      return false;
    }

    if (message.type === 'SKILLS_UPDATED') {
      void loadSettings()
        .then((settings) => {
          overlay?.updateConfig(settings, message.skills);
        })
        .catch(() => {});
      return false;
    }

    return false;
  });
}
