import {
  formatTranscriptBlocks,
  parseWebVttOrSrt,
  type TranscriptSegment,
} from '../shared/videoTranscript';

export interface Html5VideoInspection {
  hasVideo: boolean;
  durationSec?: number;
  subtitleLang?: string;
  transcript?: string;
  trackUrl?: string;
}

export async function inspectHtml5VideoOnPage(maxChars = 16000): Promise<Html5VideoInspection> {
  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video'));
  if (videos.length === 0) {
    return { hasVideo: false };
  }

  // Prefer the largest visible video element on screen
  const primaryVideo =
    videos.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    })[0] || videos[0];

  const durationSec =
    Number.isFinite(primaryVideo.duration) && primaryVideo.duration > 0
      ? Math.round(primaryVideo.duration)
      : undefined;

  // 1. Check live browser TextTrack cues already loaded in DOM
  const textTracks = Array.from(primaryVideo.textTracks || []);
  for (const track of textTracks) {
    if (track.kind !== 'subtitles' && track.kind !== 'captions') continue;
    const prevMode = track.mode;
    if (track.mode === 'disabled') {
      track.mode = 'hidden';
      await new Promise((r) => setTimeout(r, 150));
    }
    const cues = track.cues ? Array.from(track.cues) : [];
    if (cues.length > 0) {
      const segs: TranscriptSegment[] = [];
      for (const cue of cues) {
        const vttCue = cue as VTTCue;
        const text = String(vttCue.text || '')
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!text) continue;
        segs.push({
          startSec: Number(vttCue.startTime) || 0,
          endSec: Number(vttCue.endTime) || undefined,
          text,
        });
      }
      if (prevMode === 'disabled') track.mode = 'disabled';
      if (segs.length > 0) {
        return {
          hasVideo: true,
          durationSec,
          subtitleLang: track.language || track.label || '字幕',
          transcript: formatTranscriptBlocks(segs, 22, maxChars),
        };
      }
    }
    if (prevMode === 'disabled') track.mode = 'disabled';
  }

  // 2. Fallback: look for <track kind="subtitles|captions" src="...">
  const trackEl = primaryVideo.querySelector<HTMLTrackElement>(
    'track[kind="subtitles"][src], track[kind="captions"][src], track[src]',
  );
  if (trackEl?.src) {
    try {
      const res = await fetch(trackEl.src, { credentials: 'include' });
      if (res.ok) {
        const raw = await res.text();
        const segs = parseWebVttOrSrt(raw);
        if (segs.length > 0) {
          return {
            hasVideo: true,
            durationSec,
            subtitleLang: trackEl.srclang || trackEl.label || 'VTT',
            transcript: formatTranscriptBlocks(segs, 22, maxChars),
          };
        }
      }
    } catch {
      // fall through to background SW fetch with trackUrl
    }
    return {
      hasVideo: true,
      durationSec,
      subtitleLang: trackEl.srclang || trackEl.label || undefined,
      trackUrl: trackEl.src,
    };
  }

  return { hasVideo: true, durationSec };
}

export function seekVideoOnPage(seconds: number): { ok: boolean; result: string } {
  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video'));
  if (videos.length === 0) {
    return { ok: false, result: '当前页面未检测到可跳转的视频播放器' };
  }
  const primary =
    videos.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    })[0] || videos[0];

  const target = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  primary.currentTime = target;
  primary.scrollIntoView({ behavior: 'smooth', block: 'center' });
  primary.play().catch(() => {});
  return { ok: true, result: `已跳转至视频 ${Math.floor(target)} 秒处` };
}
