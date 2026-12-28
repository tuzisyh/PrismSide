import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Download,
  FileText,
  Link2,
  Loader2,
  PackagePlus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CURATED_SKILL_CATALOG,
  exportSkillToMarkdown,
  normalizeSkillFetchUrl,
  parseSkillPackage,
  type CuratedSkillEntry,
  type ParsedSkillDraft,
} from '../../shared/skillPackage';
import type { PromptSkill } from '../../shared/types';

interface SettingsSkillTabProps {
  skills: PromptSkill[];
  showImporter: boolean;
  onCloseImporter: () => void;
  onUpdateSkills: (skills: PromptSkill[]) => void;
  onNotify: (msg: string) => void;
}

export const SettingsSkillTab: React.FC<SettingsSkillTabProps> = ({
  skills,
  showImporter,
  onCloseImporter,
  onUpdateSkills,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [subView, setSubView] = useState<'market' | 'installed'>('market');
  const [marketTag, setMarketTag] = useState<string>('全部');

  const [urlInput, setUrlInput] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const [pendingDraft, setPendingDraft] = useState<
    (ParsedSkillDraft & {
      showInSlashMenu: boolean;
      showInSelectionBar: boolean;
      showInContextMenu: boolean;
      allowAgent: boolean;
    }) | null
  >(null);

  const marketTags = useMemo(() => {
    const tags = Array.from(new Set(CURATED_SKILL_CATALOG.map((c) => c.tag)));
    return ['全部', ...tags];
  }, []);

  const filteredMarket = useMemo(
    () =>
      marketTag === '全部'
        ? CURATED_SKILL_CATALOG
        : CURATED_SKILL_CATALOG.filter((c) => c.tag === marketTag),
    [marketTag],
  );

  const installedIds = useMemo(() => new Set(skills.map((s) => s.id)), [skills]);

  const stageParsedDraft = (parsed: ParsedSkillDraft) => {
    setPendingDraft({
      ...parsed,
      showInSlashMenu: true,
      showInSelectionBar: parsed.prompt.includes('{{selection}}'),
      showInContextMenu: true,
      allowAgent: Boolean(parsed.isAgentSkill),
    });
  };

  const handleFileUpload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseSkillPackage(String(reader.result || ''), file.name);
        stageParsedDraft(parsed);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : '无法解析该 Skill 文件');
      }
    };
    reader.readAsText(file);
  };

  const handleFetchUrl = async () => {
    if (!urlInput.trim()) return;
    setFetchingUrl(true);
    try {
      const normalized = normalizeSkillFetchUrl(urlInput);
      const resp = await fetch(normalized, { credentials: 'omit', redirect: 'follow' });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} 拉取失败`);
      }
      // Validate post-redirect URL stays on https:// or localhost
      if (resp.url) {
        normalizeSkillFetchUrl(resp.url);
      }
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const contentLen = Number(resp.headers.get('content-length') || '0');
      if (Number.isFinite(contentLen) && contentLen > 512 * 1024) {
        await resp.body?.cancel().catch(() => {});
        throw new Error('远程 Skill 文件过大（超过 512 KB 上限）');
      }
      if (ct && /^(image|video|audio|application\/(pdf|zip|octet-stream))/i.test(ct)) {
        await resp.body?.cancel().catch(() => {});
        throw new Error(`目标链接不是文本 Skill 文件（${ct.split(';')[0]}）`);
      }
      const raw = await resp.text();
      if (raw.length > 512 * 1024) {
        throw new Error('远程 Skill 文件过大（超过 512 KB 上限）');
      }
      if (ct.includes('text/html') && !raw.trimStart().startsWith('---')) {
        throw new Error('目标链接返回了网页（HTML）而非 SKILL.md 文本，请检查是否为 Raw 直链');
      }
      const tailName = (resp.url || normalized).split('/').filter(Boolean).pop() || 'SKILL.md';
      const parsed = parseSkillPackage(raw, tailName);
      stageParsedDraft(parsed);
      setUrlInput('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '拉取远程 Skill 失败');
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleParsePasted = () => {
    try {
      const parsed = parseSkillPackage(pasteText, '粘贴的 Skill');
      stageParsedDraft(parsed);
      setPasteText('');
      setShowPasteBox(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '解析失败');
    }
  };

  const handleConfirmInstall = () => {
    if (!pendingDraft || !pendingDraft.name.trim() || !pendingDraft.prompt.trim()) return;
    const created: PromptSkill = {
      id: `skill_inst_${Date.now().toString(36)}`,
      name: pendingDraft.name.trim(),
      description: pendingDraft.description.trim() || '外部安装的 Skill',
      prompt: pendingDraft.prompt.trim(),
      category: pendingDraft.allowAgent ? 'agent' : 'custom',
      icon: pendingDraft.allowAgent ? 'Bot' : 'Sparkles',
      showInSlashMenu: pendingDraft.showInSlashMenu,
      showInSelectionBar: pendingDraft.showInSelectionBar,
      showInContextMenu: pendingDraft.showInContextMenu,
      isAgentSkill: pendingDraft.allowAgent,
      createdAt: Date.now(),
    };
    onUpdateSkills([created, ...skills]);
    setPendingDraft(null);
    onCloseImporter();
    setSubView('installed');
    onNotify(`已安装「${created.name}」`);
  };

  const handleToggleMarketSkill = (entry: CuratedSkillEntry) => {
    if (installedIds.has(entry.id)) {
      onUpdateSkills(skills.filter((s) => s.id !== entry.id));
      onNotify(`已卸载「${entry.name}」`);
      return;
    }
    const created: PromptSkill = {
      id: entry.id,
      name: entry.name,
      description: entry.description,
      prompt: entry.prompt,
      category: entry.isAgentSkill ? 'agent' : 'custom',
      icon: entry.isAgentSkill ? 'Bot' : 'Sparkles',
      showInSlashMenu: true,
      showInSelectionBar: Boolean(entry.showInSelectionBar),
      showInContextMenu: Boolean(entry.showInContextMenu),
      isAgentSkill: Boolean(entry.isAgentSkill),
      createdAt: Date.now(),
    };
    onUpdateSkills([created, ...skills]);
    onNotify(`已安装「${entry.name}」`);
  };

  const handleExportOne = (skill: PromptSkill) => {
    const md = exportSkillToMarkdown(skill);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = skill.name.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 32) || 'skill';
    a.download = `${slug}-SKILL.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify(`已导出 ${slug}-SKILL.md`);
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.json,.txt"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleFileUpload(e.target.files);
          e.target.value = '';
        }}
      />

      {/* On-Demand External Importer Drawer */}
      {showImporter && !pendingDraft && (
        <div className="card" style={{ borderColor: 'var(--accent)', gap: 10 }}>
          <div className="row-between">
            <strong style={{ fontSize: 12.8 }}>导入外部 Skill（SKILL.md / JSON / GitHub）</strong>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={onCloseImporter}
            >
              <X size={13} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="field-input"
              placeholder="粘贴 GitHub SKILL.md 或 Raw 链接…"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  void handleFetchUrl();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-xs"
              style={{ height: 34 }}
              disabled={fetchingUrl || !urlInput.trim()}
              onClick={() => void handleFetchUrl()}
            >
              {fetchingUrl ? <Loader2 size={12} className="spin" /> : <Link2 size={12} />}
              拉取
            </button>
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={12} />
              本地文件
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => setShowPasteBox((v) => !v)}
            >
              <FileText size={12} />
              {showPasteBox ? '收起粘贴框' : '粘贴原文'}
            </button>
          </div>

          {showPasteBox && (
            <div className="field-group">
              <textarea
                className="field-textarea"
                rows={4}
                placeholder={'---\nname: 论文精读\ndescription: 拆解核心方法与实验\n---\n请按结构精读当前网页…'}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-accent btn-xs"
                  disabled={!pasteText.trim()}
                  onClick={handleParsePasted}
                >
                  解析并预览
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pending Install Preview Card */}
      {pendingDraft && (
        <div className="card" style={{ borderColor: 'var(--accent)', gap: 10 }}>
          <div className="row-between">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <PackagePlus size={14} style={{ color: 'var(--accent)' }} />
              <strong style={{ fontSize: 13 }}>确认安装 Skill</strong>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={() => setPendingDraft(null)}
            >
              <X size={13} />
            </button>
          </div>

          {pendingDraft.hasShellWarning && (
            <div className="skill-safety-notice">
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>含本地命令行描述；浏览器仅导入提示词与流程，不会执行电脑终端脚本。</span>
            </div>
          )}

          <div className="field-group">
            <label className="field-label">名称</label>
            <input
              className="field-input"
              value={pendingDraft.name}
              onChange={(e) => setPendingDraft({ ...pendingDraft, name: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label className="field-label">简短说明</label>
            <input
              className="field-input"
              value={pendingDraft.description}
              onChange={(e) => setPendingDraft({ ...pendingDraft, description: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label className="field-label">指令正文</label>
            <textarea
              className="field-textarea"
              rows={3}
              value={pendingDraft.prompt}
              onChange={(e) => setPendingDraft({ ...pendingDraft, prompt: e.target.value })}
            />
          </div>

          <div className="row-between">
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>允许整页 Agent 操控</span>
            <button
              type="button"
              className={`switch ${pendingDraft.allowAgent ? 'on' : ''}`}
              onClick={() =>
                setPendingDraft({ ...pendingDraft, allowAgent: !pendingDraft.allowAgent })
              }
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn btn-xs" onClick={() => setPendingDraft(null)}>
              取消
            </button>
            <button type="button" className="btn btn-primary btn-xs" onClick={handleConfirmInstall}>
              确认安装
            </button>
          </div>
        </div>
      )}

      {/* Clean Quiet Sub-Switch: Market vs Installed */}
      <div className="row-between" style={{ padding: '0 2px' }}>
        <div className="quiet-subtabs">
          <button
            type="button"
            className={`quiet-subtab ${subView === 'market' ? 'active' : ''}`}
            onClick={() => setSubView('market')}
          >
            精选市场 ({CURATED_SKILL_CATALOG.length})
          </button>
          <button
            type="button"
            className={`quiet-subtab ${subView === 'installed' ? 'active' : ''}`}
            onClick={() => setSubView('installed')}
          >
            已安装 ({skills.length})
          </button>
        </div>
      </div>

      {subView === 'market' ? (
        <div className="settings-section">
          <div className="skill-tag-filter-row">
            {marketTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`skill-tag-pill ${marketTag === tag ? 'active' : ''}`}
                onClick={() => setMarketTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>

          <div className="inset-list">
            {filteredMarket.map((entry) => {
              const installed = installedIds.has(entry.id);
              return (
                <div key={entry.id} className="inset-row">
                  <div className="inset-row-main">
                    <div className="inset-row-title">
                      {entry.isAgentSkill ? (
                        <Bot size={13} style={{ color: 'var(--shield)', flexShrink: 0 }} />
                      ) : (
                        <Sparkles size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                      )}
                      <span>{entry.name}</span>
                    </div>
                    <div className="inset-row-sub">{entry.description}</div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-xs ${installed ? '' : 'btn-accent'}`}
                    style={{ height: 24, padding: '0 9px', fontSize: 11.4 }}
                    onClick={() => handleToggleMarketSkill(entry)}
                  >
                    {installed ? (
                      <>
                        <Check size={11} /> 已装
                      </>
                    ) : (
                      '安装'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="settings-section">
          {skills.length === 0 ? (
            <div className="inset-empty-card" style={{ padding: '24px 14px' }}>
              <div style={{ fontSize: 12.2, color: 'var(--ink-subtle)' }}>
                暂无已安装技能，可从「精选市场」安装或点右上角「导入 Skill」
              </div>
            </div>
          ) : (
          <div className="inset-list">
            {skills.map((skill) => (
              <div key={skill.id} className="inset-row">
                <div className="inset-row-main">
                  <div className="inset-row-title">
                    <span>{skill.name}</span>
                    {skill.isAgentSkill && <span className="badge-amber">Agent</span>}
                  </div>
                  <div className="inset-row-sub selectable-text">{skill.description}</div>
                </div>
                <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 25, height: 25 }}
                    title="导出 SKILL.md"
                    onClick={() => handleExportOne(skill)}
                  >
                    <Download size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 25, height: 25 }}
                    title="移除"
                    onClick={() => {
                      onUpdateSkills(skills.filter((s) => s.id !== skill.id));
                      onNotify(`已移除「${skill.name}」`);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      )}
    </>
  );
};
