import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import sql from 'highlight.js/lib/languages/sql';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import java from 'highlight.js/lib/languages/java';
import markdownLang from 'highlight.js/lib/languages/markdown';
import type { AppSettings, Conversation } from './types';
import { parseTimestampToSeconds } from './videoTranscript';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('shell', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('css', css);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('java', java);
hljs.registerLanguage('markdown', markdownLang);
hljs.registerLanguage('md', markdownLang);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const renderer = new marked.Renderer();

renderer.code = ({ text, lang }) => {
  const language = (lang || '').trim().toLowerCase();
  let highlighted = escapeHtml(text);
  if (language && hljs.getLanguage(language)) {
    try {
      highlighted = hljs.highlight(text, { language, ignoreIllegals: true }).value;
    } catch {
      highlighted = escapeHtml(text);
    }
  }
  const encoded = encodeURIComponent(text);
  const label = language || 'text';
  return `<div class="ps-code-block"><div class="ps-code-header"><span class="ps-code-lang">${escapeHtml(label)}</span><div class="ps-code-tools"><button type="button" class="ps-code-wrap" title="切换自动换行">换行</button><button type="button" class="ps-code-copy" data-copy="${encoded}">复制</button></div></div><pre><code class="hljs language-${escapeHtml(label)}">${highlighted}</code></pre></div>`;
};

renderer.table = function (token) {
  const headerCells = token.header.map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`).join('');
  const bodyRows = token.rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join('')}</tr>`,
    )
    .join('');

  const stripText = (cell: { text: string }) =>
    cell.text.replace(/\s+/g, ' ').replace(/\t/g, ' ').trim();
  const tsvLines = [
    token.header.map(stripText).join('\t'),
    ...token.rows.map((r) => r.map(stripText).join('\t')),
  ];
  const encodedTsv = encodeURIComponent(tsvLines.join('\n'));
  const colCount = token.header.length;
  const rowCount = token.rows.length;

  return `<div class="ps-table-wrap"><div class="ps-table-header"><span>数据表 · ${rowCount} 行 × ${colCount} 列</span><button type="button" class="ps-table-copy" data-tsv="${encodedTsv}">复制表格</button></div><div class="ps-table-scroll"><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div></div>`;
};

function isSafeHttpOrMailHref(rawHref?: string): string {
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return '#';
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
  return '#';
}

renderer.link = ({ href, title, tokens }) => {
  const inner = marked.Parser.parseInline(tokens);
  const safeHref = isSafeHttpOrMailHref(href);
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${inner}</a>`;
};

marked.setOptions({
  renderer,
  gfm: true,
  breaks: true,
});

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    const html = katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
    return displayMode ? `<div class="ps-math-block">${html}</div>` : `<span class="ps-math-inline">${html}</span>`;
  } catch {
    return escapeHtml(displayMode ? `$$${tex}$$` : `$${tex}$`);
  }
}

/**
 * Extracts LaTeX math segments before Markdown runs so underscores, asterisks,
 * and backslashes inside equations are never mangled by Markdown parsing.
 */
function preprocessMathSegments(source: string): {
  markdown: string;
  mathMap: Map<string, string>;
  nonce: string;
} {
  const mathMap = new Map<string, string>();
  const codePlaceholders = new Map<string, string>();
  const nonce = Math.random().toString(36).slice(2, 10);
  let idx = 0;

  const storeCode = (match: string) => {
    const key = `@@PSCODE_${nonce}_${idx++}@@`;
    codePlaceholders.set(key, match);
    return key;
  };

  const storeMath = (tex: string, displayMode: boolean) => {
    const key = `@@PSMATH_${nonce}_${idx++}@@`;
    mathMap.set(key, renderKatexSafe(tex, displayMode));
    return displayMode ? `\n\n${key}\n\n` : key;
  };

  // 1. Protect fenced code blocks and inline code spans first
  let text = source.replace(/```[\s\S]*?```/g, storeCode);
  text = text.replace(/`[^`\n]+`/g, storeCode);

  // 2. Display math: $$ ... $$ and \[ ... \]
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => storeMath(tex, true));
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_m, tex: string) => storeMath(tex, true));

  // 3. Inline math: \( ... \)
  text = text.replace(/\\\((.+?)\\\)/g, (_m, tex: string) => storeMath(tex, false));

  // 4. Inline math: $...$ (single line, non-empty, not flanked by spaces, avoiding pure currency)
  text = text.replace(/(?<!\\)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$/g, (full, tex: string) => {
    // Skip plain price ranges like "$100" when somehow paired across sentence
    if (/^\d[\d,.]*$/.test(tex.trim()) && tex.trim().length > 4) return full;
    return storeMath(tex, false);
  });

  // 5. Restore protected code spans using callback so $$, $&, $`, $' in code are never interpreted
  for (const [key, raw] of codePlaceholders.entries()) {
    text = text.replaceAll(key, () => raw);
  }

  return { markdown: text, mathMap, nonce };
}

function hydrateDomSafe(
  sanitizedHtml: string,
  mathMap: Map<string, string>,
  nonce: string,
): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitizedHtml;

  // Enforce strict attribute ownership on parsed DOM elements (never regex-patch HTML)
  tpl.content.querySelectorAll('[data-copy]').forEach((el) => {
    if (el.tagName !== 'BUTTON' || !el.classList.contains('ps-code-copy')) {
      el.removeAttribute('data-copy');
    }
  });
  tpl.content.querySelectorAll('[data-tsv]').forEach((el) => {
    if (el.tagName !== 'BUTTON' || !el.classList.contains('ps-table-copy')) {
      el.removeAttribute('data-tsv');
    }
  });

  const mathTokenRe = new RegExp(`(@@PSMATH_${nonce}_\\d+@@)`, 'g');
  const tsTokenRe = /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g;

  // Collect eligible TEXT_NODEs first so DOM mutations during traversal never confuse TreeWalker
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const parentEl = node.parentElement;
    if (!parentEl || !parentEl.closest('pre, code, a, script, style, button')) {
      textNodes.push(node as Text);
    }
    node = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const raw = textNode.nodeValue || '';
    if (!raw) continue;
    const hasMath = mathMap.size > 0 && raw.includes(`@@PSMATH_${nonce}_`);
    const hasTs = /\[\d{1,2}:\d{2}(?::\d{2})?\]/.test(raw);
    if (!hasMath && !hasTs) continue;

    // Unwrap standalone <p>@@PSMATH_...@@</p> for block KaTeX equations
    const trimmed = raw.trim();
    const parent = textNode.parentElement;
    if (
      hasMath &&
      parent &&
      parent.tagName === 'P' &&
      parent.childNodes.length === 1 &&
      mathMap.has(trimmed) &&
      (mathMap.get(trimmed) || '').startsWith('<div class="ps-math-block"')
    ) {
      const mathTpl = document.createElement('template');
      mathTpl.innerHTML = mathMap.get(trimmed) || '';
      parent.replaceWith(mathTpl.content);
      continue;
    }

    const frag = document.createDocumentFragment();
    const mathParts = hasMath ? raw.split(mathTokenRe) : [raw];
    for (const part of mathParts) {
      if (!part) continue;
      if (hasMath && mathMap.has(part)) {
        const mathTpl = document.createElement('template');
        mathTpl.innerHTML = mathMap.get(part) || '';
        frag.appendChild(mathTpl.content);
        continue;
      }
      if (!tsTokenRe.test(part)) {
        frag.appendChild(document.createTextNode(part));
        tsTokenRe.lastIndex = 0;
        continue;
      }
      tsTokenRe.lastIndex = 0;
      let lastIdx = 0;
      let match: RegExpExecArray | null;
      while ((match = tsTokenRe.exec(part)) !== null) {
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(part.slice(lastIdx, match.index)));
        }
        const ts = match[1];
        const sec = Math.floor(parseTimestampToSeconds(ts));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ps-ts-pill';
        btn.dataset.seek = String(sec);
        btn.title = `跳转到视频 ${ts}`;
        btn.textContent = ts;
        frag.appendChild(btn);
        lastIdx = match.index + match[0].length;
      }
      if (lastIdx < part.length) {
        frag.appendChild(document.createTextNode(part.slice(lastIdx)));
      }
    }
    textNode.replaceWith(frag);
  }

  return tpl.innerHTML;
}

function hydrateTextNodesFallback(
  html: string,
  mathMap: Map<string, string>,
  nonce: string,
): string {
  // Quote-aware tag tokenizer for non-DOM Node unit tests: never mutates attribute values!
  const tagTokenRe = /(<(?:[^>"']|"[^"]*"|'[^']*')*>)/g;
  const mathTokenRe = new RegExp(`(@@PSMATH_${nonce}_\\d+@@)`, 'g');
  const parts = html.split(tagTokenRe);
  let skipDepth = 0;

  return parts
    .map((part) => {
      if (!part) return '';
      if (part.startsWith('<')) {
        if (/^<(?:pre|code|a|button|script|style)\b/i.test(part) && !part.endsWith('/>')) {
          skipDepth++;
        } else if (/^<\/(?:pre|code|a|button|script|style)\b/i.test(part)) {
          skipDepth = Math.max(0, skipDepth - 1);
        }
        return part;
      }
      if (skipDepth > 0) return part;

      const mathParts = mathMap.size > 0 ? part.split(mathTokenRe) : [part];
      return mathParts
        .map((seg) => {
          if (mathMap.has(seg)) return mathMap.get(seg) || '';
          return seg.replace(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g, (_m, ts: string) => {
            const sec = Math.floor(parseTimestampToSeconds(ts));
            return `<button type="button" class="ps-ts-pill" data-seek="${sec}" title="跳转到视频 ${ts}">${ts}</button>`;
          });
        })
        .join('');
    })
    .join('');
}

function stripUnsafeHtmlFallback(html: string): string {
  // Used only in non-DOM environments (e.g. Node unit tests); browser always uses DOMPurify and fails closed if missing
  return html
    .replace(/<(script|iframe|object|embed|style|link|meta)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\bhref\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, 'href="#"');
}

export function renderMarkdownSafe(markdown: string): string {
  const { markdown: prepped, mathMap, nonce } = preprocessMathSegments(markdown || '');
  const rawHtml = marked.parse(prepped) as string;

  let sanitized: string;
  if (typeof DOMPurify?.sanitize === 'function') {
    // Sanitize untrusted Markdown HTML BEFORE restoring trusted KaTeX (which uses trust: false)
    // and BEFORE injecting internal timestamp buttons — eliminating global `style` clickjacking!
    sanitized = DOMPurify.sanitize(rawHtml, {
      FORBID_ATTR: ['style'],
      ADD_ATTR: ['target', 'rel', 'data-copy', 'data-tsv'],
    });
  } else if (typeof window === 'undefined') {
    sanitized = stripUnsafeHtmlFallback(rawHtml);
  } else {
    // Fail-closed in browser if DOMPurify is unexpectedly unavailable
    return `<pre>${escapeHtml(markdown || '')}</pre>`;
  }

  // In browser, hydrate strictly via DOM TEXT_NODE traversal (immune to attribute-breakout XSS!)
  if (typeof document !== 'undefined') {
    return hydrateDomSafe(sanitized, mathMap, nonce);
  }

  // Non-DOM Node fallback for unit tests
  sanitized = sanitized.replace(
    /<(?!button\b[^>]*class="ps-code-copy")([a-z0-9-]+)([^>]*?)\sdata-copy="[^"]*"/gi,
    '<$1$2',
  );
  sanitized = sanitized.replace(
    /<(?!button\b[^>]*class="ps-table-copy")([a-z0-9-]+)([^>]*?)\sdata-tsv="[^"]*"/gi,
    '<$1$2',
  );
  return hydrateTextNodesFallback(sanitized, mathMap, nonce);
}

function escapeYamlDoubleQuoted(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

export function exportConversationToMarkdown(
  conversation: Conversation,
  settings: AppSettings,
): string {
  const lines: string[] = [];
  const createdIso = new Date(conversation.createdAt).toISOString();

  if (settings.exportIncludeFrontmatter) {
    lines.push('---');
    lines.push(`title: "${escapeYamlDoubleQuoted(conversation.title)}"`);
    lines.push(`exported_at: "${new Date().toISOString()}"`);
    lines.push(`created_at: "${createdIso}"`);
    if (conversation.pageUrl) {
      lines.push(`source_url: "${escapeYamlDoubleQuoted(conversation.pageUrl)}"`);
    }
    if (conversation.pageTitle) {
      lines.push(`source_title: "${escapeYamlDoubleQuoted(conversation.pageTitle)}"`);
    }
    lines.push('generator: "PrismSide Browser Extension"');
    lines.push('---');
    lines.push('');
  }

  lines.push(`# ${conversation.title}`);
  lines.push('');
  if (conversation.pageUrl) {
    lines.push(`> 来源网页：[${conversation.pageTitle || conversation.pageUrl}](${conversation.pageUrl})`);
    lines.push('');
  }

  for (const msg of conversation.messages) {
    const speaker =
      msg.role === 'user'
        ? settings.exportUserLabel || '用户'
        : `${settings.exportAssistantLabel || 'AI 助手'}${msg.modelName ? ` (${msg.providerName || ''} · ${msg.modelName})` : ''}`;

    lines.push(`## ${speaker}`);
    lines.push('');
    if (msg.attachedPages && msg.attachedPages.length > 0) {
      lines.push(
        `> 引用页面：${msg.attachedPages.map((p) => `[${p.title}](${p.url})`).join(' · ')}`,
      );
      lines.push('');
    }
    if (msg.reasoning) {
      lines.push('<details><summary>深度思考过程</summary>');
      lines.push('');
      lines.push(msg.reasoning.trim());
      lines.push('');
      lines.push('</details>');
      lines.push('');
    }
    lines.push(msg.content.trim());
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}
