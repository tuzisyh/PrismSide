import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  Globe,
  MessageSquarePlus,
  Pencil,
  Pin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../../shared/types';

interface HistoryDrawerProps {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  currentPageUrl?: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onExport: (conv: Conversation) => void;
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

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  conversations,
  activeId,
  currentPageUrl,
  onClose,
  onSelect,
  onNewChat,
  onTogglePin,
  onRename,
  onDelete,
  onExport,
}) => {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'all' | 'page'>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    if (!open) {
      setSearch('');
      setRenamingId(null);
    }
  }, [open]);

  const curPageKey = useMemo(() => normalizeUrlKey(currentPageUrl), [currentPageUrl]);

  const pageMatchCount = useMemo(() => {
    if (!curPageKey) return 0;
    return conversations.filter((c) => normalizeUrlKey(c.pageUrl) === curPageKey).length;
  }, [conversations, curPageKey]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = conversations;
    if (scope === 'page' && curPageKey) {
      list = list.filter((c) => normalizeUrlKey(c.pageUrl) === curPageKey);
    }
    if (q) {
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.pageTitle || '').toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q)),
      );
    }

    const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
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
  }, [conversations, search, scope, curPageKey]);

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
            <span className="provider-badge-pill">{conversations.length}</span>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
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
            placeholder="搜索标题、网页或对话内容…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {curPageKey && (
          <div className="segmented-bar" style={{ margin: '8px 10px 4px' }}>
            <button
              type="button"
              className={`segmented-item ${scope === 'all' ? 'active' : ''}`}
              onClick={() => setScope('all')}
            >
              全部会话 ({conversations.length})
            </button>
            <button
              type="button"
              className={`segmented-item ${scope === 'page' ? 'active' : ''}`}
              onClick={() => setScope('page')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Globe size={11} />
                当前网页 ({pageMatchCount})
              </span>
            </button>
          </div>
        )}

        <div className="subview-body" style={{ padding: '6px 8px 14px', gap: 10 }}>
          {grouped.length === 0 && (
            <div className="history-empty-state">
              <Clock size={22} style={{ color: 'var(--ink-subtle)', opacity: 0.6 }} />
              <div>
                {search
                  ? '没有匹配的会话记录'
                  : scope === 'page'
                    ? '当前网页还没有历史对话'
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
                              <span className="history-item-title">{conv.title}</span>
                            </div>
                            <div className="history-item-meta">
                              {conv.messages.length} 条消息 · {formatTime(conv.updatedAt)}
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
                            title={conv.pinned ? '取消置顶' : '置顶会话'}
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
                            title="导出 Markdown"
                            onClick={() => onExport(conv)}
                          >
                            <Download size={12} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 24, height: 24 }}
                            title="删除会话"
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
        </div>
      </div>
    </div>
  );
};
