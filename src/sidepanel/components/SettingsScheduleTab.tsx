import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Pencil,
  Play,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  computeNextRunAt,
  formatScheduleLabel,
  SCHEDULE_STARTER_TEMPLATES,
} from '../../shared/scheduler';
import type { PromptSkill, ScheduledTask, ScheduleFrequency } from '../../shared/types';

interface SettingsScheduleTabProps {
  tasks: ScheduledTask[];
  skills: PromptSkill[];
  activePageUrl?: string;
  createTrigger: number;
  onUpdateTasks: (tasks: ScheduledTask[]) => void;
  onRunTaskNow: (taskId: string) => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
  onNotify: (msg: string) => void;
}

const WEEKDAYS = [
  { val: 1, label: '一' },
  { val: 2, label: '二' },
  { val: 3, label: '三' },
  { val: 4, label: '四' },
  { val: 5, label: '五' },
  { val: 6, label: '六' },
  { val: 0, label: '日' },
];

function formatShortTime(ts?: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return sameDay ? `今天 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

export const SettingsScheduleTab: React.FC<SettingsScheduleTabProps> = ({
  tasks,
  skills,
  activePageUrl,
  createTrigger,
  onUpdateTasks,
  onRunTaskNow,
  onOpenConversation,
  onNotify,
}) => {
  const [editing, setEditing] = useState<ScheduledTask | null>(null);
  const [editingIsExisting, setEditingIsExisting] = useState(false);
  const [urlsDraft, setUrlsDraft] = useState('');
  const [intervalDraft, setIntervalDraft] = useState('60');
  const [runningId, setRunningId] = useState<string | null>(null);

  const openEditor = (base?: Partial<ScheduledTask>, isExisting = false) => {
    const draft: ScheduledTask = {
      ...base,
      id: base?.id || `sched_${Date.now().toString(36)}`,
      name: base?.name || '',
      enabled: base?.enabled ?? true,
      urls: base?.urls || [],
      prompt: base?.prompt || '',
      skillId: base?.skillId,
      mode: base?.mode || 'fetch_summary',
      scheduleType: base?.scheduleType || 'daily',
      intervalMinutes: base?.intervalMinutes || 60,
      timeOfDay: base?.timeOfDay || '09:00',
      weekdays: base?.weekdays && base.weekdays.length > 0 ? base.weekdays : [1, 3, 5],
      onceAt: base?.onceAt,
      notifyOnComplete: base?.notifyOnComplete ?? true,
      createdAt: base?.createdAt || Date.now(),
    };
    setEditingIsExisting(isExisting);
    setUrlsDraft(draft.urls.join('\n'));
    setIntervalDraft(String(draft.intervalMinutes || 60));
    setEditing(draft);
  };

  useEffect(() => {
    if (createTrigger > 0) {
      openEditor();
    }
  }, [createTrigger]);

  const handleSave = () => {
    if (!editing || !editing.name.trim() || !editing.prompt.trim()) {
      onNotify('请填写任务名称和执行指令');
      return;
    }
    const rawLines = urlsDraft
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter(Boolean);
    const cleanUrls: string[] = [];
    const invalidLines: string[] = [];
    for (const line of rawLines) {
      const candidate = /^https?:\/\//i.test(line)
        ? line
        : /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(line)
          ? `https://${line}`
          : '';
      if (candidate) {
        try {
          cleanUrls.push(new URL(candidate).toString());
          continue;
        } catch {
          // fall through to invalid
        }
      }
      invalidLines.push(line);
    }

    const parsedInterval = Number(intervalDraft);
    const safeInterval =
      Number.isFinite(parsedInterval) && parsedInterval >= 1
        ? Math.min(10080, Math.round(parsedInterval))
        : editing.intervalMinutes || 60;

    // Merge against latest task entry so concurrent run results/report links are never overwritten
    const latestExisting = tasks.find((t) => t.id === editing.id);
    if (editingIsExisting && !latestExisting) {
      setEditing(null);
      onNotify('该任务已被删除，取消保存');
      return;
    }

    const finalized: ScheduledTask = {
      ...(latestExisting || {}),
      ...editing,
      lastRunAt: latestExisting?.lastRunAt ?? editing.lastRunAt,
      lastStatus: latestExisting?.lastStatus ?? editing.lastStatus,
      lastSummary: latestExisting?.lastSummary ?? editing.lastSummary,
      lastError: latestExisting?.lastError ?? editing.lastError,
      lastConversationId: latestExisting?.lastConversationId ?? editing.lastConversationId,
      name: editing.name.trim(),
      prompt: editing.prompt.trim(),
      intervalMinutes: safeInterval,
      urls: cleanUrls,
    };
    finalized.nextRunAt = computeNextRunAt(finalized) ?? undefined;

    const next = latestExisting
      ? tasks.map((t) => (t.id === finalized.id ? finalized : t))
      : [finalized, ...tasks];
    onUpdateTasks(next);
    setEditing(null);
    onNotify(
      invalidLines.length > 0
        ? `已保存「${finalized.name}」（已忽略 ${invalidLines.length} 条无效网址）`
        : `已保存「${finalized.name}」`,
    );
  };

  const handleToggleEnabled = (task: ScheduledTask) => {
    const toggled: ScheduledTask = { ...task, enabled: !task.enabled };
    toggled.nextRunAt = computeNextRunAt(toggled) ?? undefined;
    onUpdateTasks(tasks.map((t) => (t.id === task.id ? toggled : t)));
  };

  const handleRunNow = async (task: ScheduledTask) => {
    setRunningId(task.id);
    try {
      await onRunTaskNow(task.id);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <>
      {editing && (
        <div className="card" style={{ borderColor: 'var(--accent)', gap: 10 }}>
          <div className="row-between">
            <strong style={{ fontSize: 13 }}>
              {tasks.some((t) => t.id === editing.id) ? '编辑定时任务' : '新建定时任务'}
            </strong>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={() => setEditing(null)}
            >
              <X size={13} />
            </button>
          </div>

          {!tasks.some((t) => t.id === editing.id) && (
            <div className="skill-tag-filter-row">
              {SCHEDULE_STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  className="skill-tag-pill"
                  onClick={() => openEditor(tpl)}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          )}

          <div className="field-group">
            <label className="field-label">名称</label>
            <input
              className="field-input"
              placeholder="例如：每日资讯早报"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </div>

          <div className="field-group">
            <label className="field-label">频率</label>
            <div className="option-pill-grid-4">
              {(
                [
                  ['daily', '每天'],
                  ['interval', '每隔'],
                  ['weekly', '每周'],
                  ['once', '单次'],
                ] as Array<[ScheduleFrequency, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`option-tile-btn ${editing.scheduleType === val ? 'active' : ''}`}
                  style={{ height: 28, fontSize: 11.6 }}
                  onClick={() => setEditing({ ...editing, scheduleType: val, onceAt: undefined })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {editing.scheduleType === 'interval' ? (
            <div className="row-wrap">
              {[30, 60, 120, 360].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-xs ${editing.intervalMinutes === m ? 'btn-accent' : ''}`}
                  onClick={() => {
                    setIntervalDraft(String(m));
                    setEditing({ ...editing, intervalMinutes: m });
                  }}
                >
                  {m >= 60 ? `${m / 60}小时` : `${m}分`}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={10080}
                className="field-input"
                style={{ width: 72, padding: '4px 8px', fontSize: 12 }}
                value={intervalDraft}
                onChange={(e) => setIntervalDraft(e.target.value)}
                onBlur={() => {
                  const parsed = Number(intervalDraft);
                  const clamped =
                    Number.isFinite(parsed) && parsed >= 1
                      ? Math.min(10080, Math.round(parsed))
                      : 60;
                  setIntervalDraft(String(clamped));
                  setEditing({ ...editing, intervalMinutes: clamped });
                }}
              />
            </div>
          ) : (
            <div className="field-group">
              <div className="row-between">
                <label className="field-label">触发时间</label>
                <input
                  type="time"
                  className="field-input"
                  style={{ width: 112, padding: '5px 9px', fontSize: 12.2 }}
                  value={editing.timeOfDay || '09:00'}
                  onChange={(e) =>
                    setEditing({ ...editing, timeOfDay: e.target.value, onceAt: undefined })
                  }
                />
              </div>
              {editing.scheduleType === 'weekly' && (
                <div className="weekday-picker-row">
                  {WEEKDAYS.map((w) => {
                    const active = (editing.weekdays || []).includes(w.val);
                    return (
                      <button
                        key={w.val}
                        type="button"
                        className={`weekday-pill ${active ? 'active' : ''}`}
                        onClick={() => {
                          const cur = editing.weekdays || [];
                          const next = active
                            ? cur.filter((d) => d !== w.val)
                            : [...cur, w.val];
                          setEditing({ ...editing, weekdays: next.length > 0 ? next : [w.val] });
                        }}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="field-group">
            <div className="field-label">
              <span>监控网址（可选）</span>
              {activePageUrl && /^https?:\/\//i.test(activePageUrl) && (
                <button
                  type="button"
                  className="msg-action-btn"
                  style={{ padding: '1px 5px', fontSize: 11 }}
                  onClick={() =>
                    setUrlsDraft((prev) =>
                      prev.trim() ? `${prev.trim()}\n${activePageUrl}` : activePageUrl,
                    )
                  }
                >
                  + 当前页
                </button>
              )}
            </div>
            <textarea
              className="field-textarea"
              rows={2}
              style={{ minHeight: 50 }}
              placeholder="每行一个 https:// 地址；留空则纯定时执行指令"
              value={urlsDraft}
              onChange={(e) => setUrlsDraft(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button
              type="button"
              className={`option-tile-btn ${editing.mode === 'fetch_summary' ? 'active' : ''}`}
              style={{ height: 29, fontSize: 11.4 }}
              onClick={() => setEditing({ ...editing, mode: 'fetch_summary' })}
            >
              静默抓取
            </button>
            <button
              type="button"
              className={`option-tile-btn ${editing.mode === 'open_tab_summary' ? 'active' : ''}`}
              style={{ height: 29, fontSize: 11.4 }}
              onClick={() => setEditing({ ...editing, mode: 'open_tab_summary' })}
            >
              后台标签页
            </button>
          </div>

          <div className="field-group">
            <div className="field-label">
              <span>执行指令</span>
              <select
                className="field-select"
                style={{ width: 'auto', maxWidth: 142, height: 24, padding: '0 6px', fontSize: 11 }}
                value=""
                onChange={(e) => {
                  const chosen = skills.find((s) => s.id === e.target.value);
                  if (chosen) {
                    setEditing({ ...editing, prompt: chosen.prompt, skillId: chosen.id });
                  }
                }}
              >
                <option value="">套用 Skill…</option>
                {skills.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              className="field-textarea"
              rows={3}
              placeholder="到点后要总结或检查的内容…"
              value={editing.prompt}
              onChange={(e) => setEditing({ ...editing, prompt: e.target.value })}
            />
          </div>

          <div className="row-between">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--ink-muted)' }}>
              <Bell size={12} />
              完成弹桌面通知
            </span>
            <button
              type="button"
              className={`switch ${editing.notifyOnComplete ? 'on' : ''}`}
              onClick={() =>
                setEditing({ ...editing, notifyOnComplete: !editing.notifyOnComplete })
              }
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn btn-xs" onClick={() => setEditing(null)}>
              取消
            </button>
            <button type="button" className="btn btn-primary btn-xs" onClick={handleSave}>
              保存任务
            </button>
          </div>
        </div>
      )}

      {tasks.length === 0 && !editing ? (
        <div className="inset-empty-card">
          <CalendarClock size={22} style={{ color: 'var(--ink-subtle)', opacity: 0.7 }} />
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>还没有定时任务</div>
          <div style={{ fontSize: 11.6, color: 'var(--ink-subtle)', maxWidth: 260 }}>
            可从下方模板快速开始，或点右上角「新建」自定义
          </div>
          <div className="schedule-template-row" style={{ justifyContent: 'center', marginTop: 4 }}>
            {SCHEDULE_STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                className="schedule-template-chip"
                onClick={() => openEditor(tpl)}
              >
                <span>{tpl.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : tasks.length > 0 ? (
        <div className="settings-section">
          <div className="settings-section-label">已配置任务 ({tasks.length})</div>
          <div className="inset-list">
            {tasks.map((task) => {
              const isRunning = runningId === task.id || task.lastStatus === 'running';
              return (
                <div key={task.id} className="inset-row schedule-row">
                  <div className="inset-row-main" style={{ gap: 4 }}>
                    <div className="inset-row-title">
                      <span>{task.name}</span>
                      <span className="badge-teal">{formatScheduleLabel(task)}</span>
                    </div>
                    <div className="inset-row-sub">
                      {task.enabled
                        ? `下次 ${formatShortTime(task.nextRunAt || computeNextRunAt(task) || undefined)}`
                        : '已暂停'}
                      {task.urls.length > 0 ? ` · ${task.urls.length} 页` : ''}
                    </div>
                    {task.lastStatus && task.lastStatus !== 'running' && (
                      <div
                        className="schedule-inline-result selectable-text"
                        title={task.lastStatus === 'success' ? task.lastSummary || '已完成' : task.lastError}
                        style={{
                          color: task.lastStatus === 'success' ? 'var(--positive)' : 'var(--negative)',
                        }}
                      >
                        {task.lastStatus === 'success' ? (
                          <CheckCircle2 size={11} style={{ flexShrink: 0 }} />
                        ) : (
                          <XCircle size={11} style={{ flexShrink: 0 }} />
                        )}
                        <span>{task.lastStatus === 'success' ? task.lastSummary || '已完成' : task.lastError}</span>
                      </div>
                    )}
                    <div className="schedule-inline-actions">
                      <button
                        type="button"
                        className="msg-action-btn"
                        disabled={isRunning}
                        onClick={() => void handleRunNow(task)}
                      >
                        {isRunning ? <Loader2 size={11} className="spin" /> : <Play size={11} />}
                        {isRunning ? '执行中' : '试跑'}
                      </button>
                      {task.lastConversationId && (
                        <button
                          type="button"
                          className="msg-action-btn"
                          onClick={() => onOpenConversation(task.lastConversationId!)}
                        >
                          <ExternalLink size={11} />
                          报告
                        </button>
                      )}
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => openEditor(task, true)}
                      >
                        <Pencil size={11} />
                        编辑
                      </button>
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => {
                          if (editing?.id === task.id) setEditing(null);
                          onUpdateTasks(tasks.filter((t) => t.id !== task.id));
                          onNotify(`已删除「${task.name}」`);
                        }}
                      >
                        <Trash2 size={11} />
                        删除
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`switch ${task.enabled ? 'on' : ''}`}
                    onClick={() => handleToggleEnabled(task)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="settings-footnote">
        基于浏览器原生闹钟调度：浏览器运行期间自动在后台执行并保存报告至历史会话。
      </div>
    </>
  );
};
