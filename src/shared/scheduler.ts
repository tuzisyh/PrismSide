import type { ScheduledTask } from './types';

export const ALARM_PREFIX = 'prismside_task:';

export function getAlarmNameForTask(taskId: string): string {
  return `${ALARM_PREFIX}${taskId}`;
}

export function getTaskIdFromAlarm(alarmName: string): string | null {
  return alarmName.startsWith(ALARM_PREFIX) ? alarmName.slice(ALARM_PREFIX.length) : null;
}

function parseTimeOfDay(timeStr?: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '09:00').trim());
  if (!m) return { hour: 9, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(m[1])));
  const minute = Math.max(0, Math.min(59, Number(m[2])));
  return { hour, minute };
}

/**
 * Computes the next firing epoch timestamp (ms) for a scheduled task.
 */
export function computeNextRunAt(task: ScheduledTask, nowMs = Date.now()): number | null {
  if (!task.enabled) return null;

  if (task.scheduleType === 'interval') {
    const mins = Math.max(1, Math.round(task.intervalMinutes || 60));
    return nowMs + mins * 60_000;
  }

  if (task.scheduleType === 'once') {
    if (typeof task.onceAt === 'number' && task.onceAt > nowMs) {
      return task.onceAt;
    }
    const { hour, minute } = parseTimeOfDay(task.timeOfDay);
    const d = new Date(nowMs);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= nowMs) {
      d.setDate(d.getDate() + 1);
    }
    return d.getTime();
  }

  if (task.scheduleType === 'daily') {
    const { hour, minute } = parseTimeOfDay(task.timeOfDay);
    const d = new Date(nowMs);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= nowMs) {
      d.setDate(d.getDate() + 1);
    }
    return d.getTime();
  }

  if (task.scheduleType === 'weekly') {
    const days = task.weekdays && task.weekdays.length > 0 ? task.weekdays : [1];
    const { hour, minute } = parseTimeOfDay(task.timeOfDay);
    for (let offset = 0; offset <= 7; offset++) {
      const d = new Date(nowMs);
      d.setDate(d.getDate() + offset);
      d.setHours(hour, minute, 0, 0);
      if (days.includes(d.getDay()) && d.getTime() > nowMs) {
        return d.getTime();
      }
    }
  }

  return null;
}

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

export function formatScheduleLabel(task: ScheduledTask): string {
  if (task.scheduleType === 'interval') {
    const mins = Math.max(1, Math.round(task.intervalMinutes || 60));
    if (mins % 60 === 0) return `每 ${mins / 60} 小时`;
    return `每 ${mins} 分钟`;
  }
  const time = task.timeOfDay || '09:00';
  if (task.scheduleType === 'daily') return `每天 ${time}`;
  if (task.scheduleType === 'weekly') {
    const days = (task.weekdays && task.weekdays.length > 0 ? task.weekdays : [1])
      .map((d) => WEEKDAY_NAMES[d] || '')
      .filter(Boolean)
      .join('、');
    return `每周${days} ${time}`;
  }
  if (task.onceAt) {
    const d = new Date(task.onceAt);
    return `单次 ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return `单次 ${time}`;
}

/**
 * Pure-JS HTML-to-clean-text extractor for silent background Service Worker fetches (no DOM required).
 */
export function extractTextFromRawHtml(html: string, maxChars = 12000): { title: string; text: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const decodeEntities = (s: string) =>
    s
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");

  const title = decodeEntities((titleMatch?.[1] || '').replace(/\s+/g, ' ').trim());

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(?:nav|footer|header|aside)\b[\s\S]*?<\/(?:nav|footer|header|aside)>/gi, ' ')
    .replace(/<(?:p|div|li|br|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = decodeEntities(cleaned)
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l.length >= 2);

  const deduped: string[] = [];
  for (const line of lines) {
    if (line === deduped[deduped.length - 1]) continue;
    deduped.push(line);
  }

  return {
    title,
    text: deduped.join('\n').slice(0, maxChars),
  };
}

export const SCHEDULE_STARTER_TEMPLATES: Array<
  Pick<ScheduledTask, 'name' | 'urls' | 'prompt' | 'mode' | 'scheduleType' | 'intervalMinutes' | 'timeOfDay' | 'weekdays'>
> = [
  {
    name: '每日资讯早报',
    urls: ['https://news.ycombinator.com'],
    prompt: '请提炼该页面今天最值得关注的 5 条科技/AI 热点，每条给出中文标题、核心看点与简短点评。',
    mode: 'fetch_summary',
    scheduleType: 'daily',
    timeOfDay: '09:00',
  },
  {
    name: '网页更新定时巡检',
    urls: [],
    prompt: '请检查目标网页的最新动态、公告、价格或版本更新，提炼关键变化并输出简要巡检报告。',
    mode: 'open_tab_summary',
    scheduleType: 'interval',
    intervalMinutes: 120,
  },
  {
    name: '每周复盘与学习提醒',
    urls: [],
    prompt: '请为我生成一份本周高效复盘清单（含本周收获、下周 3 个核心目标与 1 条精炼方法论建议）。',
    mode: 'fetch_summary',
    scheduleType: 'weekly',
    timeOfDay: '20:00',
    weekdays: [0],
  },
];
