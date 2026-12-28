/**
 * Pure helpers for resolving real downloadable file URLs from HTML wrapper pages
 * (such as Moodle /mod/resource/view.php, /mod/fsresource/view.php, OnlyOffice viewers,
 * javascript:downloadFile('...') buttons, TronClass, Blackboard, Chaoxing)
 * and extracting prioritized downloadable links from raw HTML.
 */

export interface ExtractedHtmlLink {
  text: string;
  href: string;
  isFile: boolean;
}

const DIRECT_FILE_EXT_RE =
  /\.(pdf|pptx?|docx?|xlsx?|xls|zip|rar|7z|tar|gz|csv|txt|mp4|mp3|epub|md|png|jpe?g|webp)$/i;

const KNOWN_FILE_EXT_SET = new Set([
  'pdf', 'ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'zip', 'rar', '7z',
  'tar', 'gz', 'csv', 'txt', 'mp4', 'mp3', 'wav', 'm4a', 'epub', 'md',
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'json', 'xml', 'html', 'htm',
]);

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

const DOWNLOAD_URL_HINT_RE =
  /pluginfile\.php|forcedownload=1|\/mod\/resource\/view\.php|\/mod\/fsresource\/view\.php|\/mod\/folder\/view\.php|\/filesystem\/+upload\/|download|attachment|file_download|getfile|export/i;

const DOWNLOAD_TEXT_HINT_RE =
  /下载|附件|课件|讲义|教材|习题|试卷|章节|pdf|ppt|pptx|doc|docx|xls|zip/i;

function getUrlPathname(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return url.split(/[?#]/)[0] || '';
  }
}

export function isLikelyDirectFileUrl(url: string): boolean {
  return DIRECT_FILE_EXT_RE.test(getUrlPathname(url));
}

export function isLikelyDownloadableLink(href: string, label = ''): boolean {
  return (
    isLikelyDirectFileUrl(href) ||
    DOWNLOAD_URL_HINT_RE.test(href) ||
    DOWNLOAD_TEXT_HINT_RE.test(label)
  );
}

function decodeBasicHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function resolveSafeHttpUrl(raw: string, baseUrl: string): string | null {
  const cleaned = decodeBasicHtmlEntities(raw)
    .replace(/\\\//g, '/')
    .trim();
  if (!cleaned || cleaned.startsWith('#') || /^javascript:/i.test(cleaned)) return null;
  try {
    const resolved = baseUrl ? new URL(cleaned, baseUrl).toString() : new URL(cleaned).toString();
    return /^https?:\/\//i.test(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * Extracts real http/https URLs embedded inside `javascript:downloadFile('https://...')`,
 * `onclick="window.open('/filesystem/...')"`, or similar JS handler strings.
 */
export function extractUrlsFromJsString(rawJs: string, baseUrl: string): string[] {
  if (!rawJs) return [];
  const decoded = decodeBasicHtmlEntities(rawJs).replace(/\\\//g, '/');
  const seen = new Set<string>();
  const out: string[] = [];

  const pushIfValid = (candidate: string) => {
    const resolved = resolveSafeHttpUrl(candidate, baseUrl);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  };

  // 1. Quoted http(s) URLs inside JS string literals
  const quotedHttpRe = /['"](https?:\/\/[^'"\s<>]+)['"]/gi;
  let m: RegExpExecArray | null;
  while ((m = quotedHttpRe.exec(decoded))) {
    pushIfValid(m[1]);
  }

  // 2. Quoted relative paths pointing to files / Moodle / filesystem / download routes
  const quotedPathRe =
    /['"](\/[^'"\s<>]*(?:filesystem|pluginfile\.php|upload|download|mod\/(?:fs)?resource|\.(?:pdf|pptx?|docx?|xlsx?|zip|rar|7z|mp4|txt|csv))[^'"\s<>]*)['"]/gi;
  while ((m = quotedPathRe.exec(decoded))) {
    pushIfValid(m[1]);
  }

  // 3. Fallback: unquoted https://... token inside JS
  if (out.length === 0) {
    const bareHttpRe = /(https?:\/\/[^'"\s)<>]+)/gi;
    while ((m = bareHttpRe.exec(decoded))) {
      pushIfValid(m[1]);
    }
  }

  return out;
}

/**
 * Extracts prioritized links (downloadable files & LMS resource links first) from raw HTML,
 * including real file URLs hidden inside `javascript:downloadFile(...)` and `onclick="..."`.
 */
export function extractLinksFromRawHtml(
  html: string,
  baseUrl: string,
  limit = 80,
): ExtractedHtmlLink[] {
  const seen = new Set<string>();
  const out: ExtractedHtmlLink[] = [];

  const addLink = (href: string, label: string, forceFile = false) => {
    if (!href || seen.has(href)) return;
    const cleanLabel = label.replace(/\s+/g, ' ').trim().slice(0, 110);
    if (cleanLabel.length < 2) return;
    seen.add(href);
    out.push({
      text: cleanLabel,
      href,
      isFile: forceFile || isLikelyDownloadableLink(href, cleanLabel),
    });
  };

  // 1. <a> tags (supports standard href, javascript:downloadFile('...') with nested quotes, and onclick handlers)
  const anchorRe = /<a\b([^>]*?)href=(["'])([\s\S]*?)\2([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = anchorRe.exec(html))) {
    const attrs = `${match[1]} ${match[4]}`;
    const rawHref = match[3];
    const innerText = decodeBasicHtmlEntities(match[5].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    const titleAttr = /(?:title|aria-label)=(["'])([\s\S]*?)\1/i.exec(attrs)?.[2];
    const label = innerText || (titleAttr ? decodeBasicHtmlEntities(titleAttr).trim() : '') || rawHref;
    const hasDownloadAttr = /\bdownload\b/i.test(attrs);

    if (/^\s*javascript:/i.test(rawHref)) {
      const jsUrls = extractUrlsFromJsString(rawHref, baseUrl);
      for (const u of jsUrls) {
        addLink(u, label, true);
      }
      continue;
    }

    const resolved = resolveSafeHttpUrl(rawHref, baseUrl);
    if (resolved) {
      addLink(resolved, label, hasDownloadAttr);
    }

    const onclickAttr = /\bonclick=(["'])([\s\S]*?)\1/i.exec(attrs)?.[2];
    if (onclickAttr) {
      for (const u of extractUrlsFromJsString(onclickAttr, baseUrl)) {
        addLink(u, label, true);
      }
    }
  }

  // 2. <button> or other elements with onclick containing file URLs (supports nested single/double quotes)
  const onclickElRe =
    /<(button|div|span|li)\b([^>]*?\bonclick=(["'])([\s\S]*?)\3[^>]*)>([\s\S]*?)<\/\1>/gi;
  while ((match = onclickElRe.exec(html))) {
    const jsUrls = extractUrlsFromJsString(match[4], baseUrl);
    if (jsUrls.length === 0) continue;
    const innerText = decodeBasicHtmlEntities(match[5].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    const titleAttr = /(?:title|aria-label)=(["'])([\s\S]*?)\1/i.exec(match[2])?.[2];
    const label = innerText || (titleAttr ? decodeBasicHtmlEntities(titleAttr).trim() : '') || '下载文件';
    for (const u of jsUrls) {
      addLink(u, label, true);
    }
  }

  out.sort((a, b) => Number(b.isFile) - Number(a.isFile));
  return out.slice(0, limit);
}

/**
 * Given an HTML wrapper page (e.g. Moodle /mod/resource/view.php?id=123 or /mod/fsresource/view.php?id=456
 * with OnlyOffice preview & `javascript:downloadFile('https://.../filesystem//upload/...')`),
 * locates the underlying direct downloadable file URL.
 */
export function extractDirectFileUrlFromWrapperHtml(html: string, baseUrl: string): string | null {
  const candidates: Array<{ url: string; score: number }> = [];

  const pushCandidate = (raw: string, bonus: number) => {
    const resolved = resolveSafeHttpUrl(raw, baseUrl);
    if (!resolved) return;
    // Skip wrapper pages pointing back to themselves
    if (resolved === baseUrl) return;
    let score = bonus;
    if (/\/filesystem\/+upload\//i.test(resolved)) score += 9;
    if (/pluginfile\.php/i.test(resolved)) score += 7;
    if (/forcedownload=1/i.test(resolved)) score += 4;
    if (DIRECT_FILE_EXT_RE.test(resolved)) score += 6;
    if (/download|attachment/i.test(resolved)) score += 2;
    candidates.push({ url: resolved, score });
  };

  // 1. Explicit downloadFile('...') / javascript:downloadFile('...') calls (Moodle mod/fsresource!)
  const downloadFnRe = /downloadFile\s*\(\s*['"]([^'"]+)['"]/gi;
  let m: RegExpExecArray | null;
  while ((m = downloadFnRe.exec(html))) {
    pushCandidate(m[1], 12);
  }

  // 2. OnlyOffice / inline JSON config: "url": "https:\/\/...\/filesystem\/\/upload\/...pdf"
  const jsonFileUrlRe =
    /["'](?:url|fileUrl|downloadUrl|documentUrl)["']\s*:\s*["']((?:https?:\\?\/\\?\/|\/)[^"']+(?:\.(?:pdf|pptx?|docx?|xlsx?|xls|zip|rar|7z|mp4|csv|txt)|pluginfile\.php|filesystem\\?\/+upload)[^"']*)["']/gi;
  while ((m = jsonFileUrlRe.exec(html))) {
    pushCandidate(m[1], 10);
  }

  // 3. <object data="..."> / <embed src="..."> / <iframe src="..."> (Moodle embedded PDF viewer + PDF.js ?file= unwrapping)
  const embedRe = /<(?:object|embed|iframe)\b[^>]*?\b(?:data|src)=["']([^"']+)["']/gi;
  while ((m = embedRe.exec(html))) {
    const rawEmbed = m[1];
    try {
      const embedUrl = new URL(decodeBasicHtmlEntities(rawEmbed), baseUrl);
      const pdfjsFile = embedUrl.searchParams.get('file');
      if (pdfjsFile) {
        pushCandidate(pdfjsFile, 9);
        continue;
      }
    } catch {
      // ignore invalid embed URL
    }
    if (isLikelyDirectFileUrl(rawEmbed) || /pluginfile\.php|filesystem\/+upload|download/i.test(rawEmbed)) {
      pushCandidate(rawEmbed, 6);
    }
  }

  // 4. <meta http-equiv="refresh" content="0;url=...">
  const metaRe = /<meta\b[^>]*http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"';\s]+)/gi;
  while ((m = metaRe.exec(html))) {
    pushCandidate(m[1], 5);
  }

  // 5. Direct anchor / onclick links pointing to pluginfile.php, filesystem/upload, or direct file extensions
  const links = extractLinksFromRawHtml(html, baseUrl, 40);
  for (const l of links) {
    if (
      /pluginfile\.php|\/filesystem\/+upload\//i.test(l.href) ||
      isLikelyDirectFileUrl(l.href)
    ) {
      pushCandidate(l.href, 4);
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].url;
}

export function sanitizeDownloadFilename(name: string, fallback = 'download.bin', maxLen = 116): string {
  let cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/g, '');

  if (!cleaned) return fallback;

  // Preserve known extension when truncating so double-sanitization never chops off `.pdf`
  if (cleaned.length > maxLen) {
    const dot = cleaned.lastIndexOf('.');
    const ext = dot > 0 ? cleaned.slice(dot) : '';
    const extClean = ext.slice(1).toLowerCase();
    if (ext && KNOWN_FILE_EXT_SET.has(extClean) && ext.length <= 8) {
      const stemMax = Math.max(8, maxLen - ext.length);
      const stem = cleaned.slice(0, dot).slice(0, stemMax).replace(/[. ]+$/g, '');
      cleaned = `${stem || 'file'}${ext}`;
    } else {
      cleaned = cleaned.slice(0, maxLen).replace(/[. ]+$/g, '');
    }
  }

  if (!cleaned) return fallback;
  if (WINDOWS_RESERVED_NAME_RE.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned;
}

export function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;
  // RFC 5987 filename*=UTF-8''...
  const extMatch = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\n]+)/i.exec(header);
  if (extMatch?.[1]) {
    try {
      return decodeURIComponent(extMatch[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      return extMatch[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  const basicMatch = /filename\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\n]+))/i.exec(header);
  const raw = basicMatch?.[1] || basicMatch?.[2] || basicMatch?.[3];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw.trim());
  } catch {
    return raw.trim();
  }
}

export function isHashLikeBasename(filename: string): boolean {
  const stem = filename.replace(/\.[^.]+$/, '').trim();
  return /^[0-9a-f]{16,}$/i.test(stem) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(stem);
}

function guessExtensionFromMimeOrUrl(contentType: string | null, url: string): string {
  const pathname = getUrlPathname(url);
  const urlExt = /\.([a-z0-9]{2,5})$/i.exec(pathname)?.[1]?.toLowerCase();
  if (urlExt && KNOWN_FILE_EXT_SET.has(urlExt) && urlExt !== 'html' && urlExt !== 'htm') {
    return `.${urlExt}`;
  }
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('pdf')) return '.pdf';
  if (ct.includes('presentationml') || ct.includes('powerpoint')) return '.pptx';
  if (ct.includes('wordprocessingml')) return '.docx';
  if (ct.includes('msword')) return '.doc';
  if (ct.includes('spreadsheetml')) return '.xlsx';
  if (ct.includes('zip')) return '.zip';
  if (ct.includes('png')) return '.png';
  if (ct.includes('jpeg')) return '.jpg';
  if (ct.includes('mp4')) return '.mp4';
  if (ct.includes('text/plain')) return '.txt';
  return '';
}

/**
 * Picks the cleanest human-readable filename from explicit label, Content-Disposition,
 * Moodle wrapper page title, and URL basename (replacing ugly MD5 hashes automatically).
 */
export function pickReadableFilename(opts: {
  explicitName?: string;
  contentDisposition?: string | null;
  wrapperTitle?: string;
  url: string;
  contentType?: string | null;
}): string {
  const ext = guessExtensionFromMimeOrUrl(opts.contentType ?? null, opts.url);
  const ensureExt = (base: string) => {
    const clean = sanitizeDownloadFilename(base, 'file');
    const tailExt = /\.([a-z0-9]{2,5})$/i.exec(clean)?.[1]?.toLowerCase();
    if ((tailExt && KNOWN_FILE_EXT_SET.has(tailExt)) || !ext) return clean;
    return sanitizeDownloadFilename(`${clean}${ext}`, `file${ext}`);
  };

  if (opts.explicitName?.trim()) {
    return ensureExt(opts.explicitName.trim());
  }

  const cdName = parseContentDispositionFilename(opts.contentDisposition ?? null);
  if (cdName && !isHashLikeBasename(cdName)) {
    return ensureExt(cdName);
  }

  let urlBasename = '';
  try {
    const u = new URL(opts.url);
    const seg = u.pathname.split('/').filter(Boolean).pop() || '';
    urlBasename = decodeURIComponent(seg);
  } catch {
    urlBasename = '';
  }

  if (
    urlBasename &&
    !/^(view|download|index)\.(php|html?|aspx?)$/i.test(urlBasename) &&
    !isHashLikeBasename(urlBasename)
  ) {
    return ensureExt(urlBasename);
  }

  if (opts.wrapperTitle?.trim()) {
    // Strip common LMS title prefixes like "课程：概率论与数理统计: 第三章节 1" -> "第三章节 1"
    const rawTitle = opts.wrapperTitle.trim();
    const tail = rawTitle.includes(':') || rawTitle.includes('：')
      ? rawTitle.split(/[:：]/).pop()?.trim() || rawTitle
      : rawTitle;
    if (tail.length >= 2) {
      return ensureExt(tail);
    }
  }

  if (cdName) return ensureExt(cdName);
  if (urlBasename) return ensureExt(urlBasename);
  return ensureExt(`file_${Date.now().toString(36)}`);
}
