import type { VideoPageMeta } from '../shared/types';
import {
  extractJsonAfterMarker,
  formatTranscriptBlocks,
  parseBilibiliSubtitleJson,
  parseBilibiliUrl,
  parseWebVttOrSrt,
  parseYouTubeJson3,
  parseYouTubeVideoId,
  parseYouTubeXml,
  pickPreferredCaptionTrack,
  type TranscriptSegment,
} from '../shared/videoTranscript';

const CACHE_TTL_MS = 5 * 60 * 1000;
const videoCache = new Map<string, { meta: VideoPageMeta; ts: number }>();

function getCached(url: string): VideoPageMeta | null {
  const hit = videoCache.get(url);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    videoCache.delete(url);
    return null;
  }
  return hit.meta;
}

function setCached(url: string, meta: VideoPageMeta): VideoPageMeta {
  videoCache.set(url, { meta, ts: Date.now() });
  if (videoCache.size > 40) {
    const oldestKey = videoCache.keys().next().value;
    if (oldestKey) videoCache.delete(oldestKey);
  }
  return meta;
}

async function fetchBilibiliVideoMeta(url: string, maxChars: number): Promise<VideoPageMeta | null> {
  const parsed = parseBilibiliUrl(url);
  if (!parsed) return null;

  const viewQuery = parsed.bvid
    ? `bvid=${encodeURIComponent(parsed.bvid)}`
    : `aid=${encodeURIComponent(parsed.aid || '')}`;

  try {
    const viewRes = await fetch(`https://api.bilibili.com/x/web-interface/view?${viewQuery}`, {
      credentials: 'include',
    });
    if (!viewRes.ok) {
      return {
        platform: 'bilibili',
        videoId: parsed.bvid || parsed.aid,
        hasTranscript: false,
        note: '未能读取 B站视频元信息',
      };
    }

    const viewJson = await viewRes.json();
    const data = viewJson?.data;
    if (!data) {
      return {
        platform: 'bilibili',
        videoId: parsed.bvid || parsed.aid,
        hasTranscript: false,
        note: '未获取到 B站视频详情',
      };
    }

    const pages = Array.isArray(data.pages) ? data.pages : [];
    const targetPage = pages[parsed.page - 1] || pages[0];
    const cid = targetPage?.cid || data.cid;
    const bvid = data.bvid || parsed.bvid;
    const author = data.owner?.name;
    const durationSec = targetPage?.duration || data.duration;

    if (!cid) {
      return {
        platform: 'bilibili',
        videoId: bvid,
        author,
        durationSec,
        hasTranscript: false,
        note: '未检测到视频分P CID',
      };
    }

    // Try wbi player endpoint first (supports AI subtitles for logged-in users), then legacy v2
    const endpoints = [
      `https://api.bilibili.com/x/player/wbi/v2?bvid=${encodeURIComponent(bvid)}&cid=${cid}`,
      `https://api.bilibili.com/x/player/v2?bvid=${encodeURIComponent(bvid)}&cid=${cid}`,
    ];

    let subtitles: Array<{ lan: string; lan_doc?: string; subtitle_url: string }> = [];
    for (const ep of endpoints) {
      try {
        const pRes = await fetch(ep, { credentials: 'include' });
        if (!pRes.ok) continue;
        const pJson = await pRes.json();
        const list = pJson?.data?.subtitle?.subtitles;
        if (Array.isArray(list) && list.length > 0) {
          subtitles = list.filter((s: any) => Boolean(s?.subtitle_url));
          if (subtitles.length > 0) break;
        }
      } catch {
        // try fallback
      }
    }

    if (subtitles.length === 0) {
      return {
        platform: 'bilibili',
        videoId: bvid,
        author,
        durationSec,
        hasTranscript: false,
        note: '该 B站视频暂无字幕（部分视频需登录 B站账号后才返回 AI 字幕）',
      };
    }

    const picked = pickPreferredCaptionTrack(
      subtitles.map((s) => ({
        lang: s.lan || 'zh',
        isAuto: /^ai-/i.test(s.lan || ''),
        raw: s,
      })),
    );
    if (!picked) {
      return {
        platform: 'bilibili',
        videoId: bvid,
        author,
        durationSec,
        hasTranscript: false,
      };
    }

    const rawUrl = picked.raw.subtitle_url;
    const subUrl = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    const subRes = await fetch(subUrl);
    if (!subRes.ok) {
      return {
        platform: 'bilibili',
        videoId: bvid,
        author,
        durationSec,
        hasTranscript: false,
        note: '字幕文件拉取失败',
      };
    }
    const subJson = await subRes.json();
    const segments = parseBilibiliSubtitleJson(subJson);
    const transcript = formatTranscriptBlocks(segments, 22, maxChars);

    return {
      platform: 'bilibili',
      videoId: bvid,
      author,
      durationSec,
      subtitleLang: picked.raw.lan_doc || picked.lang,
      hasTranscript: transcript.length > 0,
      transcript: transcript || undefined,
    };
  } catch {
    return {
      platform: 'bilibili',
      videoId: parsed.bvid || parsed.aid,
      hasTranscript: false,
      note: '获取 B站字幕时网络异常',
    };
  }
}

async function fetchYouTubeVideoMeta(url: string, maxChars: number): Promise<VideoPageMeta | null> {
  const videoId = parseYouTubeVideoId(url);
  if (!videoId) return null;

  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      credentials: 'include',
    });
    if (!watchRes.ok) {
      return {
        platform: 'youtube',
        videoId,
        hasTranscript: false,
        note: '无法读取 YouTube 页面信息',
      };
    }

    const html = await watchRes.text();
    const player =
      extractJsonAfterMarker(html, 'var ytInitialPlayerResponse =') ||
      extractJsonAfterMarker(html, 'ytInitialPlayerResponse =');

    const details = player?.videoDetails;
    const author = details?.author;
    const durationSec = details?.lengthSeconds ? Number(details.lengthSeconds) : undefined;
    const captionTracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;

    if (!Array.isArray(captionTracks) || captionTracks.length === 0) {
      return {
        platform: 'youtube',
        videoId,
        author,
        durationSec,
        hasTranscript: false,
        note: '该 YouTube 视频未提供 CC 或自动字幕',
      };
    }

    const picked = pickPreferredCaptionTrack(
      captionTracks
        .filter((t: any) => typeof t?.baseUrl === 'string' && t.baseUrl)
        .map((t: any) => ({
          lang: String(t.languageCode || 'en'),
          isAuto: t.kind === 'asr',
          raw: t,
        })),
    );

    if (!picked) {
      return {
        platform: 'youtube',
        videoId,
        author,
        durationSec,
        hasTranscript: false,
      };
    }

    const rawBaseUrl: string = picked.raw.baseUrl;
    const baseUrl = rawBaseUrl.startsWith('/') ? `https://www.youtube.com${rawBaseUrl}` : rawBaseUrl;
    const json3Url = baseUrl.includes('fmt=')
      ? baseUrl.replace(/fmt=[^&]+/, 'fmt=json3')
      : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}fmt=json3`;

    let segments: TranscriptSegment[] = [];
    try {
      const capRes = await fetch(json3Url, { credentials: 'include' });
      if (capRes.ok) {
        const text = await capRes.text();
        if (text.trim().startsWith('{')) {
          segments = parseYouTubeJson3(JSON.parse(text));
        } else if (text.includes('<text')) {
          segments = parseYouTubeXml(text);
        }
      }
    } catch {
      // fallback to raw xml baseUrl below
    }

    if (segments.length === 0) {
      try {
        const xmlRes = await fetch(baseUrl, { credentials: 'include' });
        if (xmlRes.ok) {
          segments = parseYouTubeXml(await xmlRes.text());
        }
      } catch {
        // ignore
      }
    }

    const transcript = formatTranscriptBlocks(segments, 22, maxChars);
    const langName =
      picked.raw.name?.simpleText ||
      picked.raw.name?.runs?.[0]?.text ||
      picked.lang;

    return {
      platform: 'youtube',
      videoId,
      author,
      durationSec,
      subtitleLang: langName,
      hasTranscript: transcript.length > 0,
      transcript: transcript || undefined,
      note: transcript ? undefined : '字幕轨为空，无法提取台词',
    };
  } catch {
    return {
      platform: 'youtube',
      videoId,
      hasTranscript: false,
      note: '获取 YouTube 字幕时网络异常',
    };
  }
}

export async function extractVideoMetaForTab(
  tabId: number,
  url: string,
  maxChars = 16000,
): Promise<VideoPageMeta | undefined> {
  if (!/^https?:\/\//i.test(url)) return undefined;

  const cached = getCached(url);
  if (cached) return cached;

  if (parseBilibiliUrl(url)) {
    const meta = await fetchBilibiliVideoMeta(url, maxChars);
    return meta?.hasTranscript ? setCached(url, meta) : meta ?? undefined;
  }

  if (parseYouTubeVideoId(url)) {
    const meta = await fetchYouTubeVideoMeta(url, maxChars);
    return meta?.hasTranscript ? setCached(url, meta) : meta ?? undefined;
  }

  // Generic HTML5 <video> page fallback via content script
  try {
    const resp = await chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_HTML5_VIDEO_TRACKS' });
    const data = resp?.ok ? resp.data : null;
    if (!data?.hasVideo) return undefined;

    let transcript: string | undefined = data.transcript;
    if (!transcript && data.trackUrl) {
      try {
        const tabOrigin = new URL(url).origin;
        const trackParsed = new URL(data.trackUrl, url);
        if (trackParsed.protocol === 'http:' || trackParsed.protocol === 'https:') {
          const sameOrigin = trackParsed.origin === tabOrigin;
          const host = trackParsed.hostname.toLowerCase();
          const isPrivateHost =
            host === 'localhost' ||
            host === '0.0.0.0' ||
            host === '[::1]' ||
            host === '::1' ||
            /^127\./.test(host) ||
            /^10\./.test(host) ||
            /^192\.168\./.test(host) ||
            /^169\.254\./.test(host) ||
            /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
            host.endsWith('.local') ||
            host.endsWith('.internal');
          // Prevent untrusted websites from abusing <track src> to read intranet endpoints or send cross-origin cookies
          if (sameOrigin || !isPrivateHost) {
            const ac = new AbortController();
            const timer = setTimeout(() => ac.abort(), 10_000);
            try {
              const tRes = await fetch(trackParsed.toString(), {
                credentials: sameOrigin ? 'include' : 'omit',
                signal: ac.signal,
              });
              if (tRes.ok) {
                const len = Number(tRes.headers.get('content-length') || '0');
                const ct = (tRes.headers.get('content-type') || '').toLowerCase();
                if ((!len || len <= 2 * 1024 * 1024) && !/^(image|video|audio|application\/octet-stream)/i.test(ct)) {
                  const text = (await tRes.text()).slice(0, 500_000);
                  const segs = parseWebVttOrSrt(text);
                  transcript = formatTranscriptBlocks(segs, 22, maxChars) || undefined;
                } else {
                  await tRes.body?.cancel().catch(() => {});
                }
              } else {
                await tRes.body?.cancel().catch(() => {});
              }
            } finally {
              clearTimeout(timer);
            }
          }
        }
      } catch {
        // ignore CORS/network error
      }
    }

    const meta: VideoPageMeta = {
      platform: 'html5',
      durationSec: data.durationSec,
      subtitleLang: data.subtitleLang,
      hasTranscript: Boolean(transcript),
      transcript,
      note: transcript ? undefined : '检测到网页视频播放器，但未发现内置字幕轨',
    };
    return meta.hasTranscript ? setCached(url, meta) : meta;
  } catch {
    return undefined;
  }
}
