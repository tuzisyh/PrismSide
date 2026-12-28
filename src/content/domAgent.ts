import { extractUrlsFromJsString } from '../shared/downloadResolver';
import type { AgentAction, DomElementInfo, PageSnapshot } from '../shared/types';
import { extractMeaningfulLinks, extractPageContext, extractTablesAsMarkdown } from './extractor';

const AGENT_ATTR = 'data-prismside-agent-id';
const BANNER_ID = 'prismside-agent-live-banner';

// Keep live element references so controls inside open Shadow DOM remain directly addressable
const elementRegistry = new Map<number, WeakRef<HTMLElement>>();

const INTERACTIVE_SELECTOR = [
  'a[href]',
  'a[download]',
  'button',
  'input:not([type="hidden"])',
  'textarea',
  'select',
  'label',
  '[onclick]',
  '[title*="下载"]',
  '[title*="Download" i]',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="option"]',
  '[role="switch"]',
  '[role="combobox"]',
  '[role="searchbox"]',
  '[contenteditable="true"]',
].join(',');

const SENSITIVE_INPUT_PATTERN =
  /(password|passcode|cvv|cvc|csc|cc-number|cc-exp|cardnumber|card_number|bank|otp|verification.?code)/i;

const HIGH_RISK_CLICK_PATTERN =
  /(确认支付|立即支付|立即付款|去付款|提交订单|确认转账|删除账号|注销账号|pay\s*now|place\s*order|confirm\s*payment|complete\s*purchase|delete\s*account)/i;

function isElementVisible(el: HTMLElement): boolean {
  if (el.closest('#prismside-shadow-host') || el.closest(`#${BANNER_ID}`)) return false;
  const view = el.ownerDocument?.defaultView || window;
  const style = view.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 3 || rect.height < 3) return false;
  return true;
}

/**
 * Recursively collects visible interactive elements across light DOM, open Shadow DOM,
 * and same-origin <iframe> trees (critical for university LMS & enterprise portals).
 */
function collectInteractiveElementsDeep(
  root: Document | ShadowRoot,
  out: HTMLElement[],
  maxCount: number,
  depth = 0,
): void {
  if (out.length >= maxCount || depth > 4) return;

  const matched = root.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR);
  for (const el of Array.from(matched)) {
    if (out.length >= maxCount) break;
    if (isElementVisible(el)) out.push(el);
  }

  // Traverse open shadow roots & same-origin iframes (skip our own shadow host)
  const all = root.querySelectorAll('*');
  for (const host of Array.from(all)) {
    if (out.length >= maxCount) break;
    if ((host as HTMLElement).id === 'prismside-shadow-host') continue;
    if (host.shadowRoot) {
      collectInteractiveElementsDeep(host.shadowRoot, out, maxCount, depth + 1);
    }
    if (host.tagName === 'IFRAME') {
      try {
        const frameDoc = (host as HTMLIFrameElement).contentDocument;
        if (frameDoc) {
          collectInteractiveElementsDeep(frameDoc, out, maxCount, depth + 1);
        }
      } catch {
        // Cross-origin iframe cannot be inspected directly
      }
    }
  }
}

function isSensitiveInput(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement && el.type === 'password') return true;
  const attrs = [
    el.getAttribute('name'),
    el.getAttribute('id'),
    el.getAttribute('autocomplete'),
    el.getAttribute('aria-label'),
    el.getAttribute('placeholder'),
  ]
    .filter(Boolean)
    .join(' ');
  return SENSITIVE_INPUT_PATTERN.test(attrs);
}

function isHighRiskPaymentOrDestructiveButton(el: HTMLElement): boolean {
  const label = [
    el.innerText,
    el.getAttribute('aria-label'),
    el.getAttribute('title'),
    el instanceof HTMLInputElement ? el.value : '',
  ]
    .filter(Boolean)
    .join(' ');
  return HIGH_RISK_CLICK_PATTERN.test(label);
}

function flashRectHighlight(rect: DOMRect, label?: string, durationMs = 1300): void {
  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: fixed;
    left: ${Math.max(0, rect.left - 4)}px;
    top: ${Math.max(0, rect.top - 4)}px;
    width: ${rect.width + 8}px;
    height: ${rect.height + 8}px;
    border: 2px solid #e0a54b;
    background: rgba(224, 165, 75, 0.16);
    border-radius: 7px;
    pointer-events: none;
    z-index: 2147483646;
    box-shadow: 0 0 0 4px rgba(224, 165, 75, 0.12);
    transition: opacity 0.45s ease;
  `;
  if (label) {
    const tag = document.createElement('span');
    tag.textContent = label;
    tag.style.cssText = `
      position: absolute;
      top: -22px;
      left: 0;
      padding: 1px 7px;
      border-radius: 999px;
      background: #1f1f1f;
      color: #f3c87c;
      border: 1px solid rgba(224, 165, 75, 0.5);
      font-family: system-ui, sans-serif;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    `;
    overlay.appendChild(tag);
  }
  document.documentElement.appendChild(overlay);
  window.setTimeout(() => {
    overlay.style.opacity = '0';
  }, Math.max(300, durationMs - 450));
  window.setTimeout(() => {
    overlay.remove();
  }, durationMs);
}

export function setAgentLiveBanner(active: boolean, text?: string): void {
  const existing = document.getElementById(BANNER_ID);
  if (!active) {
    existing?.remove();
    return;
  }
  if (existing) {
    const label = existing.querySelector('[data-label]');
    if (label && text) label.textContent = text;
    return;
  }

  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.style.cssText = `
    position: fixed;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    z-index: 2147483646;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 10px 7px 14px;
    border-radius: 999px;
    background: rgba(24, 24, 24, 0.94);
    backdrop-filter: blur(12px);
    color: #f4f4f4;
    border: 1px solid rgba(224, 165, 75, 0.45);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
    font-family: "DM Sans", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    font-size: 12.5px;
    pointer-events: auto;
  `;

  const dot = document.createElement('span');
  dot.style.cssText = `
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #e0a54b;
    box-shadow: 0 0 8px #e0a54b;
    flex-shrink: 0;
  `;
  const span = document.createElement('span');
  span.setAttribute('data-label', '1');
  span.textContent = text || 'PrismSide Agent 正在查看并操控此页面…';

  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.textContent = '停止操控';
  stopBtn.style.cssText = `
    appearance: none;
    border: 1px solid rgba(242, 116, 130, 0.5);
    background: rgba(242, 116, 130, 0.16);
    color: #fca5a5;
    border-radius: 999px;
    padding: 2px 9px;
    font-size: 11.5px;
    font-family: inherit;
    font-weight: 500;
    cursor: pointer;
  `;
  stopBtn.addEventListener('click', () => {
    banner.remove();
    if (typeof chrome !== 'undefined' && chrome?.runtime?.id) {
      try {
        chrome.runtime.sendMessage({ type: 'AGENT_USER_ABORT' })?.catch?.(() => {});
      } catch {
        // ignore if extension context invalidated
      }
    }
  });

  banner.appendChild(dot);
  banner.appendChild(span);
  banner.appendChild(stopBtn);
  document.documentElement.appendChild(banner);
}

function resolveControlLabel(el: HTMLElement): string | undefined {
  const root = el.getRootNode() as Document | ShadowRoot;
  const doc = el.ownerDocument || document;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const texts = labelledBy
      .split(/\s+/)
      .map((id) => {
        const target =
          ('getElementById' in root ? root.getElementById(id) : null) || doc.getElementById(id);
        return target?.textContent?.replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean);
    if (texts.length > 0) return texts.join(' ').slice(0, 80);
  }

  if (el.id) {
    try {
      const explicitLabel =
        root.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(el.id)}"]`) ||
        doc.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(el.id)}"]`);
      const t = explicitLabel?.innerText?.replace(/\s+/g, ' ').trim();
      if (t) return t.slice(0, 80);
    } catch {
      // ignore invalid selector
    }
  }

  const parentLabel = el.closest('label');
  if (parentLabel && parentLabel !== el) {
    const t = parentLabel.innerText?.replace(/\s+/g, ' ').trim();
    if (t) return t.slice(0, 80);
  }

  // Common questionnaire pattern: <input type="radio"> followed immediately by text/span sibling
  if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) {
    const nextText = el.nextElementSibling?.textContent?.replace(/\s+/g, ' ').trim();
    if (nextText) return nextText.slice(0, 80);
  }

  return undefined;
}

function resolveQuestionGroup(el: HTMLElement): string | undefined {
  const fieldset = el.closest('fieldset');
  const legend = fieldset?.querySelector('legend')?.textContent?.replace(/\s+/g, ' ').trim();
  if (legend) return legend.slice(0, 90);

  const groupContainer = el.closest<HTMLElement>(
    '[role="radiogroup"], [role="group"], [role="listitem"], .field, .question, .ui-field-contain, .question-item, .form-item',
  );
  if (groupContainer) {
    const aria = groupContainer.getAttribute('aria-label');
    if (aria) return aria.trim().slice(0, 90);
    const titleEl = groupContainer.querySelector<HTMLElement>(
      '.field-label, .topichtml, .question-title, .title, h1, h2, h3, h4, [role="heading"]',
    );
    const titleText = titleEl?.innerText?.replace(/\s+/g, ' ').trim();
    if (titleText) return titleText.slice(0, 90);
  }

  return undefined;
}

export function captureDomSnapshot(maxElements = 90): PageSnapshot {
  document.querySelectorAll(`[${AGENT_ATTR}]`).forEach((el) => el.removeAttribute(AGENT_ATTR));
  elementRegistry.clear();

  const rawElements: HTMLElement[] = [];
  collectInteractiveElementsDeep(document, rawElements, maxElements * 3);

  const seen = new Set<HTMLElement>();
  const elements: DomElementInfo[] = [];
  let nextId = 1;

  for (const el of rawElements) {
    if (elements.length >= maxElements) break;
    if (seen.has(el)) continue;
    seen.add(el);

    const tag = el.tagName.toLowerCase();

    // Only keep <label> elements that actually control a radio/checkbox (common in custom surveys)
    if (tag === 'label') {
      const doc = el.ownerDocument || document;
      const boundInput =
        el.querySelector<HTMLInputElement>('input[type="radio"], input[type="checkbox"]') ||
        (el.getAttribute('for')
          ? (doc.getElementById(el.getAttribute('for')!) as HTMLInputElement | null)
          : null);
      if (!boundInput) continue;
      // Skip if the native input itself is already visible and will be captured
      if (isElementVisible(boundInput)) continue;
    }

    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const ariaLabel = el.getAttribute('aria-label') || el.getAttribute('title') || undefined;
    const placeholder = el.getAttribute('placeholder') || undefined;
    const type = el.getAttribute('type') || undefined;
    const role = el.getAttribute('role') || undefined;
    let href: string | undefined;
    if (tag === 'a') {
      const rawHrefAttr = el.getAttribute('href') || '';
      if (/^\s*javascript:/i.test(rawHrefAttr)) {
        href = extractUrlsFromJsString(rawHrefAttr, window.location.href)[0] || rawHrefAttr;
      } else {
        href = (el as HTMLAnchorElement).href || undefined;
      }
    }
    if (!href) {
      const onclickAttr = el.getAttribute('onclick') || '';
      if (onclickAttr) {
        href = extractUrlsFromJsString(onclickAttr, window.location.href)[0];
      }
    }
    const isFormControl =
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      tag === 'label' ||
      role === 'radio' ||
      role === 'checkbox' ||
      role === 'option' ||
      role === 'combobox';
    const label = isFormControl ? resolveControlLabel(el) : undefined;
    const group = isFormControl ? resolveQuestionGroup(el) : undefined;

    let value: string | undefined;
    let checked: boolean | undefined;
    let options: string[] | undefined;

    if (el instanceof HTMLInputElement) {
      if (el.type === 'checkbox' || el.type === 'radio') {
        checked = el.checked;
      } else {
        value = isSensitiveInput(el) ? '***' : el.value;
      }
    } else if (tag === 'label') {
      const nested = el.querySelector<HTMLInputElement>('input[type="radio"], input[type="checkbox"]');
      if (nested) checked = nested.checked;
    } else if (el instanceof HTMLTextAreaElement) {
      value = isSensitiveInput(el) ? '***' : el.value;
    } else if (el instanceof HTMLSelectElement) {
      value = el.options[el.selectedIndex]?.text || el.value;
      options = Array.from(el.options)
        .slice(0, 10)
        .map((o) => o.text.trim() || o.value);
    } else if (role === 'checkbox' || role === 'radio' || role === 'switch') {
      checked = el.getAttribute('aria-checked') === 'true';
    }

    if (!text && !label && !ariaLabel && !placeholder && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
      continue;
    }

    const id = nextId++;
    el.setAttribute(AGENT_ATTR, String(id));
    elementRegistry.set(id, new WeakRef(el));

    elements.push({
      id,
      tag,
      role,
      text: text.slice(0, 80),
      label,
      group,
      type,
      placeholder: placeholder?.slice(0, 60),
      ariaLabel: ariaLabel?.slice(0, 60),
      href: href?.slice(0, 500),
      value: value?.slice(0, 60),
      checked,
      options,
    });
  }

  const ctx = extractPageContext(3200);
  let textExcerpt = ctx.text;
  // Also include brief text from same-origin iframes (common in course portals & enterprise apps)
  if (textExcerpt.length < 1800) {
    const iframeTexts: string[] = [];
    for (const frame of Array.from(document.querySelectorAll('iframe'))) {
      try {
        const fText = frame.contentDocument?.body?.innerText?.replace(/\s+/g, ' ').trim();
        if (fText && fText.length > 20) {
          iframeTexts.push(fText.slice(0, 1200));
        }
      } catch {
        // cross-origin iframe
      }
      if (iframeTexts.join('\n').length >= 1600) break;
    }
    if (iframeTexts.length > 0) {
      textExcerpt = [textExcerpt, ...iframeTexts].filter(Boolean).join('\n\n').slice(0, 3200);
    }
  }
  return {
    url: window.location.href,
    title: document.title || window.location.hostname,
    scrollY: Math.round(window.scrollY),
    scrollHeight: Math.round(document.documentElement.scrollHeight),
    viewportHeight: Math.round(window.innerHeight),
    textExcerpt,
    elements,
  };
}

function resolveAgentElement(elementId: number): HTMLElement | null {
  const fromMap = elementRegistry.get(elementId)?.deref();
  if (fromMap && fromMap.isConnected) return fromMap;
  return document.querySelector<HTMLElement>(`[${AGENT_ATTR}="${elementId}"]`);
}

function setNativeInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

function highlightTextInPage(query: string): { ok: boolean; result: string } {
  const clean = query.trim();
  if (!clean) return { ok: false, result: '缺少需要高亮定位的关键词' };
  const lower = clean.toLowerCase();

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  let matches = 0;

  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent || parent.closest('#prismside-shadow-host') || parent.closest(`#${BANNER_ID}`)) {
      continue;
    }
    if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) continue;
    const text = node.textContent || '';
    const idx = text.toLowerCase().indexOf(lower);
    if (idx === -1) continue;

    const range = document.createRange();
    range.setStart(node, idx);
    range.setEnd(node, Math.min(text.length, idx + clean.length));
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      if (matches === 0) {
        parent.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      window.setTimeout(
        () => {
          const freshRect = range.getBoundingClientRect();
          if (freshRect.width > 0 && freshRect.height > 0) {
            flashRectHighlight(freshRect, 'PrismSide 定位', 3600);
          }
        },
        matches === 0 ? 280 : 320,
      );
      matches++;
      if (matches >= 3) break;
    }
  }

  if (matches === 0) {
    return { ok: false, result: `未在当前页面正文找到「${clean.slice(0, 30)}」` };
  }
  return { ok: true, result: `已在页面中定位并高亮 ${matches} 处「${clean.slice(0, 30)}」` };
}

export async function executeDomAction(
  action: AgentAction,
): Promise<{ ok: boolean; result: string }> {
  try {
    if (action.type === 'scroll') {
      if (action.toTop) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action.toBottom) {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
      } else {
        const amount = action.amount ?? Math.round(window.innerHeight * 0.78);
        const delta = action.direction === 'up' ? -Math.abs(amount) : Math.abs(amount);
        window.scrollBy({ top: delta, behavior: 'smooth' });
      }
      await new Promise((r) => setTimeout(r, 420));
      return {
        ok: true,
        result: `已滚动页面，当前位置 ${Math.round(window.scrollY)}px / ${Math.round(document.documentElement.scrollHeight)}px`,
      };
    }

    if (action.type === 'extract_links') {
      const links = extractMeaningfulLinks(document, 50);
      const seenHref = new Set(links.map((l) => l.href));
      for (const frame of Array.from(document.querySelectorAll('iframe'))) {
        if (links.length >= 50) break;
        try {
          if (frame.contentDocument) {
            for (const fl of extractMeaningfulLinks(frame.contentDocument, 50 - links.length)) {
              if (!seenHref.has(fl.href)) {
                seenHref.add(fl.href);
                links.push(fl);
              }
            }
          }
        } catch {
          // ignore cross-origin iframe
        }
      }
      if (links.length === 0) return { ok: true, result: '当前页面未找到有效正文链接。' };
      const formatted = links.map((l, i) => `${i + 1}. [${l.text}](${l.href})`).join('\n');
      return { ok: true, result: `共提取 ${links.length} 条链接：\n${formatted}` };
    }

    if (action.type === 'extract_tables') {
      const tables = extractTablesAsMarkdown(document, 8);
      if (tables.length === 0) return { ok: true, result: '当前页面未检测到标准表格。' };
      return { ok: true, result: `共提取 ${tables.length} 张表格：\n\n${tables.join('\n\n')}` };
    }

    if (action.type === 'highlight_text') {
      return highlightTextInPage(action.query || action.text || '');
    }

    if (action.type === 'navigate') {
      const url = (action.url || '').trim();
      if (!/^https?:\/\//i.test(url)) {
        return { ok: false, result: '出于安全限制，仅允许跳转 http/https 链接。' };
      }
      window.location.href = url;
      return { ok: true, result: `正在跳转至 ${url}` };
    }

    if (action.type === 'go_back') {
      window.history.back();
      await new Promise((r) => setTimeout(r, 400));
      return { ok: true, result: '已返回上一页' };
    }

    if (action.type === 'reload') {
      window.location.reload();
      return { ok: true, result: '正在刷新当前页面' };
    }

    if (action.type === 'press_key') {
      const key = action.key || 'Enter';
      const target = (document.activeElement as HTMLElement) || document.body;
      if ((key === 'Enter' || key === ' ') && isHighRiskPaymentOrDestructiveButton(target)) {
        return {
          ok: false,
          result: '安全护栏已拦截：当前焦点位于支付/下单或账号注销高危控件上，请由用户本人亲自确认。',
        };
      }
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 250));
      return { ok: true, result: `已触发按键 ${key}` };
    }

    if (
      action.type === 'click' ||
      action.type === 'type' ||
      action.type === 'select_option' ||
      action.type === 'check_toggle'
    ) {
      if (typeof action.elementId !== 'number') {
        return { ok: false, result: '缺少目标 elementId' };
      }
      const el = resolveAgentElement(action.elementId);
      if (!el) {
        return { ok: false, result: `未找到元素 [${action.elementId}]，请先执行 inspect_page 刷新快照` };
      }

      if (action.type === 'click' && isHighRiskPaymentOrDestructiveButton(el)) {
        return {
          ok: false,
          result: '安全护栏已拦截：检测到支付/下单或账号注销高危按钮，请由用户本人亲自确认点击。',
        };
      }

      if (action.type === 'type' && isSensitiveInput(el)) {
        return {
          ok: false,
          result: '安全护栏已拦截：检测到密码、银行卡或验证码敏感输入框，Agent 不会自动填写。',
        };
      }

      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await new Promise((r) => setTimeout(r, 220));
      let highlightRect = el.getBoundingClientRect();
      try {
        let curWin: Window | null | undefined = el.ownerDocument?.defaultView;
        let offsetX = 0;
        let offsetY = 0;
        while (curWin && curWin !== window && curWin.frameElement) {
          const fRect = curWin.frameElement.getBoundingClientRect();
          offsetX += fRect.left;
          offsetY += fRect.top;
          curWin = curWin.parent;
        }
        if (offsetX !== 0 || offsetY !== 0) {
          highlightRect = new DOMRect(
            highlightRect.left + offsetX,
            highlightRect.top + offsetY,
            highlightRect.width,
            highlightRect.height,
          );
        }
      } catch {
        // fallback to element rect
      }
      flashRectHighlight(highlightRect, `Agent #${action.elementId}`);

      if (action.type === 'click') {
        const label = (el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 40);
        el.focus();
        el.click();
        // Return immediately so standard link navigations never tear down the channel before sendResponse
        return {
          ok: true,
          result: `已点击元素 [${action.elementId}] (${label})`,
        };
      }

      if (action.type === 'check_toggle') {
        if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
          const desired = typeof action.checked === 'boolean' ? action.checked : !el.checked;
          if (el.checked !== desired) {
            el.click();
          }
          return {
            ok: true,
            result: `已将选项 [${action.elementId}] 设为 ${el.checked ? '已勾选' : '未勾选'}`,
          };
        }
        el.click();
        return { ok: true, result: `已切换控件 [${action.elementId}] 状态` };
      }

      if (action.type === 'select_option') {
        const targetVal = (action.value || action.text || '').trim();
        if (!(el instanceof HTMLSelectElement)) {
          el.click();
          return { ok: true, result: `已展开下拉控件 [${action.elementId}]` };
        }
        const opt = Array.from(el.options).find(
          (o) =>
            o.value === targetVal ||
            o.text.trim() === targetVal ||
            o.text.toLowerCase().includes(targetVal.toLowerCase()),
        );
        if (!opt) {
          return { ok: false, result: `下拉框 [${action.elementId}] 中未找到选项「${targetVal}」` };
        }
        el.value = opt.value;
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        return { ok: true, result: `已选择「${opt.text.trim() || opt.value}」` };
      }

      // type
      const text = action.text ?? '';
      el.focus();
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        const finalVal = action.clear === false ? `${el.value}${text}` : text;
        setNativeInputValue(el, finalVal);
      } else if (el.isContentEditable) {
        el.textContent = action.clear === false ? `${el.textContent || ''}${text}` : text;
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      } else {
        return { ok: false, result: `元素 [${action.elementId}] 不可输入文本` };
      }

      if (action.submit) {
        const form = el.closest('form');
        const submitBtn = form?.querySelector<HTMLElement>(
          'button[type="submit"], input[type="submit"], button:not([type])',
        );
        if (submitBtn && isHighRiskPaymentOrDestructiveButton(submitBtn)) {
          return {
            ok: false,
            result: '安全护栏已拦截：表单包含支付/下单或注销提交按钮，已填入内容但未自动提交，请亲自核对。',
          };
        }
        el.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }),
        );
        el.dispatchEvent(
          new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }),
        );
        if (form) {
          form.requestSubmit ? form.requestSubmit() : form.submit();
        }
        return {
          ok: true,
          result: `已在元素 [${action.elementId}] 输入「${text.slice(0, 40)}」并提交`,
        };
      }

      await new Promise((r) => setTimeout(r, 200));
      return {
        ok: true,
        result: `已在元素 [${action.elementId}] 输入「${text.slice(0, 40)}」`,
      };
    }

    return { ok: false, result: `不支持的页面动作：${action.type}` };
  } catch (err) {
    return {
      ok: false,
      result: err instanceof Error ? err.message : String(err),
    };
  }
}
