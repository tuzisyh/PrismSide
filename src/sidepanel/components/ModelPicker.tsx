import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Settings, Star } from 'lucide-react';
import type { ProviderConfig } from '../../shared/types';

interface ModelPickerProps {
  providers: ProviderConfig[];
  activeProviderId: string;
  activeModelId: string;
  pinnedModels: Array<{ providerId: string; modelId: string }>;
  onSelect: (providerId: string, modelId: string) => void;
  onTogglePin: (providerId: string, modelId: string) => void;
  onOpenSettings: (providerId?: string) => void;
  onOpenChange?: (open: boolean) => void;
}

export const ModelPicker: React.FC<ModelPickerProps> = ({
  providers,
  activeProviderId,
  activeModelId,
  pinnedModels,
  onSelect,
  onTogglePin,
  onOpenSettings,
  onOpenChange,
}) => {
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState('');
  const [focusIdx, setFocusIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setOpenState((prev) => {
      const val = typeof next === 'function' ? next(prev) : next;
      if (!val) setQuery('');
      onOpenChange?.(val);
      return val;
    });
  };

  useEffect(() => {
    if (!open) return;
    setFocusIdx(0);
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeProvider =
    providers.find((p) => p.id === activeProviderId && p.enabled) ||
    providers.find((p) => p.enabled) ||
    providers[0];
  const activeModel = activeProvider?.models.find((m) => m.id === activeModelId);
  const activeReady = Boolean(activeProvider?.apiKey.trim() || activeProvider?.noKeyRequired);

  const isPinned = (providerId: string, modelId: string) =>
    pinnedModels.some((p) => p.providerId === providerId && p.modelId === modelId);

  const normalizedQ = query.trim().toLowerCase();

  const pinnedEntries = useMemo(() => {
    const items: Array<{ provider: ProviderConfig; modelId: string; modelName: string; badge?: string }> = [];
    for (const pin of pinnedModels) {
      const provider = providers.find((p) => p.id === pin.providerId && p.enabled);
      if (!provider) continue;
      const m = provider.models.find((item) => item.id === pin.modelId);
      if (!m) continue;
      if (
        normalizedQ &&
        !m.name.toLowerCase().includes(normalizedQ) &&
        !m.id.toLowerCase().includes(normalizedQ) &&
        !provider.name.toLowerCase().includes(normalizedQ)
      ) {
        continue;
      }
      items.push({ provider, modelId: m.id, modelName: m.name, badge: m.badge });
    }
    return items;
  }, [pinnedModels, providers, normalizedQ]);

  const filteredProviders = useMemo(() => {
    return providers
      .filter((p) => p.enabled)
      .map((p) => {
        const models = p.models.filter((m) => {
          if (!normalizedQ) return true;
          return (
            m.name.toLowerCase().includes(normalizedQ) ||
            m.id.toLowerCase().includes(normalizedQ) ||
            p.name.toLowerCase().includes(normalizedQ) ||
            p.shortName.toLowerCase().includes(normalizedQ)
          );
        });
        return { provider: p, models };
      })
      .filter((g) => g.models.length > 0)
      .sort((a, b) => {
        const aReady = Boolean(a.provider.apiKey.trim() || a.provider.noKeyRequired);
        const bReady = Boolean(b.provider.apiKey.trim() || b.provider.noKeyRequired);
        if (aReady !== bReady) return aReady ? -1 : 1;
        return 0;
      });
  }, [providers, normalizedQ]);

  const flatOptions = useMemo(() => {
    const out: Array<{ key: string; providerId: string; modelId: string }> = [];
    for (const item of pinnedEntries) {
      out.push({ key: `pin-${item.provider.id}-${item.modelId}`, providerId: item.provider.id, modelId: item.modelId });
    }
    for (const { provider, models } of filteredProviders) {
      for (const m of models) {
        out.push({ key: `${provider.id}-${m.id}`, providerId: provider.id, modelId: m.id });
      }
    }
    return out;
  }, [pinnedEntries, filteredProviders]);

  useEffect(() => {
    if (focusIdx >= flatOptions.length && flatOptions.length > 0) {
      setFocusIdx(flatOptions.length - 1);
    }
  }, [flatOptions.length, focusIdx]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (focusIdx + 1) % flatOptions.length;
      setFocusIdx(next);
      listRef.current?.querySelector<HTMLElement>(`[data-opt-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (focusIdx - 1 + flatOptions.length) % flatOptions.length;
      setFocusIdx(next);
      listRef.current?.querySelector<HTMLElement>(`[data-opt-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      const chosen = flatOptions[focusIdx];
      if (chosen) {
        onSelect(chosen.providerId, chosen.modelId);
        setOpen(false);
      }
    }
  };

  let optionCursor = 0;

  return (
    <div ref={wrapRef}>
      <button
        type="button"
        className="model-trigger"
        onClick={() => setOpen((v) => !v)}
        title={`当前模型：${activeProvider?.name || ''} · ${activeModel?.name || activeModelId}${activeReady ? '（已就绪）' : '（待配置 API Key）'}`}
      >
        <span className="model-trigger-name">
          {activeModel?.name || activeModelId || '选择模型'}
        </span>
        <ChevronDown size={13} />
      </button>

      {open && (
        <div className="floating-popover">
          <div className="popover-search">
            <Search size={14} style={{ color: 'var(--ink-subtle)', flexShrink: 0 }} />
            <input
              type="text"
              placeholder="搜索厂商或模型（↑↓ 选择，Enter 确认）…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setFocusIdx(0);
              }}
              onKeyDown={handleSearchKeyDown}
              autoFocus
            />
          </div>

          <div ref={listRef} className="popover-list">
            {pinnedEntries.length > 0 && (
              <>
                <div className="popover-group-title">
                  <span>常用收藏</span>
                </div>
                {pinnedEntries.map((item) => {
                  const idx = optionCursor++;
                  const selected =
                    item.provider.id === activeProviderId && item.modelId === activeModelId;
                  const ready = Boolean(item.provider.apiKey.trim() || item.provider.noKeyRequired);
                  return (
                    <button
                      key={`pin-${item.provider.id}-${item.modelId}`}
                      type="button"
                      data-opt-idx={idx}
                      className={`popover-item ${selected ? 'active' : ''} ${focusIdx === idx ? 'kbd-focus' : ''}`}
                      onMouseEnter={() => setFocusIdx(idx)}
                      onClick={() => {
                        onSelect(item.provider.id, item.modelId);
                        setOpen(false);
                      }}
                    >
                      <div className="popover-item-left">
                        <span
                          className={`status-dot ${ready ? 'ready' : 'unconfigured'}`}
                          title={ready ? '已就绪' : '未配置 API Key'}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div className="popover-item-name">{item.modelName}</div>
                          <div className="popover-item-sub">{item.provider.shortName}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {item.badge && <span className="badge-teal">{item.badge}</span>}
                        {selected && <Check size={14} />}
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            {filteredProviders.map(({ provider, models }) => {
              const ready = Boolean(provider.apiKey.trim() || provider.noKeyRequired);
              return (
                <React.Fragment key={provider.id}>
                  <div className="popover-group-title">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span className="provider-dot" style={{ background: provider.brandColor }} />
                      {provider.name}
                    </span>
                    {!ready ? (
                      <button
                        type="button"
                        className="msg-action-btn"
                        style={{ padding: '1px 5px', fontSize: 10.5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(false);
                          onOpenSettings(provider.id);
                        }}
                      >
                        <Settings size={11} />
                        配置 Key
                      </button>
                    ) : (
                      <span style={{ fontSize: 10.5, color: 'var(--positive)' }}>
                        {provider.noKeyRequired ? '本地' : '已配置'}
                      </span>
                    )}
                  </div>

                  {models.map((m) => {
                    const idx = optionCursor++;
                    const selected = provider.id === activeProviderId && m.id === activeModelId;
                    const pinned = isPinned(provider.id, m.id);
                    return (
                      <div
                        key={`${provider.id}-${m.id}`}
                        data-opt-idx={idx}
                        className={`popover-item ${selected ? 'active' : ''} ${focusIdx === idx ? 'kbd-focus' : ''}`}
                        onMouseEnter={() => setFocusIdx(idx)}
                        onClick={() => {
                          onSelect(provider.id, m.id);
                          setOpen(false);
                        }}
                      >
                        <div className="popover-item-left">
                          <span className={`status-dot ${ready ? 'ready' : 'unconfigured'}`} />
                          <div style={{ minWidth: 0 }}>
                            <div className="popover-item-name">{m.name}</div>
                            {m.contextWindow && (
                              <div className="popover-item-sub">
                                {m.contextWindow}
                                {m.supportsVision ? ' · 视觉' : ''}
                                {m.supportsReasoning ? ' · 推理' : ''}
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          {m.badge && <span className="badge-teal">{m.badge}</span>}
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 22, height: 22 }}
                            title={pinned ? '取消收藏' : '置顶常用'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(provider.id, m.id);
                            }}
                          >
                            <Star
                              size={12}
                              fill={pinned ? 'currentColor' : 'none'}
                              style={{ color: pinned ? 'var(--accent)' : 'var(--ink-subtle)' }}
                            />
                          </button>
                          {selected && <Check size={14} />}
                        </div>
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}

            {filteredProviders.length === 0 && (
              <div style={{ padding: 14, textAlign: 'center', fontSize: 12, color: 'var(--ink-subtle)' }}>
                没有匹配的模型
              </div>
            )}
          </div>

          <div
            style={{
              padding: '7px 10px',
              borderTop: '1px solid var(--hairline-soft)',
              background: 'var(--canvas)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>支持自定义厂商与本地模型</span>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
            >
              <Settings size={12} />
              管理全部模型
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
