import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerUpLeft,
  FileCode2,
  FileText,
  Loader2,
  Pencil,
  RefreshCw,
  Shuffle,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { describeAgentAction } from '../../shared/agentProtocol';
import { renderMarkdownSafe } from '../../shared/markdown';
import type { ChatMessage, ProviderConfig } from '../../shared/types';

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' 代码块已省略。 ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' 数学公式。 ')
    .replace(/\$[^$\n]+\$/g, ' 公式 ')
    .replace(/[#>*_`~[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1800);
}

function buildFollowUpSuggestions(content: string): string[] {
  if (!content || content.length < 40) return [];
  const hasTimestamp = /\[\d{1,2}:\d{2}/.test(content);
  const hasMath = /\\boxed|\\frac|\$\$/.test(content);
  const hasCode = /```/.test(content);
  const hasTable = /\|.*\|.*\|/.test(content);

  if (hasTimestamp) {
    return ['展开讲讲最核心的那一段', '提炼一份可执行行动清单', '有哪些值得质疑或补充的点？'];
  }
  if (hasMath) {
    return ['再举一个具体数值例子验算', '总结这道推导最常见的易错点', '用大白话讲讲背后的直觉'];
  }
  if (hasCode) {
    return ['帮我逐行注释关键逻辑', '有哪些潜在边界 bug 或优化空间？', '写几个核心单元测试用例'];
  }
  if (hasTable) {
    return ['给出最终结论与推荐选择', '用 3 句话概括核心差异'];
  }
  return ['把核心信息整理成对比表格', '用更通俗的话举个例子解释', '列出接下来最值得做的 3 件事'];
}

interface MessageItemProps {
  message: ChatMessage;
  providers: ProviderConfig[];
  isLastAssistant: boolean;
  isBusy: boolean;
  onCopy: (text: string, toastMsg?: string) => void;
  onRegenerate: (overrideProviderId?: string, overrideModelId?: string) => void;
  onEditResend?: (messageId: string, newContent: string) => void;
  onSeekVideo?: (seconds: number) => void;
  onQuickFollowUp?: (prompt: string) => void;
  onInsertToPage?: (text: string) => void;
  onPreviewImage?: (dataUrl: string) => void;
  userTurnIndex?: number;
  highlighted?: boolean;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  providers,
  isLastAssistant,
  isBusy,
  onCopy,
  onRegenerate,
  onEditResend,
  onSeekVideo,
  onQuickFollowUp,
  onInsertToPage,
  onPreviewImage,
  userTurnIndex,
  highlighted,
}) => {
  const [reasoningOpen, setReasoningOpen] = useState(Boolean(message.isStreaming && message.reasoning));
  const [stepsExpanded, setStepsExpanded] = useState(true);
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [retryPickerOpen, setRetryPickerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);
  const retryWrapRef = useRef<HTMLDivElement>(null);
  const speakingRef = useRef(false);

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  useEffect(() => {
    if (!retryPickerOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (retryWrapRef.current && !retryWrapRef.current.contains(e.target as Node)) {
        setRetryPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRetryPickerOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [retryPickerOpen]);

  // Cancel TTS ONLY when this message unmounts while actively speaking (never kills another message's speech!)
  useEffect(() => {
    return () => {
      if (speakingRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const html = useMemo(() => renderMarkdownSafe(message.content), [message.content]);
  const followUps = useMemo(
    () => (isLastAssistant && !message.isStreaming && !message.error ? buildFollowUpSuggestions(message.content) : []),
    [isLastAssistant, message.isStreaming, message.error, message.content],
  );

  const handleToggleSpeak = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const plain = stripMarkdownForSpeech(message.content);
    if (!plain) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(plain);
    utter.lang = /[a-zA-Z]{20,}/.test(plain) && !/[\u4e00-\u9fa5]{6,}/.test(plain) ? 'en-US' : 'zh-CN';
    utter.rate = 1.05;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleMarkdownClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const tsBtn = target.closest<HTMLButtonElement>('.ps-ts-pill');
    if (tsBtn && tsBtn.dataset.seek) {
      const sec = Number(tsBtn.dataset.seek);
      if (Number.isFinite(sec)) onSeekVideo?.(sec);
      return;
    }
    const tableCopyBtn = target.closest<HTMLButtonElement>('.ps-table-copy');
    if (tableCopyBtn && tableCopyBtn.dataset.tsv) {
      let tsv = tableCopyBtn.dataset.tsv;
      try {
        tsv = decodeURIComponent(tsv);
      } catch {
        // use raw text on malformed encoding
      }
      onCopy(tsv, '已复制表格，可直接粘贴到 Excel / 飞书');
      tableCopyBtn.textContent = '已复制';
      setTimeout(() => {
        tableCopyBtn.textContent = '复制表格';
      }, 1500);
      return;
    }
    const wrapBtn = target.closest<HTMLButtonElement>('.ps-code-wrap');
    if (wrapBtn) {
      const block = wrapBtn.closest('.ps-code-block');
      if (block) {
        const wrapped = block.classList.toggle('wrapped');
        wrapBtn.textContent = wrapped ? '不换行' : '换行';
      }
      return;
    }
    const copyBtn = target.closest<HTMLButtonElement>('.ps-code-copy');
    if (copyBtn && copyBtn.dataset.copy) {
      let code = copyBtn.dataset.copy;
      try {
        code = decodeURIComponent(code);
      } catch {
        // use raw text on malformed encoding
      }
      onCopy(code);
      copyBtn.textContent = '已复制';
      setTimeout(() => {
        copyBtn.textContent = '复制';
      }, 1400);
    }
  };

  if (message.role === 'user') {
    return (
      <div
        className={`msg-row user ${highlighted ? 'jump-highlight' : ''}`}
        data-msg-id={message.id}
        data-user-turn-index={typeof userTurnIndex === 'number' ? userTurnIndex : undefined}
      >
        {((message.attachedPages && message.attachedPages.length > 0) ||
          (message.files && message.files.length > 0)) && (
          <div className="msg-attachments">
            {message.attachedPages?.map((p, idx) => (
              <span key={`${p.url}-${idx}`} className="msg-page-chip" title={p.url}>
                <FileText size={11} />
                <span>{p.isSelection ? `选区：${p.title}` : p.title}</span>
              </span>
            ))}
            {message.files?.map((f) => (
              <span key={f.id} className="msg-page-chip" title={f.name}>
                <FileCode2 size={11} />
                <span>{f.name}</span>
              </span>
            ))}
          </div>
        )}
        {message.images && message.images.length > 0 && (
          <div className="msg-image-grid">
            {message.images.map((img) => (
              <img
                key={img.id}
                src={img.dataUrl}
                alt={img.name || '附图'}
                className="msg-image-thumb clickable"
                title="点击放大查看"
                onClick={() => onPreviewImage?.(img.dataUrl)}
              />
            ))}
          </div>
        )}
        {editingUser ? (
          <div className="msg-edit-box">
            <textarea
              className="field-textarea"
              rows={3}
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              autoFocus
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => {
                  setEditingUser(false);
                  setEditDraft(message.content);
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                disabled={isBusy || !editDraft.trim()}
                onClick={() => {
                  const trimmed = editDraft.trim();
                  if (!trimmed || isBusy) return;
                  setEditingUser(false);
                  onEditResend?.(message.id, trimmed);
                }}
              >
                保存并重发
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="msg-user-bubble">{message.content}</div>
            {!isBusy && onEditResend && (
              <div className="msg-user-actions">
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={() => onCopy(message.content)}
                >
                  <Copy size={11} />
                  复制
                </button>
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={() => {
                    setEditDraft(message.content);
                    setEditingUser(true);
                  }}
                >
                  <Pencil size={11} />
                  编辑
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  const provider = providers.find((p) => p.id === message.providerId);
  const readyModels = providers
    .filter((p) => p.enabled && (p.apiKey.trim() || p.noKeyRequired))
    .flatMap((p) =>
      p.models.slice(0, 3).map((m) => ({
        providerId: p.id,
        providerName: p.shortName,
        brandColor: p.brandColor,
        modelId: m.id,
        modelName: m.name,
      })),
    )
    .slice(0, 12);

  return (
    <div className="msg-row assistant" data-msg-id={message.id}>
      <div className="msg-assistant-editorial">
        <div className="msg-assistant-head">
          <div className="msg-model-tag">
            <span
              className="provider-dot"
              style={{ background: provider?.brandColor || 'var(--accent)' }}
            />
            <span>
              {message.providerName || 'AI'} · {message.modelName || message.modelId || ''}
            </span>
          </div>
          {message.isStreaming ? (
            <span className="streaming-dots" title="思考与生成中…">
              <span />
              <span />
              <span />
            </span>
          ) : (
            message.content && (
              <span className="msg-meta-whisper">
                {message.durationMs ? `${(message.durationMs / 1000).toFixed(1)}s · ` : ''}
                {message.content.length} 字
              </span>
            )
          )}
        </div>

        {message.agentSteps && message.agentSteps.length > 0 && (
          <div className="reasoning-box">
            <button
              type="button"
              className="reasoning-toggle"
              onClick={() => setStepsExpanded((v) => !v)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Bot size={13} style={{ color: 'var(--shield)' }} />
                全页面操控轨迹（共 {message.agentSteps.length} 步）
              </span>
              {stepsExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            {stepsExpanded && (
              <div className="agent-steps" style={{ border: 'none', borderTop: '1px solid var(--hairline-soft)', borderRadius: 0 }}>
                {message.agentSteps.map((step) => (
                  <div key={step.id} className="agent-step-row">
                    <div className="agent-step-head">
                      {step.status === 'success' ? (
                        <CheckCircle2 size={13} style={{ color: 'var(--positive)', flexShrink: 0 }} />
                      ) : step.status === 'error' ? (
                        <XCircle size={13} style={{ color: 'var(--negative)', flexShrink: 0 }} />
                      ) : step.status === 'running' ? (
                        <Loader2 size={13} className="spin" style={{ color: 'var(--accent)', flexShrink: 0 }} />
                      ) : (
                        <Bot size={13} style={{ color: 'var(--shield)', flexShrink: 0 }} />
                      )}
                      <span>
                        步骤 {step.stepNumber}：{describeAgentAction(step.action)}
                      </span>
                    </div>
                    {step.result && <div className="agent-step-result">{step.result}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {message.reasoning && (
          <div className="reasoning-box">
            <button
              type="button"
              className="reasoning-toggle"
              onClick={() => setReasoningOpen((v) => !v)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Brain size={13} style={{ color: 'var(--accent)' }} />
                深度思考过程（{message.reasoning.length} 字）
              </span>
              {reasoningOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            {reasoningOpen && <div className="reasoning-content">{message.reasoning}</div>}
          </div>
        )}

        {message.content ? (
          <div
            className="ps-markdown"
            onClick={handleMarkdownClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : message.isStreaming ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-subtle)' }}>正在阅读页面并生成解答…</div>
        ) : null}

        {message.error && <div className="msg-error">{message.error}</div>}

        {!message.isStreaming && (
          <div className={`msg-actions ${isLastAssistant ? 'latest' : ''}`}>
            {message.content && (
              <>
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={() => {
                    onCopy(message.content);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? '已复制' : '复制'}
                </button>
                <button
                  type="button"
                  className="msg-action-btn"
                  title={speaking ? '停止朗读' : '朗读这段回复'}
                  onClick={handleToggleSpeak}
                >
                  {speaking ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  {speaking ? '停止' : '朗读'}
                </button>
                {onInsertToPage && (
                  <button
                    type="button"
                    className="msg-action-btn"
                    title="插入到左侧网页当前输入框"
                    onClick={() => onInsertToPage(message.content)}
                  >
                    <CornerUpLeft size={12} />
                    回填
                  </button>
                )}
              </>
            )}

            {isLastAssistant && !isBusy && (
              <>
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={() => onRegenerate()}
                >
                  <RefreshCw size={12} />
                  重试
                </button>
                <div ref={retryWrapRef} style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="msg-action-btn"
                    onClick={() => setRetryPickerOpen((v) => !v)}
                  >
                    <Shuffle size={12} />
                    换模型重试
                  </button>
                  {retryPickerOpen && (
                    <div
                      className="floating-popover"
                      style={{
                        left: 'auto',
                        right: 0,
                        bottom: 'calc(100% + 4px)',
                        width: 220,
                        maxWidth: 'calc(100vw - 40px)',
                        maxHeight: 240,
                      }}
                    >
                      <div className="popover-list">
                        {readyModels.length > 0 ? (
                          readyModels.map((rm) => (
                            <button
                              key={`${rm.providerId}-${rm.modelId}`}
                              type="button"
                              className="popover-item"
                              onClick={() => {
                                setRetryPickerOpen(false);
                                onRegenerate(rm.providerId, rm.modelId);
                              }}
                            >
                              <div className="popover-item-left">
                                <span
                                  className="provider-dot"
                                  style={{ background: rm.brandColor }}
                                />
                                <span className="popover-item-name">
                                  {rm.providerName} · {rm.modelName}
                                </span>
                              </div>
                            </button>
                          ))
                        ) : (
                          <div style={{ padding: 8, fontSize: 11.5, color: 'var(--ink-subtle)' }}>
                            请先在设置中配置其他厂商 API Key
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {followUps.length > 0 && !isBusy && onQuickFollowUp && (
          <div className="followup-chips-row">
            {followUps.map((q) => (
              <button
                key={q}
                type="button"
                className="followup-chip"
                onClick={() => onQuickFollowUp(q)}
              >
                <span>{q}</span>
                <ArrowRight size={11} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
