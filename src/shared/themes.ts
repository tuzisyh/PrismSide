import type { ThemeAppearanceConfig } from './types';

export interface ThemePreset {
  id: string;
  name: string;
  englishName: string;
  mode: 'light' | 'dark';
  tagline: string;
  swatches: [string, string, string]; // [canvas, surface, accent]
  tokens: {
    canvas: string;
    surface: string;
    surfaceGlass: string;
    surfaceSubtle: string;
    surfaceTonal: string;
    floatingBtnBg: string;
    topFadeSolid: string;
    ink: string;
    inkMuted: string;
    inkSubtle: string;
    primary: string;
    primaryHover: string;
    onPrimary: string;
    accent: string;
    accentBright: string;
    accentTint: string;
    ambientBg: string;
    hairline: string;
    hairlineSoft: string;
    userBubbleBg: string;
    userBubbleBorder: string;
    shield: string;
    shieldBg: string;
    shieldBorder: string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'pure-minimal',
    name: '纯净素白',
    englishName: 'Pure Minimal',
    mode: 'light',
    tagline: '通透中性冷白与深墨石墨，久看不腻的经典极简',
    swatches: ['#fafafa', '#ffffff', '#0f766e'],
    tokens: {
      canvas: '#fafafa',
      surface: '#ffffff',
      surfaceGlass: 'rgba(255, 255, 255, 0.8)',
      surfaceSubtle: '#f3f4f6',
      surfaceTonal: '#e7e9ed',
      floatingBtnBg: 'rgba(255, 255, 255, 0.88)',
      topFadeSolid: '#fafafa',
      ink: '#17191c',
      inkMuted: '#586069',
      inkSubtle: '#8c959f',
      primary: '#181a1f',
      primaryHover: '#30343d',
      onPrimary: '#ffffff',
      accent: '#0f766e',
      accentBright: '#14b8a6',
      accentTint: 'rgba(15, 118, 110, 0.1)',
      ambientBg:
        'radial-gradient(ellipse 85% 42% at 80% -12%, rgba(20, 184, 166, 0.08), transparent 68%), radial-gradient(ellipse 70% 42% at 12% 106%, rgba(59, 130, 246, 0.06), transparent 65%)',
      hairline: '#e3e6ea',
      hairlineSoft: '#eef0f3',
      userBubbleBg: '#f1f3f6',
      userBubbleBorder: '#e5e8ed',
      shield: '#b45309',
      shieldBg: 'rgba(180, 83, 9, 0.1)',
      shieldBorder: 'rgba(180, 83, 9, 0.28)',
    },
  },
  {
    id: 'graphite-pro',
    name: '静谧石墨',
    englishName: 'Graphite Pro',
    mode: 'dark',
    tagline: '低饱和丝绒深灰与克制高对比，柔和不刺眼',
    swatches: ['#14161a', '#1c1f24', '#5e9eff'],
    tokens: {
      canvas: '#14161a',
      surface: '#1b1e24',
      surfaceGlass: 'rgba(27, 30, 36, 0.78)',
      surfaceSubtle: '#23272f',
      surfaceTonal: '#2c313b',
      floatingBtnBg: 'rgba(30, 34, 42, 0.85)',
      topFadeSolid: '#14161a',
      ink: '#eceff4',
      inkMuted: '#9aa3b2',
      inkSubtle: '#697282',
      primary: '#eceff4',
      primaryHover: '#ffffff',
      onPrimary: '#14161a',
      accent: '#5e9eff',
      accentBright: '#8ab8ff',
      accentTint: 'rgba(94, 158, 255, 0.15)',
      ambientBg:
        'radial-gradient(ellipse 85% 40% at 50% -14%, rgba(94, 158, 255, 0.11), transparent 68%)',
      hairline: '#2e333e',
      hairlineSoft: '#232831',
      userBubbleBg: '#232730',
      userBubbleBorder: '#2f3542',
      shield: '#e6a756',
      shieldBg: 'rgba(230, 167, 86, 0.15)',
      shieldBorder: 'rgba(230, 167, 86, 0.36)',
    },
  },
  {
    id: 'warm-paper',
    name: '暖纸陶土',
    englishName: 'Warm Paper',
    mode: 'light',
    tagline: '温暖米白纸感与陶土暖橙，如书桌阅读般舒适',
    swatches: ['#faf8f4', '#ffffff', '#c86442'],
    tokens: {
      canvas: '#faf8f4',
      surface: '#ffffff',
      surfaceGlass: 'rgba(255, 253, 249, 0.78)',
      surfaceSubtle: '#f2eee6',
      surfaceTonal: '#e8e2d7',
      floatingBtnBg: 'rgba(255, 253, 249, 0.86)',
      topFadeSolid: '#faf8f4',
      ink: '#211d18',
      inkMuted: '#63594d',
      inkSubtle: '#998e80',
      primary: '#241f1a',
      primaryHover: '#3d352d',
      onPrimary: '#faf8f4',
      accent: '#c86442',
      accentBright: '#de7c5a',
      accentTint: 'rgba(200, 100, 66, 0.12)',
      ambientBg:
        'radial-gradient(ellipse 85% 45% at 80% -10%, rgba(222, 124, 90, 0.15), transparent 68%), radial-gradient(ellipse 70% 45% at 10% 105%, rgba(217, 165, 92, 0.12), transparent 65%)',
      hairline: '#e3dcd0',
      hairlineSoft: '#ede7dc',
      userBubbleBg: '#f2ece1',
      userBubbleBorder: '#e5ddd0',
      shield: '#b85c34',
      shieldBg: 'rgba(184, 92, 52, 0.12)',
      shieldBorder: 'rgba(184, 92, 52, 0.32)',
    },
  },
  {
    id: 'aurora-night',
    name: '极光星夜',
    englishName: 'Aurora Night',
    mode: 'dark',
    tagline: '深邃夜空暗底配极光紫蓝微光，精密科技感',
    swatches: ['#0e1118', '#171c28', '#7c82ff'],
    tokens: {
      canvas: '#0e1118',
      surface: '#161b26',
      surfaceGlass: 'rgba(22, 27, 38, 0.74)',
      surfaceSubtle: '#1e2534',
      surfaceTonal: '#283145',
      floatingBtnBg: 'rgba(24, 30, 44, 0.82)',
      topFadeSolid: '#0e1118',
      ink: '#eef2fa',
      inkMuted: '#9aa6bd',
      inkSubtle: '#68748c',
      primary: '#7c82ff',
      primaryHover: '#9297ff',
      onPrimary: '#ffffff',
      accent: '#7c82ff',
      accentBright: '#9fa4ff',
      accentTint: 'rgba(124, 130, 255, 0.16)',
      ambientBg:
        'radial-gradient(ellipse 90% 42% at 50% -12%, rgba(124, 130, 255, 0.22), transparent 68%), radial-gradient(ellipse 65% 40% at 95% 95%, rgba(56, 189, 248, 0.14), transparent 65%)',
      hairline: '#283145',
      hairlineSoft: '#1f2636',
      userBubbleBg: '#1d2434',
      userBubbleBorder: '#2a344b',
      shield: '#9c9fff',
      shieldBg: 'rgba(156, 159, 255, 0.16)',
      shieldBorder: 'rgba(156, 159, 255, 0.38)',
    },
  },
  {
    id: 'sky-mist',
    name: '清透天青',
    englishName: 'Sky Mist',
    mode: 'light',
    tagline: '纯净白纸与柔和天青微光，明朗呼吸感',
    swatches: ['#f7faff', '#ffffff', '#2563eb'],
    tokens: {
      canvas: '#f7faff',
      surface: '#ffffff',
      surfaceGlass: 'rgba(255, 255, 255, 0.78)',
      surfaceSubtle: '#eef4fc',
      surfaceTonal: '#e1ebf8',
      floatingBtnBg: 'rgba(255, 255, 255, 0.85)',
      topFadeSolid: '#f7faff',
      ink: '#0f2338',
      inkMuted: '#4d657d',
      inkSubtle: '#879cb0',
      primary: '#1d4ed8',
      primaryHover: '#2563eb',
      onPrimary: '#ffffff',
      accent: '#2563eb',
      accentBright: '#60a5fa',
      accentTint: 'rgba(37, 99, 235, 0.11)',
      ambientBg:
        'radial-gradient(ellipse 90% 45% at 25% -10%, rgba(96, 165, 250, 0.2), transparent 66%), radial-gradient(ellipse 75% 45% at 90% 100%, rgba(56, 189, 248, 0.14), transparent 65%)',
      hairline: '#d9e4f2',
      hairlineSoft: '#e7eef8',
      userBubbleBg: '#eaf2fe',
      userBubbleBorder: '#d7e6fc',
      shield: '#0284c7',
      shieldBg: 'rgba(2, 132, 199, 0.11)',
      shieldBorder: 'rgba(2, 132, 199, 0.32)',
    },
  },
  {
    id: 'matte-obsidian',
    name: '哑光墨黑',
    englishName: 'Matte Obsidian',
    mode: 'dark',
    tagline: '克制沉静的纯黑护眼画布，专注深度思考',
    swatches: ['#181818', '#232323', '#e5a94c'],
    tokens: {
      canvas: '#181818',
      surface: '#222222',
      surfaceGlass: 'rgba(34, 34, 34, 0.78)',
      surfaceSubtle: '#2b2b2b',
      surfaceTonal: '#353535',
      floatingBtnBg: 'rgba(38, 38, 38, 0.84)',
      topFadeSolid: '#181818',
      ink: '#ededed',
      inkMuted: '#a6a6a6',
      inkSubtle: '#737373',
      primary: '#ededed',
      primaryHover: '#ffffff',
      onPrimary: '#161616',
      accent: '#e5a94c',
      accentBright: '#f2c172',
      accentTint: 'rgba(229, 169, 76, 0.15)',
      ambientBg:
        'radial-gradient(ellipse 80% 35% at 50% -15%, rgba(229, 169, 76, 0.08), transparent 65%)',
      hairline: '#343434',
      hairlineSoft: '#2a2a2a',
      userBubbleBg: '#2a2a2a',
      userBubbleBorder: '#363636',
      shield: '#e5a94c',
      shieldBg: 'rgba(229, 169, 76, 0.16)',
      shieldBorder: 'rgba(229, 169, 76, 0.42)',
    },
  },
  {
    id: 'emerald-zen',
    name: '森语翡翠',
    englishName: 'Emerald Zen',
    mode: 'dark',
    tagline: '深松绿暗底与清透翡翠光，深夜编程与研读',
    swatches: ['#0c1512', '#13211c', '#22c58b'],
    tokens: {
      canvas: '#0c1512',
      surface: '#13211c',
      surfaceGlass: 'rgba(19, 33, 28, 0.76)',
      surfaceSubtle: '#1a2c26',
      surfaceTonal: '#223830',
      floatingBtnBg: 'rgba(20, 35, 30, 0.84)',
      topFadeSolid: '#0c1512',
      ink: '#e7f4ee',
      inkMuted: '#94b3a6',
      inkSubtle: '#617f73',
      primary: '#22c58b',
      primaryHover: '#34d399',
      onPrimary: '#071b14',
      accent: '#22c58b',
      accentBright: '#5eead4',
      accentTint: 'rgba(34, 197, 139, 0.16)',
      ambientBg:
        'radial-gradient(ellipse 85% 42% at 75% -12%, rgba(34, 197, 139, 0.2), transparent 68%), radial-gradient(ellipse 70% 40% at 10% 105%, rgba(20, 184, 166, 0.13), transparent 65%)',
      hairline: '#233a32',
      hairlineSoft: '#1b2e27',
      userBubbleBg: '#192b24',
      userBubbleBorder: '#243d34',
      shield: '#2dd4bf',
      shieldBg: 'rgba(45, 212, 191, 0.15)',
      shieldBorder: 'rgba(45, 212, 191, 0.38)',
    },
  },
  {
    id: 'rose-quartz',
    name: '樱雾柔粉',
    englishName: 'Rose Quartz',
    mode: 'light',
    tagline: '轻盈樱花雾白配玫瑰珊瑚，柔和治愈气息',
    swatches: ['#fdf7f9', '#ffffff', '#d64d75'],
    tokens: {
      canvas: '#fdf7f9',
      surface: '#ffffff',
      surfaceGlass: 'rgba(255, 251, 253, 0.78)',
      surfaceSubtle: '#f8ebf0',
      surfaceTonal: '#f1dce4',
      floatingBtnBg: 'rgba(255, 250, 252, 0.86)',
      topFadeSolid: '#fdf7f9',
      ink: '#2d1c24',
      inkMuted: '#735663',
      inkSubtle: '#a68b97',
      primary: '#c9436b',
      primaryHover: '#d9557c',
      onPrimary: '#ffffff',
      accent: '#d64d75',
      accentBright: '#f07ca0',
      accentTint: 'rgba(214, 77, 117, 0.12)',
      ambientBg:
        'radial-gradient(ellipse 85% 45% at 85% -10%, rgba(240, 124, 160, 0.22), transparent 68%), radial-gradient(ellipse 70% 45% at 10% 100%, rgba(251, 182, 162, 0.16), transparent 65%)',
      hairline: '#ecd9e1',
      hairlineSoft: '#f4e6ec',
      userBubbleBg: '#f9eaf0',
      userBubbleBorder: '#efd8e2',
      shield: '#c9456d',
      shieldBg: 'rgba(201, 69, 109, 0.12)',
      shieldBorder: 'rgba(201, 69, 109, 0.32)',
    },
  },
  {
    id: 'cream-espresso',
    name: '奶油琥珀',
    englishName: 'Cream Espresso',
    mode: 'light',
    tagline: '燕麦拿铁暖底与焦糖琥珀，温暖复古手账风',
    swatches: ['#f5efe4', '#fffdf8', '#cf651d'],
    tokens: {
      canvas: '#f5efe4',
      surface: '#fffdf8',
      surfaceGlass: 'rgba(255, 253, 248, 0.8)',
      surfaceSubtle: '#ece3d3',
      surfaceTonal: '#e2d6c1',
      floatingBtnBg: 'rgba(255, 252, 244, 0.88)',
      topFadeSolid: '#f5efe4',
      ink: '#2b2117',
      inkMuted: '#6a5846',
      inkSubtle: '#9c8a76',
      primary: '#2e2217',
      primaryHover: '#473626',
      onPrimary: '#fffdf8',
      accent: '#cf651d',
      accentBright: '#e8833a',
      accentTint: 'rgba(207, 101, 29, 0.13)',
      ambientBg:
        'radial-gradient(ellipse 85% 42% at 20% -10%, rgba(232, 131, 58, 0.17), transparent 66%), radial-gradient(ellipse 70% 42% at 90% 105%, rgba(212, 163, 86, 0.16), transparent 65%)',
      hairline: '#dfd4c1',
      hairlineSoft: '#ebe2d3',
      userBubbleBg: '#ede3d2',
      userBubbleBorder: '#dfd3be',
      shield: '#b86c14',
      shieldBg: 'rgba(184, 108, 20, 0.14)',
      shieldBorder: 'rgba(184, 108, 20, 0.35)',
    },
  },
  {
    id: 'midnight-glass',
    name: '赛博流光',
    englishName: 'Midnight Glass',
    mode: 'dark',
    tagline: '午夜靛青底色与电光青紫流光，毛玻璃绝配',
    swatches: ['#090c17', '#131a30', '#22d3ee'],
    tokens: {
      canvas: '#090c17',
      surface: '#12182b',
      surfaceGlass: 'rgba(18, 24, 43, 0.68)',
      surfaceSubtle: '#1a223c',
      surfaceTonal: '#242f52',
      floatingBtnBg: 'rgba(20, 27, 48, 0.78)',
      topFadeSolid: '#090c17',
      ink: '#eaf6ff',
      inkMuted: '#94acc8',
      inkSubtle: '#617794',
      primary: '#22d3ee',
      primaryHover: '#5ce1f6',
      onPrimary: '#07141f',
      accent: '#22d3ee',
      accentBright: '#67e8f9',
      accentTint: 'rgba(34, 211, 238, 0.16)',
      ambientBg:
        'radial-gradient(ellipse 85% 45% at 15% -10%, rgba(34, 211, 238, 0.24), transparent 64%), radial-gradient(ellipse 80% 48% at 90% 100%, rgba(168, 85, 247, 0.22), transparent 65%)',
      hairline: '#253257',
      hairlineSoft: '#1b2542',
      userBubbleBg: '#17203a',
      userBubbleBorder: '#273661',
      shield: '#38bdf8',
      shieldBg: 'rgba(56, 189, 248, 0.16)',
      shieldBorder: 'rgba(56, 189, 248, 0.4)',
    },
  },
];

export const QUICK_ACCENT_COLORS = [
  { name: '陶土暖橙', hex: '#c86442' },
  { name: '极光靛紫', hex: '#7c82ff' },
  { name: '海洋青碧', hex: '#0d8a8a' },
  { name: '晴空钴蓝', hex: '#2563eb' },
  { name: '翡翠森绿', hex: '#16a374' },
  { name: '玫瑰珊瑚', hex: '#d64d75' },
  { name: '焦糖琥珀', hex: '#d97706' },
  { name: '电光冰青', hex: '#06b6d4' },
];

export const DEFAULT_APPEARANCE: ThemeAppearanceConfig = {
  presetId: 'pure-minimal',
  customAccent: '',
  surfaceStyle: 'minimal',
  radiusStyle: 'balanced',
  fontStyle: 'modern',
  messageStyle: 'editorial',
  contentWidth: 'standard',
  ambientGlow: false,
  wallpaperDataUrl: '',
  wallpaperOpacity: 0.18,
  wallpaperBlur: 8,
};

export function getThemePreset(presetId?: string): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === presetId) || THEME_PRESETS[0];
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(46, 181, 188, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function pickContrastingInk(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';
  // Relative WCAG luminance
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.42 ? '#111618' : '#ffffff';
}

function shiftHexBrightness(hex: string, delta: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n + delta)));
  return `#${[clamp(rgb[0]), clamp(rgb[1]), clamp(rgb[2])]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function applyThemeToDocument(
  root: HTMLElement,
  appearance: ThemeAppearanceConfig,
  fontSize: 'sm' | 'md' | 'lg',
): ThemePreset {
  const preset = getThemePreset(appearance.presetId);
  const t = preset.tokens;
  const accent = appearance.customAccent?.trim() || t.accent;
  const accentTint = appearance.customAccent?.trim()
    ? hexToRgba(accent, preset.mode === 'dark' ? 0.17 : 0.12)
    : t.accentTint;
  const onAccent = pickContrastingInk(accent);
  const accentHover = shiftHexBrightness(accent, preset.mode === 'dark' ? 18 : -16);

  root.dataset.theme = preset.mode;
  root.dataset.themePreset = preset.id;
  root.dataset.surfaceStyle = appearance.surfaceStyle;
  root.dataset.radiusStyle = appearance.radiusStyle;
  root.dataset.fontStyle = appearance.fontStyle;
  root.dataset.messageStyle = appearance.messageStyle;
  root.dataset.contentWidth = appearance.contentWidth || 'standard';
  root.dataset.fontSize = fontSize;
  root.dataset.hasWallpaper = appearance.wallpaperDataUrl ? 'true' : 'false';

  const vars: Record<string, string> = {
    '--canvas': t.canvas,
    '--surface': appearance.surfaceStyle === 'glass' ? t.surfaceGlass : t.surface,
    '--surface-solid': t.surface,
    '--surface-subtle': t.surfaceSubtle,
    '--surface-tonal': t.surfaceTonal,
    '--floating-btn-bg': t.floatingBtnBg,
    '--top-fade': `linear-gradient(to bottom, ${t.topFadeSolid} 48%, transparent)`,
    '--ink': t.ink,
    '--ink-muted': t.inkMuted,
    '--ink-subtle': t.inkSubtle,
    '--primary': appearance.customAccent?.trim() ? accent : t.primary,
    '--primary-hover': appearance.customAccent?.trim() ? accentHover : t.primaryHover,
    '--on-primary': appearance.customAccent?.trim() ? onAccent : t.onPrimary,
    '--accent': accent,
    '--on-accent': onAccent,
    '--accent-bright': appearance.customAccent?.trim() ? accentHover : t.accentBright,
    '--accent-tint': accentTint,
    '--ambient-bg': appearance.ambientGlow ? t.ambientBg : 'none',
    '--hairline': t.hairline,
    '--hairline-soft': t.hairlineSoft,
    '--user-bubble-bg': t.userBubbleBg,
    '--user-bubble-border': t.userBubbleBorder,
    '--shield': t.shield,
    '--shield-bg': t.shieldBg,
    '--shield-border': t.shieldBorder,
  };

  for (const [k, v] of Object.entries(vars)) {
    root.style.setProperty(k, v);
  }

  return preset;
}
