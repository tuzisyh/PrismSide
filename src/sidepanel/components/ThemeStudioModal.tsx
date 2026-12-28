import React, { useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_APPEARANCE,
  QUICK_ACCENT_COLORS,
  THEME_PRESETS,
  type ThemePreset,
} from '../../shared/themes';
import type { AppSettings, ThemeAppearanceConfig } from '../../shared/types';

interface ThemeStudioModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => void;
}

function compressWallpaper(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('无效的图片格式'));
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const ThemePreviewCard: React.FC<{
  preset: ThemePreset;
  selected: boolean;
  onSelect: () => void;
}> = ({ preset, selected, onSelect }) => {
  const t = preset.tokens;
  return (
    <button
      type="button"
      className={`theme-swatch-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
    >
      {/* Live miniature UI preview rendered with the preset's actual palette */}
      <div
        className="theme-mini-stage"
        style={{
          background: `${t.ambientBg}, ${t.canvas}`,
          borderColor: t.hairline,
        }}
      >
        <div className="theme-mini-top">
          <span className="theme-mini-dot" style={{ background: t.surface, borderColor: t.hairline }} />
          <span className="theme-mini-dot" style={{ background: t.surface, borderColor: t.hairline }} />
          <span
            className="theme-mini-mode"
            style={{ color: t.inkMuted }}
            title={preset.mode === 'dark' ? '深色' : '浅色'}
          >
            {preset.mode === 'dark' ? <Moon size={10} /> : <Sun size={10} />}
          </span>
        </div>

        <div className="theme-mini-body">
          <div
            className="theme-mini-bubble"
            style={{ background: t.userBubbleBg, borderColor: t.userBubbleBorder }}
          />
          <div className="theme-mini-lines">
            <span style={{ background: t.ink, opacity: 0.42, width: '74%' }} />
            <span style={{ background: t.inkMuted, opacity: 0.34, width: '48%' }} />
          </div>
        </div>

        <div
          className="theme-mini-composer"
          style={{ background: t.surface, borderColor: t.hairline }}
        >
          <span style={{ background: t.surfaceTonal, width: 18, height: 3.5, borderRadius: 99 }} />
          <span style={{ background: t.accent, width: 8, height: 8, borderRadius: 99 }} />
        </div>
      </div>

      <div className="theme-swatch-meta">
        <div className="theme-swatch-name-row">
          <span className="theme-swatch-name">{preset.name}</span>
          {selected && (
            <span className="theme-check-pill">
              <Check size={10} />
            </span>
          )}
        </div>
      </div>
    </button>
  );
};

export const ThemeStudioModal: React.FC<ThemeStudioModalProps> = ({
  open,
  settings,
  onClose,
  onUpdateSettings,
}) => {
  const [section, setSection] = useState<'presets' | 'customize'>('presets');
  const [modeFilter, setModeFilter] = useState<'all' | 'light' | 'dark'>('all');
  const wallpaperInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const appearance = settings.appearance;

  const patchAppearance = (patch: Partial<ThemeAppearanceConfig>) => {
    const nextAppearance = { ...appearance, ...patch };
    const matchedPreset = THEME_PRESETS.find((p) => p.id === nextAppearance.presetId);
    onUpdateSettings({
      ...settings,
      theme: matchedPreset ? matchedPreset.mode : settings.theme,
      appearance: nextAppearance,
    });
  };

  const filteredPresets = THEME_PRESETS.filter((p) =>
    modeFilter === 'all' ? true : p.mode === modeFilter,
  );

  const handleWallpaperPick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressWallpaper(file);
      patchAppearance({
        wallpaperDataUrl: dataUrl,
        surfaceStyle: 'glass',
      });
    } catch {
      // ignore invalid image
    }
  };

  return (
    <div
      className="theme-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="theme-modal-sheet">
        <div className="theme-sheet-handle" />
        <div className="theme-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Palette size={15} style={{ color: 'var(--accent)' }} />
            <strong style={{ fontSize: 13.5 }}>主题与外观</strong>
            <span className="badge-teal">上方实时预览</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              title="恢复默认主题"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  theme: 'light',
                  fontSize: 'md',
                  appearance: { ...DEFAULT_APPEARANCE },
                })
              }
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              title="关闭"
              onClick={onClose}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="theme-modal-tabs">
          <button
            type="button"
            className={`theme-seg-btn ${section === 'presets' ? 'active' : ''}`}
            onClick={() => setSection('presets')}
          >
            <Sparkles size={12} />
            精选主题 ({THEME_PRESETS.length})
          </button>
          <button
            type="button"
            className={`theme-seg-btn ${section === 'customize' ? 'active' : ''}`}
            onClick={() => setSection('customize')}
          >
            <Palette size={12} />
            自定义配色 · 材质 · 壁纸
          </button>
        </div>

        <div className="theme-modal-body">
          {section === 'presets' ? (
            <>
              <div className="row-between" style={{ marginBottom: 2 }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-subtle)' }}>
                  点击即生效，上方同步预览
                </span>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {(
                    [
                      ['all', '全部'],
                      ['light', '浅色'],
                      ['dark', '深色'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`btn btn-xs ${modeFilter === val ? 'btn-primary' : ''}`}
                      style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                      onClick={() => setModeFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="theme-swatch-grid">
                {filteredPresets.map((preset) => (
                  <ThemePreviewCard
                    key={preset.id}
                    preset={preset}
                    selected={appearance.presetId === preset.id}
                    onSelect={() =>
                      patchAppearance({
                        presetId: preset.id,
                        customAccent: '',
                      })
                    }
                  />
                ))}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Accent Color */}
              <div className="theme-custom-section">
                <div className="field-label">
                  <span>主强调色（覆盖当前主题点缀色）</span>
                  {appearance.customAccent && (
                    <button
                      type="button"
                      className="msg-action-btn"
                      style={{ padding: '1px 6px', fontSize: 11 }}
                      onClick={() => patchAppearance({ customAccent: '' })}
                    >
                      跟随主题原色
                    </button>
                  )}
                </div>
                <div className="accent-swatch-row">
                  {QUICK_ACCENT_COLORS.map((c) => {
                    const active = appearance.customAccent.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        className={`accent-dot-btn ${active ? 'active' : ''}`}
                        style={{ background: c.hex }}
                        title={c.name}
                        onClick={() => patchAppearance({ customAccent: c.hex })}
                      >
                        {active && <Check size={11} color="#fff" />}
                      </button>
                    );
                  })}
                  <label className="accent-custom-picker" title="自定义任意颜色">
                    <input
                      type="color"
                      value={appearance.customAccent || '#c86442'}
                      onChange={(e) => patchAppearance({ customAccent: e.target.value })}
                    />
                    <span>自选</span>
                  </label>
                </div>
              </div>

              {/* Surface Material */}
              <div className="theme-custom-section">
                <span className="field-label">界面材质质感</span>
                <div className="option-pill-grid-3">
                  {(
                    [
                      ['glass', '磨砂毛玻璃'],
                      ['crisp', '纸感层次'],
                      ['minimal', '极简扁平'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`option-tile-btn ${appearance.surfaceStyle === val ? 'active' : ''}`}
                      onClick={() => patchAppearance({ surfaceStyle: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Corner Radius & Font Pairing */}
              <div className="theme-custom-section">
                <span className="field-label">圆角形态</span>
                <div className="option-pill-grid-3">
                  {(
                    [
                      ['sharp', '利落直角'],
                      ['balanced', '适中舒适'],
                      ['rounded', '灵动圆润'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`option-tile-btn ${appearance.radiusStyle === val ? 'active' : ''}`}
                      onClick={() => patchAppearance({ radiusStyle: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="theme-custom-section">
                <span className="field-label">字体与阅读风格</span>
                <div className="option-pill-grid-3">
                  {(
                    [
                      ['editorial', '书卷混排'],
                      ['modern', '现代无衬线'],
                      ['mono', '极客等宽'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`option-tile-btn ${appearance.fontStyle === val ? 'active' : ''}`}
                      onClick={() => patchAppearance({ fontStyle: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="theme-custom-section">
                <span className="field-label">AI 回复排布 & 字号</span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['editorial', '无边框编辑流'],
                      ['carded', '卡片气泡流'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`option-tile-btn ${appearance.messageStyle === val ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => patchAppearance({ messageStyle: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="option-pill-grid-3" style={{ marginTop: 4 }}>
                  {(
                    [
                      ['sm', '紧凑字号'],
                      ['md', '标准字号'],
                      ['lg', '舒适大字'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`option-tile-btn ${settings.fontSize === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ ...settings, fontSize: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="theme-custom-section">
                <div className="field-label">
                  <span>内容阅读宽度（居中留白，降低长文阅读疲劳）</span>
                </div>
                <div className="option-pill-grid-4">
                  {(
                    [
                      ['narrow', '紧凑居中'],
                      ['standard', '舒适居中'],
                      ['wide', '宽屏阅读'],
                      ['full', '铺满全宽'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`option-tile-btn ${(appearance.contentWidth || 'standard') === val ? 'active' : ''}`}
                      onClick={() => patchAppearance({ contentWidth: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ambient Glow & Custom Wallpaper */}
              <div className="theme-custom-section">
                <div className="row-between">
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>柔和氛围渐变光晕</span>
                  <button
                    type="button"
                    className={`switch ${appearance.ambientGlow ? 'on' : ''}`}
                    onClick={() => patchAppearance({ ambientGlow: !appearance.ambientGlow })}
                  />
                </div>

                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handleWallpaperPick(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="row-between" style={{ marginTop: 4 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>自定义背景壁纸</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => wallpaperInputRef.current?.click()}
                    >
                      <ImagePlus size={12} />
                      {appearance.wallpaperDataUrl ? '更换图片' : '上传壁纸'}
                    </button>
                    {appearance.wallpaperDataUrl && (
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={() => patchAppearance({ wallpaperDataUrl: '' })}
                      >
                        <Trash2 size={12} />
                        清除
                      </button>
                    )}
                  </div>
                </div>

                {appearance.wallpaperDataUrl && (
                  <>
                    <div className="field-group" style={{ marginTop: 4 }}>
                      <div className="field-label">
                        <span>壁纸可见度</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>
                          {Math.round(appearance.wallpaperOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.06}
                        max={0.55}
                        step={0.02}
                        value={appearance.wallpaperOpacity}
                        onChange={(e) =>
                          patchAppearance({ wallpaperOpacity: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="field-group">
                      <div className="field-label">
                        <span>壁纸柔和模糊</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>
                          {appearance.wallpaperBlur}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={2}
                        value={appearance.wallpaperBlur}
                        onChange={(e) =>
                          patchAppearance({ wallpaperBlur: Number(e.target.value) })
                        }
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
