import React, { useEffect, useRef, useState } from 'react';
import {
  AtSign,
  Camera,
  Crop,
  Paperclip,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BrowserControlMode } from '../../shared/types';

interface RadialPaletteMenuProps {
  browserControlMode: BrowserControlMode;
  hasSyncedImage: boolean;
  hasAttachments: boolean;
  extraTabsCount: number;
  onStartRegionCrop: () => void;
  onCaptureScreen: () => void;
  onUploadFileOrImage: () => void;
  onOpenTabs: () => void;
  onOpenSkills: () => void;
  onCycleControlMode: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  sub?: string;
  angleDeg: number;
  icon: React.ReactNode;
  lit?: 'accent' | 'shield';
  onClick: () => void;
}

const RADIUS_PX = 104;

export const RadialPaletteMenu: React.FC<RadialPaletteMenuProps> = ({
  browserControlMode,
  hasSyncedImage,
  hasAttachments,
  extraTabsCount,
  onStartRegionCrop,
  onCaptureScreen,
  onUploadFileOrImage,
  onOpenTabs,
  onOpenSkills,
  onCycleControlMode,
}) => {
  const [open, setOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleEnter = () => {
    cancelClose();
    setOpen(true);
  };

  const handleLeave = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      setHoveredId(null);
    }, 180);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setHoveredId(null);
      }
    };
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHoveredId(null);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
    };
  }, [open]);

  useEffect(() => () => cancelClose(), []);

  const shieldModeLabel =
    browserControlMode === 'auto'
      ? '操控 · 全权自主'
      : browserControlMode === 'ask'
        ? '操控 · 写入确认'
        : '操控 · 已关闭';

  const ShieldGlyph =
    browserControlMode === 'auto'
      ? ShieldAlert
      : browserControlMode === 'ask'
        ? ShieldCheck
        : Shield;

  const items: PaletteItem[] = [
    {
      id: 'crop',
      label: '框选画面',
      sub: 'Alt+A',
      angleDeg: -96,
      icon: <Crop size={14.5} />,
      lit: hasSyncedImage ? 'accent' : undefined,
      onClick: () => {
        setOpen(false);
        onStartRegionCrop();
      },
    },
    {
      id: 'screen',
      label: '整屏截图',
      angleDeg: -76,
      icon: <Camera size={14.5} />,
      onClick: () => {
        setOpen(false);
        onCaptureScreen();
      },
    },
    {
      id: 'upload',
      label: '上传图文',
      angleDeg: -56,
      icon: <Paperclip size={14.5} />,
      lit: hasAttachments ? 'accent' : undefined,
      onClick: () => {
        setOpen(false);
        onUploadFileOrImage();
      },
    },
    {
      id: 'tabs',
      label: extraTabsCount > 0 ? `标签页 (${extraTabsCount})` : '引用标签',
      sub: '@',
      angleDeg: -36,
      icon: <AtSign size={14.5} />,
      lit: extraTabsCount > 0 ? 'accent' : undefined,
      onClick: () => {
        setOpen(false);
        onOpenTabs();
      },
    },
    {
      id: 'skills',
      label: '快捷技能',
      sub: '/',
      angleDeg: -16,
      icon: <Sparkles size={14.5} />,
      onClick: () => {
        setOpen(false);
        onOpenSkills();
      },
    },
    {
      id: 'shield',
      label: shieldModeLabel,
      sub: '点击切换',
      angleDeg: 4,
      icon: <ShieldGlyph size={14.5} />,
      lit: browserControlMode !== 'off' ? 'shield' : undefined,
      onClick: () => {
        // Keep palette open briefly so user sees the mode change immediately
        onCycleControlMode();
      },
    },
  ];

  const hoveredItem = items.find((i) => i.id === hoveredId) || null;

  return (
    <div
      ref={wrapRef}
      className={`radial-palette-wrap ${open ? 'open' : ''}`}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {/* Translucent frosted quarter-arc canopy (doubles as a gap-free hover safe zone) */}
      <div className="radial-palette-canopy" aria-hidden="true" />

      {/* Center readout pill showing the hovered orb's name inside the arc */}
      <div className={`radial-palette-readout ${open ? 'visible' : ''}`}>
        <span>{hoveredItem ? hoveredItem.label : '工具盘'}</span>
        {hoveredItem?.sub && <kbd>{hoveredItem.sub}</kbd>}
      </div>

      {/* Bloomed Radial Palette Orbs */}
      <div className="radial-orb-layer" role="menu" aria-label="快捷工具调色盘">
        {items.map((item, idx) => {
          const rad = (item.angleDeg * Math.PI) / 180;
          const tx = Math.round(Math.cos(rad) * RADIUS_PX);
          const ty = Math.round(Math.sin(rad) * RADIUS_PX);
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`radial-orb-btn ${item.lit ? `lit-${item.lit}` : ''} ${hoveredId === item.id ? 'hovered' : ''}`}
              style={
                {
                  '--tx': `${tx}px`,
                  '--ty': `${ty}px`,
                  '--delay': `${idx * 22}ms`,
                } as React.CSSProperties
              }
              title={item.label}
              tabIndex={open ? 0 : -1}
              onMouseEnter={() => setHoveredId(item.id)}
              onMouseLeave={() => setHoveredId((cur) => (cur === item.id ? null : cur))}
              onFocus={() => {
                setOpen(true);
                setHoveredId(item.id);
              }}
              onClick={(e) => {
                e.stopPropagation();
                item.onClick();
              }}
            >
              {item.icon}
            </button>
          );
        })}
      </div>

      {/* Collapsed Center Orbital Trigger: Precision SVG Orbital Rosette Medallion */}
      <button
        type="button"
        className={`radial-core-trigger ${open ? 'open' : ''}`}
        title="悬停或点击展开工具调色盘"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          className="radial-orbit-svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <g className="radial-orbit-ring-group">
            <circle
              cx="12"
              cy="12"
              r="8.4"
              stroke="currentColor"
              strokeWidth="1.15"
              strokeOpacity="0.28"
              strokeDasharray="2.3 3.2"
              strokeLinecap="round"
            />
            <circle
              cx="6.06"
              cy="6.06"
              r="1.35"
              fill={hasSyncedImage || hasAttachments || extraTabsCount > 0 ? 'var(--accent)' : 'currentColor'}
              fillOpacity={hasSyncedImage || hasAttachments || extraTabsCount > 0 ? '0.92' : '0.48'}
            />
            <circle cx="17.94" cy="6.06" r="1.35" fill="currentColor" fillOpacity="0.48" />
            <circle cx="6.06" cy="17.94" r="1.35" fill="currentColor" fillOpacity="0.48" />
            <circle
              cx="17.94"
              cy="17.94"
              r="1.35"
              fill={browserControlMode !== 'off' ? 'var(--shield)' : 'currentColor'}
              fillOpacity={browserControlMode !== 'off' ? '0.88' : '0.48'}
            />
          </g>
          <g className="radial-orbit-plus">
            <path
              d="M9.3 12H14.7M12 9.3V14.7"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </button>
    </div>
  );
};
