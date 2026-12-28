import { extractUrlsFromJsString } from '../shared/downloadResolver';
import type { PageContext } from '../shared/types';

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'CANVAS',
  'IFRAME',
  'TEMPLATE',
  'HEAD',
  'META',
  'LINK',
  'AUDIO',
  'VIDEO',
]);

const NOISE_SELECTORS = [
  '#prismside-shadow-host',
  'nav',
  'footer',
  'aside',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
  '[aria-hidden="true"]',
  '.advertisement',
  '.ad-banner',
  '.cookie-banner',
];

function isVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return true;
  if (el.hidden) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  return true;
}

function getFaviconUrl(): string | undefined {
  const iconLink = document.querySelector<HTMLLinkElement>(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]',
  );
  if (iconLink?.href) return iconLink.href;
  try {
    return `${window.location.origin}/favicon.ico`;
  } catch {
    return undefined;
  }
}

export function extractTablesAsMarkdown(root: ParentNode = document, maxTables = 6): string[] {
  const tables = Array.from(root.querySelectorAll('table'));
  const results: string[] = [];

  for (const table of tables) {
    if (results.length >= maxTables) break;
    if (table.closest('#prismside-shadow-host')) continue;
    const rows = Array.from(table.querySelectorAll('tr'))
      .map((tr) =>
        Array.from(tr.querySelectorAll('th, td'))
          .map((cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'))
          .slice(0, 12),
      )
      .filter((r) => r.some((c) => c.length > 0));

    if (rows.length < 2) continue;
    const colCount = Math.max(...rows.map((r) => r.length));
    if (colCount < 2) continue;

    const padRow = (r: string[]) => {
      const padded = [...r];
      while (padded.length < colCount) padded.push('');
      return `| ${padded.join(' | ')} |`;
    };

    const mdLines = [
      padRow(rows[0]),
      `| ${Array(colCount).fill('---').join(' | ')} |`,
      ...rows.slice(1, 35).map(padRow),
    ];
    results.push(mdLines.join('\n'));
  }

  return results;
}

export function extractMeaningfulLinks(
  root: ParentNode = document,
  maxLinks = 60,
): Array<{ text: string; href: string }> {
  const seen = new Set<string>();
  const links: Array<{ text: string; href: string }> = [];
  const ownerDoc = root instanceof Document ? root : (root as Node).ownerDocument;
  const baseUrl = ownerDoc?.baseURI || window.location.href;

  for (const a of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href], [onclick]'))) {
    if (links.length >= maxLinks) break;
    if (a.closest('#prismside-shadow-host')) continue;
    const rawText = (a.textContent || '').replace(/\s+/g, ' ').trim();
    const fallbackLabel = (a.getAttribute('aria-label') || a.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
    const text = rawText.length >= 2 ? rawText : fallbackLabel || rawText;
    if (text.length < 2 || text.length > 140) continue;

    const rawHrefAttr = a.getAttribute('href') || '';
    let resolvedHref = '';
    if (/^\s*javascript:/i.test(rawHrefAttr)) {
      resolvedHref = extractUrlsFromJsString(rawHrefAttr, baseUrl)[0] || '';
    } else if (a.tagName === 'A' && (a as HTMLAnchorElement).href && /^https?:\/\//i.test((a as HTMLAnchorElement).href)) {
      resolvedHref = (a as HTMLAnchorElement).href;
    }
    if (!resolvedHref) {
      const onclickAttr = a.getAttribute('onclick') || '';
      if (onclickAttr) {
        resolvedHref = extractUrlsFromJsString(onclickAttr, baseUrl)[0] || '';
      }
    }

    if (!resolvedHref || !/^https?:\/\//i.test(resolvedHref) || seen.has(resolvedHref)) continue;
    seen.add(resolvedHref);
    links.push({ text, href: resolvedHref });
  }

  return links;
}

function selectMainContainer(): Element {
  const preferredSelectors = [
    'article',
    'main',
    '[role="main"]',
    '.markdown-body',
    '.article-content',
    '.post-content',
    '#article',
    '#content',
    '#main-content',
  ];

  let best: Element | null = null;
  let bestLen = 0;

  for (const sel of preferredSelectors) {
    const candidates = document.querySelectorAll(sel);
    for (const el of Array.from(candidates)) {
      if (el.closest('#prismside-shadow-host')) continue;
      const len = (el.textContent || '').trim().length;
      if (len > bestLen && len > 250) {
        best = el;
        bestLen = len;
      }
    }
  }

  return best || document.body || document.documentElement;
}

function collectCleanText(root: Element, maxChars: number): string {
  // Tag visually hidden elements on live DOM briefly before cloning so hidden prompt-injection text is never extracted
  const hiddenMarked: Element[] = [];
  try {
    const candidates = root.querySelectorAll('[hidden], [style*="display"], [style*="visibility"], [style*="opacity"]');
    for (const el of Array.from(candidates)) {
      if (!isVisible(el)) {
        el.setAttribute('data-ps-hidden-skip', '1');
        hiddenMarked.push(el);
      }
    }
  } catch {
    // ignore style read errors
  }

  const clone = root.cloneNode(true) as Element;
  for (const el of hiddenMarked) {
    el.removeAttribute('data-ps-hidden-skip');
  }

  // Strip noise and visually hidden elements from clone without mutating live DOM
  clone.querySelectorAll('[data-ps-hidden-skip="1"], [hidden]').forEach((el) => el.remove());
  for (const sel of NOISE_SELECTORS) {
    clone.querySelectorAll(sel).forEach((el) => el.remove());
  }
  clone.querySelectorAll('script, style, noscript, svg, iframe, template').forEach((el) => el.remove());

  const blocks: string[] = [];
  const blockTags = new Set([
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'BLOCKQUOTE',
    'PRE',
    'TR',
    'DT',
    'DD',
  ]);

  const walk = (node: Node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (SKIP_TAGS.has(el.tagName)) return;

      if (el.tagName === 'PRE') {
        const codeText = (el.textContent || '').trim();
        if (codeText) {
          blocks.push('```\n' + codeText.slice(0, 3000) + '\n```');
        }
        return;
      }

      if (/^H[1-6]$/.test(el.tagName)) {
        const level = Number(el.tagName[1]);
        const headingText = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (headingText) {
          blocks.push(`${'#'.repeat(Math.min(level, 4))} ${headingText}`);
        }
        return;
      }

      if (blockTags.has(el.tagName) && !el.querySelector('p, h1, h2, h3, pre, ul, ol, table')) {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) {
          blocks.push(el.tagName === 'LI' ? `- ${t}` : t);
        }
        return;
      }
    }

    if (node.childNodes.length > 0) {
      node.childNodes.forEach(walk);
    } else if (node.nodeType === Node.TEXT_NODE) {
      const parentTag = node.parentElement?.tagName;
      if (parentTag && SKIP_TAGS.has(parentTag)) return;
      const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length >= 20) {
        blocks.push(t);
      }
    }
  };

  walk(clone);

  let combined = blocks.join('\n\n');
  if (combined.length < 180) {
    // Fallback to direct textContent for apps with non-semantic div trees
    combined = (clone.textContent || '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // Deduplicate consecutive identical lines
  const lines = combined.split('\n');
  const deduped: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && trimmed === deduped[deduped.length - 1]) continue;
    deduped.push(line);
  }

  return deduped.join('\n').trim().slice(0, maxChars);
}

export function extractPageContext(maxChars = 16000): PageContext {
  const mainContainer = selectMainContainer();
  const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
    .filter((el) => !el.closest('#prismside-shadow-host') && isVisible(el))
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((h) => h.length > 1 && h.length < 140)
    .slice(0, 24);

  const metaDesc =
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ||
    document.querySelector<HTMLMetaElement>('meta[property="og:description"]')?.content ||
    undefined;

  const selectedText = window.getSelection()?.toString().trim() || undefined;
  const text = collectCleanText(mainContainer, maxChars);
  const tables = extractTablesAsMarkdown(mainContainer, 4);

  return {
    url: window.location.href,
    title: document.title || window.location.hostname,
    favicon: getFaviconUrl(),
    description: metaDesc,
    text,
    headings,
    selectedText,
    tables: tables.length > 0 ? tables : undefined,
    extractedAt: Date.now(),
    charCount: text.length,
  };
}
