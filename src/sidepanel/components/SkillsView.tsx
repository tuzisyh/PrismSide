import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  CircleDot,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DEFAULT_SKILLS } from '../../shared/skills';
import type { PromptSkill } from '../../shared/types';

interface SkillsViewProps {
  skills: PromptSkill[];
  draftSkill?: Partial<PromptSkill> | null;
  isRecording: boolean;
  onStartRecording: () => void;
  onClearDraft: () => void;
  onBack: () => void;
  onSaveSkills: (skills: PromptSkill[]) => void;
  onRunSkill: (skill: PromptSkill) => void;
}

export const SkillsView: React.FC<SkillsViewProps> = ({
  skills,
  draftSkill,
  isRecording,
  onStartRecording,
  onClearDraft,
  onBack,
  onSaveSkills,
  onRunSkill,
}) => {
  const [filter, setFilter] = useState<'all' | 'builtin' | 'agent' | 'custom'>('all');
  const [editing, setEditing] = useState<PromptSkill | null>(null);
  const [editingOrigCategory, setEditingOrigCategory] = useState<PromptSkill['category']>('custom');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      if (editing) {
        setEditing(null);
      } else {
        onBack();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing, onBack]);

  useEffect(() => {
    if (draftSkill) {
      setEditing({
        id: `skill_custom_${Date.now().toString(36)}`,
        name: draftSkill.name || '自定义技能',
        description: draftSkill.description || '基于当前会话或录制操作沉淀的可复用工作流',
        prompt: draftSkill.prompt || '',
        category: draftSkill.isAgentSkill ? 'agent' : 'custom',
        icon: draftSkill.isAgentSkill ? 'Bot' : 'Sparkles',
        showInSelectionBar: false,
        showInContextMenu: true,
        showInSlashMenu: true,
        isAgentSkill: Boolean(draftSkill.isAgentSkill),
        recordedSteps: draftSkill.recordedSteps,
        createdAt: Date.now(),
      });
      onClearDraft();
    }
  }, [draftSkill, onClearDraft]);

  const filtered = skills.filter((s) => {
    if (filter === 'all') return true;
    if (filter === 'agent') return Boolean(s.isAgentSkill || s.category === 'agent');
    return s.category === filter;
  });

  const handleSaveEdit = () => {
    if (!editing || !editing.name.trim() || !editing.prompt.trim()) return;
    const exists = skills.some((s) => s.id === editing.id);
    const updated = exists
      ? skills.map((s) => (s.id === editing.id ? editing : s))
      : [editing, ...skills];
    onSaveSkills(updated);
    setEditing(null);
  };

  const handleDelete = (id: string) => {
    onSaveSkills(skills.filter((s) => s.id !== id));
  };

  const startCreate = () => {
    setEditing({
      id: `skill_custom_${Date.now().toString(36)}`,
      name: '',
      description: '',
      prompt: '',
      category: 'custom',
      icon: 'Sparkles',
      showInSelectionBar: false,
      showInContextMenu: true,
      showInSlashMenu: true,
      isAgentSkill: false,
      createdAt: Date.now(),
    });
  };

  return (
    <div className="subview-shell">
      <div className="subview-header">
        <div className="subview-title">
          <button type="button" className="icon-btn" onClick={onBack} title="返回对话">
            <ArrowLeft size={16} />
          </button>
          <span>技能与快捷指令</span>
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 27, height: 27 }}
            title="恢复默认技能"
            onClick={() => {
              const defaultIds = new Set(DEFAULT_SKILLS.map((s) => s.id));
              const userSkills = skills.filter((s) => !defaultIds.has(s.id));
              onSaveSkills([...DEFAULT_SKILLS, ...userSkills]);
            }}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            className={`btn btn-xs ${isRecording ? 'btn-danger' : 'btn-shield'}`}
            onClick={() => {
              const wasRecording = isRecording;
              onStartRecording();
              if (!wasRecording) onBack();
            }}
            title="录制你的网页点击与填表步骤并存为可复用技能"
          >
            <CircleDot size={12} />
            {isRecording ? '录制中' : '录制技能'}
          </button>
          <button type="button" className="btn btn-primary btn-xs" onClick={startCreate}>
            <Plus size={13} />
            新建
          </button>
        </div>
      </div>

      <div className="segmented-bar">
        {(
          [
            ['all', `全部 (${skills.length})`],
            ['builtin', '阅读解题'],
            ['agent', 'Agent'],
            ['custom', '自定义'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`segmented-item ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="subview-body">
        {editing && (
          <div className="card" style={{ borderColor: 'var(--accent-bright)' }}>
            <div className="row-between">
              <strong style={{ fontSize: 13 }}>
                {skills.some((s) => s.id === editing.id) ? '编辑技能' : '新建可复用技能'}
              </strong>
              <span className="badge-teal">支持变量模板</span>
            </div>

            <div className="field-group">
              <label className="field-label">技能名称</label>
              <input
                className="field-input"
                placeholder="例如：概率论解题推导 / 跨页价格对比"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label">简短说明</label>
              <input
                className="field-input"
                placeholder="一句话描述这个技能的用途"
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              />
            </div>

            <div className="field-group">
              <div className="field-label">
                <span>提示词 / 操作流程</span>
                <div className="row-wrap">
                  {['{{selection}}', '{{page_title}}', '{{page_url}}'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      className="btn btn-xs"
                      style={{ height: 20, fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
                      onClick={() => setEditing({ ...editing, prompt: `${editing.prompt}${v}` })}
                    >
                      +{v}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                className="field-textarea"
                rows={4}
                placeholder="输入可复用的指令或操作步骤…"
                value={editing.prompt}
                onChange={(e) => setEditing({ ...editing, prompt: e.target.value })}
              />
            </div>

            <div className="row-between">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>在划词悬浮栏显示</span>
              <button
                type="button"
                className={`switch ${editing.showInSelectionBar ? 'on' : ''}`}
                onClick={() =>
                  setEditing({ ...editing, showInSelectionBar: !editing.showInSelectionBar })
                }
              />
            </div>
            <div className="row-between">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>在网页右键菜单显示</span>
              <button
                type="button"
                className={`switch ${editing.showInContextMenu ? 'on' : ''}`}
                onClick={() =>
                  setEditing({ ...editing, showInContextMenu: !editing.showInContextMenu })
                }
              />
            </div>
            <div className="row-between">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>在输入框 / 快捷指令显示</span>
              <button
                type="button"
                className={`switch ${editing.showInSlashMenu ? 'on' : ''}`}
                onClick={() =>
                  setEditing({ ...editing, showInSlashMenu: !editing.showInSlashMenu })
                }
              />
            </div>
            <div className="row-between">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>启用「全页面 Agent」模式执行</span>
              <button
                type="button"
                className={`switch ${editing.isAgentSkill ? 'on' : ''}`}
                onClick={() => {
                  const nextAgent = !editing.isAgentSkill;
                  setEditing({
                    ...editing,
                    isAgentSkill: nextAgent,
                    category: nextAgent ? 'agent' : editingOrigCategory === 'builtin' ? 'builtin' : 'custom',
                  });
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-xs" onClick={() => setEditing(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                disabled={!editing.name.trim() || !editing.prompt.trim()}
                onClick={handleSaveEdit}
              >
                保存技能
              </button>
            </div>
          </div>
        )}

        {filtered.length === 0 && !editing && (
          <div className="inset-empty-card" style={{ padding: '28px 16px' }}>
            <div style={{ fontSize: 12.5, color: 'var(--ink-subtle)' }}>
              当前分类下暂无技能，可点击右上角「新建」或「恢复默认技能」
            </div>
          </div>
        )}

        {filtered.map((skill) => (
          <div key={skill.id} className="card" style={{ gap: 7 }}>
            <div className="row-between">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                {skill.isAgentSkill ? (
                  <Bot size={15} style={{ color: 'var(--shield)', flexShrink: 0 }} />
                ) : (
                  <Sparkles size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                )}
                <strong
                  style={{
                    fontSize: 13,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={skill.name}
                >
                  {skill.name}
                </strong>
                {skill.isAgentSkill && <span className="badge-amber">Agent</span>}
              </div>
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-accent btn-xs"
                  onClick={() => {
                    onRunSkill(skill);
                    onBack();
                  }}
                >
                  <Play size={11} />
                  运行
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  title="编辑"
                  onClick={() => {
                    setEditingOrigCategory(skill.category);
                    setEditing({ ...skill });
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  title="删除"
                  onClick={() => handleDelete(skill.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {skill.description && (
              <div className="selectable-text" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{skill.description}</div>
            )}

            <div className="row-wrap">
              {skill.showInSelectionBar && <span className="provider-badge-pill">划词栏</span>}
              {skill.showInContextMenu && <span className="provider-badge-pill">右键菜单</span>}
              {skill.showInSlashMenu && <span className="provider-badge-pill">/ 快捷指令</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
