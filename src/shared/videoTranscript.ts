export interface TranscriptSegment {
  startSec: number;
  endSec?: number;
  text: string;
}

export interface VideoTranscriptResult {
  platform: 'youtube' | 'bilibili' | 'html5';
  videoId?: string;
  title?: string;
  author?: string;
  durationSec?: number;
  language?: string;
  segments: TranscriptSegment[];
  formatted: string;
  note?: string;
}

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function parseTimestampToSeconds(ts: string): number {
  const parts = ts
    .trim()
    .split(':')
    .map((p) => parseFloat(p.replace(',', '.')));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export function decodeBasicEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

export function parseBilibiliUrl(url: string): { bvid?: string; aid?: string; page: number } | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)bilibili\.com$/i.test(u.hostname)) return null;
    const bvMatch = /\/video\/(BV[0-9A-Za-z]+)/i.exec(u.pathname);
    const avMatch = /\/video\/av(\d+)/i.exec(u.pathname);
    if (!bvMatch && !avMatch) return null;
    const p = Math.max(1, parseInt(u.searchParams.get('p') || '1', 10) || 1);
    return {
      bvid: bvMatch?.[1],
      aid: avMatch?.[1],
      page: p,
    };
  } catch {
    return null;
  }
}

export function parseYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)(youtube\.com|youtu\.be)$/i.test(u.hostname)) return null;
    if (/youtu\.be$/i.test(u.hostname)) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return id || null;
    }
    const v = u.searchParams.get('v');
    if (v) return v;
    const shorts = /\/(shorts|embed|live)\/([0-9A-Za-z_-]{6,})/.exec(u.pathname);
    return shorts?.[2] || null;
  } catch {
    return null;
  }
}

export function parseBilibiliSubtitleJson(json: any): TranscriptSegment[] {
  const body = Array.isArray(json?.body) ? json.body : [];
  const segs: TranscriptSegment[] = [];
  for (const item of body) {
    const text = String(item?.content || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    segs.push({
      startSec: Number(item?.from) || 0,
      endSec: typeof item?.to === 'number' ? item.to : undefined,
      text,
    });
  }
  return segs;
}

export function parseYouTubeJson3(json: any): TranscriptSegment[] {
  const events = Array.isArray(json?.events) ? json.events : [];
  const segs: TranscriptSegment[] = [];
  for (const ev of events) {
    if (!Array.isArray(ev?.segs)) continue;
    const text = ev.segs
      .map((s: any) => String(s?.utf8 || ''))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const startSec = (Number(ev.tStartMs) || 0) / 1000;
    const endSec = ev.dDurationMs ? startSec + Number(ev.dDurationMs) / 1000 : undefined;
    segs.push({ startSec, endSec, text });
  }
  return segs;
}

export function parseYouTubeXml(xml: string): TranscriptSegment[] {
  const segs: TranscriptSegment[] = [];
  const re = /<text\s+[^>]*start="([^"]+)"(?:[^>]*dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const startSec = parseFloat(m[1]) || 0;
    const dur = m[2] ? parseFloat(m[2]) : undefined;
    const text = decodeBasicEntities(m[3].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    segs.push({
      startSec,
      endSec: typeof dur === 'number' && !Number.isNaN(dur) ? startSec + dur : undefined,
      text,
    });
  }
  return segs;
}

export function parseWebVttOrSrt(raw: string): TranscriptSegment[] {
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const blocks = cleaned.split(/\n{2,}/);
  const segs: TranscriptSegment[] = [];
  const timeRe = /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    const timeIdx = lines.findIndex((l) => timeRe.test(l));
    if (timeIdx === -1) continue;
    const match = timeRe.exec(lines[timeIdx]);
    if (!match) continue;

    const text = decodeBasicEntities(
      lines
        .slice(timeIdx + 1)
        .join(' ')
        .replace(/<[^>]+>/g, ''),
    )
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    segs.push({
      startSec: parseTimestampToSeconds(match[1]),
      endSec: parseTimestampToSeconds(match[2]),
      text,
    });
  }
  return segs;
}

/**
 * Merges granular caption cues into compact, readable timestamped blocks (~20s windows)
 * so long videos fit comfortably within LLM context windows while keeping accurate timestamps.
 */
export function formatTranscriptBlocks(
  segments: TranscriptSegment[],
  windowSec = 22,
  maxChars = 16000,
): string {
  if (segments.length === 0) return '';
  const blocks: string[] = [];
  let bucketStart = segments[0].startSec;
  let bucketTexts: string[] = [];

  const flush = () => {
    if (bucketTexts.length === 0) return;
    blocks.push(`[${formatTimestamp(bucketStart)}] ${bucketTexts.join(' ')}`);
    bucketTexts = [];
  };

  for (const seg of segments) {
    if (bucketTexts.length > 0 && seg.startSec - bucketStart >= windowSec) {
      flush();
      bucketStart = seg.startSec;
    }
    const prev = bucketTexts[bucketTexts.length - 1];
    if (seg.text && seg.text !== prev) {
      bucketTexts.push(seg.text);
    }
  }
  flush();

  const joined = blocks.join('\n');
  if (joined.length <= maxChars) return joined;

  // Evenly sample head, middle, and tail if transcript exceeds maxChars so the whole video arc is preserved
  const headLen = Math.floor(maxChars * 0.55);
  const tailLen = Math.floor(maxChars * 0.38);
  return `${joined.slice(0, headLen)}\n\n…（中间部分字幕已按字数上限压缩）…\n\n${joined.slice(-tailLen)}`;
}

/**
 * Safely extracts a JSON object assigned to `ytInitialPlayerResponse = {...}` from YouTube HTML.
 */
export function extractJsonAfterMarker(source: string, marker: string): any | null {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;
  const start = source.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function pickPreferredCaptionTrack<T extends { lang: string; isAuto?: boolean }>(
  tracks: T[],
): T | null {
  if (tracks.length === 0) return null;
  const score = (t: T): number => {
    const l = t.lang.toLowerCase();
    let s = 0;
    if (/^(zh-hans|zh-cn|zh)$/.test(l)) s += 100;
    else if (l.startsWith('ai-zh') || l.startsWith('zh')) s += 85;
    else if (l.startsWith('en')) s += 50;
    else s += 20;
    if (!t.isAuto) s += 8;
    return s;
  };
  return [...tracks].sort((a, b) => score(b) - score(a))[0] || null;
}
