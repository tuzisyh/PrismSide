import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  Download,
  Globe,
  MessageSquarePlus,
  Pencil,
  Pin,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  classifyConversationLifecycle,
  getLifecycleLabel,
  getTrashReasonLabel,
} from '../../shared/conversationLedger';
import type { Conversation, ConversationTrashEntry } from '../../shared/types';

interface HistoryDrawerProps {
  open: boolean;
  conversations: Conversation[];
  trash: ConversationTrashEntry[];
  activeId: string | null;
  currentPageUrl?: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onTogglePin: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onExport: (conv: Conversation) => void;
  onRestoreFromTrash: (id: string) => void;
  onPurgeTrashItem: (id: string) => void;
  onEmptyTrash: () => void;
  onOpenCleanupSettings: () => void;
}

function normalizeUrlKey(url?: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatRemainingDays(expiresAt: number): string {
  const remMs = expiresAt - Date.now();
  if (remMs <= 0) return '即将清理';
  const hours = Math.ceil(remMs / 3_600_000);
  if (hours < 24) return `剩余 ${hours} 小时`;
  return `剩余 ${Math.ceil(remMs / 86_400_000)} 天`;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  conversations,
  trash,
  activeId,
  currentPageUrl,
  onClose,
  onSelect,
  onNewChat,
  onTogglePin,
  onToggleArchive,
  onRename,
  onDelete,
  onExport,
  onRestoreFromTrash,
  onPurgeTrashItem,
  onEmptyTrash,
  onOpenCleanupSettings,
}) => {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'all' | 'page' | 'archived' | 'trash'>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    if (!open) {
      setSearch('');
      setRenamingId(null);
    }
  }, [open]);

  const curPageKey = useMemo(() => normalizeUrlKey(currentPageUrl), [currentPageUrl]);

  const activeConversations = useMemo(
    () => conversations.filter((c) => typeof c.archivedAt !== 'number'),
    [conversations],
  );

  const archivedConversations = useMemo(
    () => conversations.filter((c) => typeof c.archivedAt === 'number'),
    [conversations],
  );

  const pageMatchCount = useMemo(() => {
    if (!curPageKey) return 0;
    return activeConversations.filter((c) => normalizeUrlKey(c.pageUrl) === curPageKey).length;
  }, [activeConversations, curPageKey]);

  const filteredTrash = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trash;
    return trash.filter(
      (entry) =>
        entry.conversation.title.toLowerCase().includes(q) ||
        (entry.conversation.pageTitle || '').toLowerCase().includes(q) ||
        entry.conversation.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [trash, search]);

  const grouped = useMemo(() => {
    if (scope === 'trash') return [];
    const q = search.trim().toLowerCase();
    let list =
      scope === 'archived'
        ? archivedConversations
        : scope === 'page' && curPageKey
          ? activeConversations.filter((c) => normalizeUrlKey(c.pageUrl) === curPageKey)
          : activeConversations;

    if (q) {
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.pageTitle || '').toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q)),
      );
    }

    const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    if (scope === 'archived') {
      return sorted.length > 0 ? [{ label: '已归档（到期自动移入回收站）', items: sorted }] : [];
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = startOfToday - 6 * 86_400_000;

    const buckets: Array<{ label: string; items: Conversation[] }> = [
      { label: '置顶', items: [] },
      { label: '今天', items: [] },
      { label: '最近 7 天', items: [] },
      { label: '更早', items: [] },
    ];

    for (const c of sorted) {
      if (c.pinned) {
        buckets[0].items.push(c);
      } else if (c.updatedAt >= startOfToday) {
        buckets[1].items.push(c);
      } else if (c.updatedAt >= sevenDaysAgo) {
        buckets[2].items.push(c);
      } else {
        buckets[3].items.push(c);
      }
    }
    return buckets.filter((b) => b.items.length > 0);
  }, [activeConversations, archivedConversations, search, scope, curPageKey]);

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="subview-header">
          <div className="subview-title">
            <Clock size={15} style={{ color: 'var(--accent)' }} />
            <span>历史会话</span>
            <span className="provider-badge-pill">{activeConversations.length}</span>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              title="自动清理规则与台账"
              onClick={() => {
                onClose();
                onOpenCleanupSettings();
              }}
            >
              <Settings2 size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="新建对话"
              onClick={() => {
                onNewChat();
                onClose();
              }}
            >
              <MessageSquarePlus size={15} />
            </button>
            <button type="button" className="icon-btn" title="关闭" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="popover-search">
          <Search size={14} style={{ color: 'var(--ink-subtle)' }} />
          <input
            type="text"
            placeholder={scope === 'trash' ? '搜索回收站会话…' : '搜索标题、网页或对话内容…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="segmented-bar" style={{ margin: '8px 10px 4px' }}>
          <button
            type="button"
            className={`segmented-item ${scope === 'all' ? 'active' : ''}`}
            onClick={() => setScope('all')}
          >
            全部 ({activeConversations.length})
          </button>
          {curPageKey && (
            <button
              type="button"
              className={`segmented-item ${scope === 'page' ? 'active' : ''}`}
              onClick={() => setScope('page')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Globe size={11} />
                本页 ({pageMatchCount})
              </span>
            </button>
          )}
          {archivedConversations.length > 0 && (
            <button
              type="button"
              className={`segmented-item ${scope === 'archived' ? 'active' : ''}`}
              onClick={() => setScope('archived')}
            >
              归档 ({archivedConversations.length})
            </button>
          )}
          <button
            type="button"
            className={`segmented-item ${scope === 'trash' ? 'active' : ''}`}
            onClick={() => setScope('trash')}
          >
            回收站{trash.length > 0 ? ` (${trash.length})` : ''}
          </button>
        </div>

        <div className="subview-body" style={{ padding: '6px 8px 14px', gap: 10 }}>
          {scope === 'trash' ? (
            <>
              {trash.length > 0 && (
                <div className="history-trash-bar">
                  <span>还原后自动享有反悔保护，不被重复清理</span>
                  <button
                    type="button"
                    className="msg-action-btn"
                    style={{ color: 'var(--negative)', flexShrink: 0 }}
                    onClick={() => {
                      if (window.confirm(`确定彻底清空回收站中的 ${trash.length} 条会话？此操作不可撤销。`)) {
                        onEmptyTrash();
                      }
                    }}
                  >
                    清空
                  </button>
                </div>
              )}

              {filteredTrash.length === 0 ? (
                <div className="history-empty-state">
                  <Trash2 size={22} style={{ color: 'var(--ink-subtle)', opacity: 0.55 }} />
                  <div>{search ? '回收站中没有匹配的会话' : '回收站为空，自动清理移出的会话会暂存在这里'}</div>
                </div>
              ) : (
                <div className="history-group-list">
                  {filteredTrash.map((entry) => (
                    <div key={entry.id} className="history-item trash-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="history-item-title-row">
                          <span className="history-item-title">{entry.conversation.title}</span>
                        </div>
                        <div className="history-item-meta">
                          <span>{getTrashReasonLabel(entry.reason)}</span>
                          <span> · </span>
                          <span>{formatRemainingDays(entry.expiresAt)}</span>
                          <span> · {entry.conversation.messages.length} 条</span>
                        </div>
                      </div>
                      <div
                        className="history-item-actions always-visible"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="btn btn-xs btn-accent"
                          style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                          title="还原到历史列表并开启反悔保护"
                          onClick={() => onRestoreFromTrash(entry.id)}
                        >
                          <RotateCcw size={11} />
                          还原
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          title="彻底删除"
                          onClick={() => onPurgeTrashItem(entry.id)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {grouped.length === 0 && (
                <div className="history-empty-state">
                  <Clock size={22} style={{ color: 'var(--ink-subtle)', opacity: 0.6 }} />
                  <div>
                    {search
                      ? '没有匹配的会话记录'
                      : scope === 'page'
                        ? '当前网页还没有历史对话'
                        : scope === 'archived'
                          ? '暂无已归档会话'
                          : '暂无历史会话，从划选文字或提问开始吧'}
                  </div>
                </div>
              )}

              {grouped.map((group) => (
                <div key={group.label} className="history-group">
                  <div className="history-group-label">{group.label}</div>
                  <div className="history-group-list">
                    {group.items.map((conv) => {
                      const isRenaming = renamingId === conv.id;
                      const isArchived = typeof conv.archivedAt === 'number';
                      const mode = classifyConversationLifecycle(conv);
                      const isRestoreProtected =
                        typeof conv.restoreProtectedUntil === 'number' &&
                        Date.now() < conv.restoreProtectedUntil;
                      const commitRename = () => {
                        const trimmed = renameDraft.trim();
                        if (trimmed && trimmed !== conv.title) {
                          onRename(conv.id, trimmed);
                        }
                        setRenamingId(null);
                      };
                      return (
                        <div
                          key={conv.id}
                          className={`history-item ${conv.id === activeId ? 'active' : ''}`}
                          onClick={() => {
                            if (isRenaming) return;
                            onSelect(conv.id);
                            onClose();
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            {isRenaming ? (
                              <div
                                style={{ display: 'flex', alignItems: 'center', gap: 4 }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  className="field-input"
                                  style={{ padding: '3px 7px', fontSize: 12 }}
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                                      e.preventDefault();
                                      commitRename();
                                    }
                                    if (e.key === 'Escape') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setRenamingId(null);
                                    }
                                  }}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ width: 24, height: 24 }}
                                  onClick={commitRename}
                                >
                                  <Check size={12} />
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="history-item-title-row">
                                  {conv.pinned && (
                                    <Pin size={11} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                                  )}
                                  {isRestoreProtected && !conv.pinned && (
                                    <span title="已还原 · 反悔保护中" style={{ display: 'inline-flex', color: 'var(--positive)', flexShrink: 0 }}>
                                      <ShieldCheck size={11} />
                                    </span>
                                  )}
                                  <span className="history-item-title">{conv.title}</span>
                                </div>
                                <div className="history-item-meta">
                                  {conv.messages.length} 条 · {formatTime(conv.updatedAt)} ·{' '}
                                  <span className="history-lifecycle-tag">{getLifecycleLabel(mode)}</span>
                                </div>
                              </>
                            )}
                          </div>
                          {!isRenaming && (
                            <div
                              className="history-item-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="重命名"
                                onClick={() => {
                                  setRenamingId(conv.id);
                                  setRenameDraft(conv.title);
                                }}
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title={conv.pinned ? '取消置顶' : '置顶保护（永不自动清理）'}
                                onClick={() => onTogglePin(conv.id)}
                              >
                                <Pin
                                  size={12}
                                  style={{ color: conv.pinned ? 'var(--accent)' : undefined }}
                                />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title={isArchived ? '取消归档（撤回自动清理）' : '归档（缓冲期满自动移入回收站）'}
                                onClick={() => onToggleArchive(conv.id)}
                              >
                                {isArchived ? (
                                  <ArchiveRestore size={12} style={{ color: 'var(--accent)' }} />
                                ) : (
                                  <Archive size={12} />
                                )}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="导出 Markdown"
                                onClick={() => onExport(conv)}
                              >
                                <Download size={12} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="移入回收站"
                                onClick={() => onDelete(conv.id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
