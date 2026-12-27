/**
 * Shared HMI Visual Design System, WCAG Contrast Math, Surface Inheritance Resolver,
 * Text-Fit Estimator, Readability Auditor, and Deterministic Auto-Fixer.
 *
 * Used by hwExportCompiler.ts, hmiGenerator.ts, hmiTemplates.ts, and toolRegistry.ts
 * so SVG previews, visual audits, and Haiwell 3.50.x .hwExport binaries stay in lockstep.
 */

import type {
  HaiwellTargetHardware,
  HmiEvidenceBasis,
  HmiIndustryDomain,
  HmiScreen,
  HmiScreenLevel,
  HmiThemeId,
  HmiVisualRole,
  HmiWidget,
  HmiWidgetType,
  TagDefinition,
} from './types';
import { inferHmiIndustryDomain } from './hmiDomainKnowledge';

export interface HmiThemeTokens {
  id: HmiThemeId;
  name: string;
  canvasBg: string;
  panelBg: string;
  panelBorder: string;
  panelHeaderBg: string;
  panelHeaderText: string;
  darkHeaderBg: string;
  darkHeaderBorder: string;
  darkHeaderText: string;
  cardBg: string;
  cardBorder: string;
  heroCardBg: string;
  heroCardBorder: string;
  dangerCardBg: string;
  dangerCardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accentPrimary: string;
  accentSuccess: string;
  accentWarning: string;
  accentDanger: string;
  navBg: string;
  navActiveBg: string;
  navText: string;
  clockBg: string;
  clockText: string;
}

export const HMI_THEMES: Record<HmiThemeId, HmiThemeTokens> = {
  ISA_101_LIGHT: {
    id: 'ISA_101_LIGHT',
    name: 'ISA-101 Light Industrial',
    canvasBg: '#F1F5F9',
    panelBg: '#FFFFFF',
    panelBorder: '#CBD5E1',
    panelHeaderBg: '#E2E8F0',
    panelHeaderText: '#0F172A',
    darkHeaderBg: '#1E293B',
    darkHeaderBorder: '#0F172A',
    darkHeaderText: '#F8FAFC',
    cardBg: '#FFFFFF',
    cardBorder: '#94A3B8',
    heroCardBg: '#EFF6FF',
    heroCardBorder: '#2563EB',
    dangerCardBg: '#FEF2F2',
    dangerCardBorder: '#DC2626',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    accentPrimary: '#0284C7',
    accentSuccess: '#16A34A',
    accentWarning: '#D97706',
    accentDanger: '#DC2626',
    navBg: '#334155',
    navActiveBg: '#0369A1',
    navText: '#FFFFFF',
    clockBg: '#1E293B',
    clockText: '#38BDF8',
  },
  CONTROL_ROOM_DARK: {
    id: 'CONTROL_ROOM_DARK',
    name: 'Control Room Dark',
    canvasBg: '#0F172A',
    panelBg: '#1E293B',
    panelBorder: '#334155',
    panelHeaderBg: '#334155',
    panelHeaderText: '#F8FAFC',
    darkHeaderBg: '#020617',
    darkHeaderBorder: '#1E293B',
    darkHeaderText: '#F8FAFC',
    cardBg: '#1E293B',
    cardBorder: '#475569',
    heroCardBg: '#0C4A6E',
    heroCardBorder: '#38BDF8',
    dangerCardBg: '#450A0A',
    dangerCardBorder: '#F87171',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    accentPrimary: '#38BDF8',
    accentSuccess: '#22C55E',
    accentWarning: '#F59E0B',
    accentDanger: '#EF4444',
    navBg: '#1E293B',
    navActiveBg: '#0369A1',
    navText: '#F8FAFC',
    clockBg: '#020617',
    clockText: '#38BDF8',
  },
  HIGH_CONTRAST_TOUCH: {
    id: 'HIGH_CONTRAST_TOUCH',
    name: 'High-Contrast Plant Floor Touch',
    canvasBg: '#E2E8F0',
    panelBg: '#FFFFFF',
    panelBorder: '#475569',
    panelHeaderBg: '#0F172A',
    panelHeaderText: '#FFFFFF',
    darkHeaderBg: '#0F172A',
    darkHeaderBorder: '#020617',
    darkHeaderText: '#FFFFFF',
    cardBg: '#FFFFFF',
    cardBorder: '#334155',
    heroCardBg: '#DBEAFE',
    heroCardBorder: '#1D4ED8',
    dangerCardBg: '#FEE2E2',
    dangerCardBorder: '#B91C1C',
    textPrimary: '#020617',
    textSecondary: '#1E293B',
    accentPrimary: '#1D4ED8',
    accentSuccess: '#15803D',
    accentWarning: '#B45309',
    accentDanger: '#B91C1C',
    navBg: '#0F172A',
    navActiveBg: '#1D4ED8',
    navText: '#FFFFFF',
    clockBg: '#0F172A',
    clockText: '#7DD3FC',
  },
};

export function resolveScreenTheme(screen: Pick<HmiScreen, 'themeId' | 'backgroundColor'>): HmiThemeTokens {
  if (screen.themeId && Object.prototype.hasOwnProperty.call(HMI_THEMES, screen.themeId)) {
    return HMI_THEMES[screen.themeId];
  }
  const bg = parseHexColor(screen.backgroundColor);
  if (bg && relativeLuminance(bg) < 0.18) {
    return HMI_THEMES.CONTROL_ROOM_DARK;
  }
  return HMI_THEMES.ISA_101_LIGHT;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const NAMED_COLORS: Record<string, string> = {
  white: '#FFFFFF',
  black: '#000000',
  red: '#DC2626',
  green: '#16A34A',
  blue: '#2563EB',
  yellow: '#EAB308',
  gray: '#64748B',
  grey: '#64748B',
  silver: '#CBD5E1',
  navy: '#0F172A',
};

export function normalizeHexColor(input?: string | null): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, trimmed)) {
    return NAMED_COLORS[trimmed];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (m3) {
    const [r, g, b] = m3[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const m6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (m6) {
    return `#${m6[1].toUpperCase()}`;
  }
  return null;
}

export function parseHexColor(input?: string | null): RgbColor | null {
  const hex = normalizeHexColor(input);
  if (!hex) return null;
  const n = parseInt(hex.slice(1), 16);
  return {
    r: (n >> 16) & 0xff,
    g: (n >> 8) & 0xff,
    b: n & 0xff,
  };
}

function srgbChannelToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: RgbColor): number {
  return (
    0.2126 * srgbChannelToLinear(rgb.r) +
    0.7152 * srgbChannelToLinear(rgb.g) +
    0.0722 * srgbChannelToLinear(rgb.b)
  );
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return 1;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function isDarkColor(hex: string): boolean {
  const rgb = parseHexColor(hex);
  return rgb ? relativeLuminance(rgb) < 0.25 : false;
}

export function pickReadableTextColor(
  bgHex: string,
  preferredFg?: string,
  minRatio = 4.5
): string {
  const normBg = normalizeHexColor(bgHex) ?? '#FFFFFF';
  const normPref = normalizeHexColor(preferredFg);
  if (normPref && contrastRatio(normPref, normBg) >= minRatio) {
    return normPref;
  }
  const darkCandidate = '#0F172A';
  const lightCandidate = '#F8FAFC';
  return contrastRatio(lightCandidate, normBg) >= contrastRatio(darkCandidate, normBg)
    ? lightCandidate
    : darkCandidate;
}

export function getGroupPanelHeaderHeight(panel: HmiWidget): number {
  const themeProp = panel.props?.theme;
  if (themeProp === 'dark' || themeProp === 'light_banner') {
    return 0;
  }
  return Math.min(28, Math.max(22, Math.round(panel.height * 0.12)));
}

export function readHexProp(
  props: HmiWidget['props'],
  ...keys: string[]
): string | null {
  if (!props) return null;
  for (const key of keys) {
    const val = props[key];
    if (typeof val === 'string') {
      const hex = normalizeHexColor(val);
      if (hex) return hex;
    }
  }
  return null;
}

export function findSmallestContainingPanel(
  panels: HmiWidget[],
  cx: number,
  cy: number,
  excludeId?: string
): HmiWidget | null {
  let best: HmiWidget | null = null;
  let smallestArea = Infinity;
  for (const candidate of panels) {
    if (candidate.id === excludeId || candidate.type !== 'GROUP_PANEL') continue;
    if (
      cx >= candidate.x &&
      cx <= candidate.x + candidate.width &&
      cy >= candidate.y &&
      cy <= candidate.y + candidate.height
    ) {
      const area = candidate.width * candidate.height;
      if (area < smallestArea) {
        smallestArea = area;
        best = candidate;
      }
    }
  }
  return best;
}

export function getGroupPanelColors(
  panel: HmiWidget,
  theme: HmiThemeTokens
): { bodyBg: string; border: string; headerBg: string; headerText: string; isDarkBar: boolean } {
  const propTheme = typeof panel.props?.theme === 'string' ? panel.props.theme : undefined;
  const customBg = readHexProp(panel.props, 'backgroundColor');
  const propColor = typeof panel.props?.color === 'string' ? panel.props.color : undefined;

  if (propTheme === 'dark') {
    const bg = customBg ?? theme.darkHeaderBg;
    return {
      bodyBg: bg,
      border: theme.darkHeaderBorder,
      headerBg: bg,
      headerText: pickReadableTextColor(bg, propColor ?? theme.darkHeaderText),
      isDarkBar: true,
    };
  }
  if (propTheme === 'light_banner') {
    const bg = customBg ?? '#FFFFFF';
    return {
      bodyBg: bg,
      border: theme.panelBorder,
      headerBg: bg,
      headerText: pickReadableTextColor(bg, propColor ?? '#0F172A'),
      isDarkBar: false,
    };
  }
  const bodyBg = customBg ?? theme.panelBg;
  const headerBg = theme.panelHeaderBg;
  return {
    bodyBg,
    border: theme.panelBorder,
    headerBg,
    headerText: pickReadableTextColor(headerBg, propColor ?? theme.panelHeaderText),
    isDarkBar: false,
  };
}

export interface WidgetSurfaceContext {
  enclosingPanel: HmiWidget | null;
  surfaceBg: string;
  isDarkSurface: boolean;
  defaultTextColor: string;
  secondaryTextColor: string;
}

/**
 * Resolves the actual painted background color directly underneath a widget
 * (smallest enclosing GROUP_PANEL or screen canvas background).
 * Critical for Haiwell Embedded Linux HMI runtimes where TxtBlock HWBackColor
 * is painted opaquely regardless of fill-opacity="0".
 */
export function resolveWidgetSurfaceContext(
  screen: HmiScreen,
  widget: HmiWidget
): WidgetSurfaceContext {
  const theme = resolveScreenTheme(screen);
  const cx = widget.x + widget.width / 2;
  const cy = widget.y + widget.height / 2;
  const enclosingPanel = findSmallestContainingPanel(screen.widgets, cx, cy, widget.id);

  let surfaceBg = normalizeHexColor(screen.backgroundColor) ?? theme.canvasBg;
  if (enclosingPanel) {
    const panelColors = getGroupPanelColors(enclosingPanel, theme);
    const hdrH = getGroupPanelHeaderHeight(enclosingPanel);
    if (hdrH > 0 && cy < enclosingPanel.y + hdrH) {
      surfaceBg = panelColors.headerBg;
    } else {
      surfaceBg = panelColors.bodyBg;
    }
  }

  const dark = isDarkColor(surfaceBg);
  return {
    enclosingPanel,
    surfaceBg,
    isDarkSurface: dark,
    defaultTextColor: dark ? '#F8FAFC' : '#0F172A',
    secondaryTextColor: dark ? '#CBD5E1' : '#334155',
  };
}

/**
 * Computes safe horizontal text width for a dark banner/header GROUP_PANEL
 * so its title text never runs underneath right-aligned sibling widgets
 * (such as E-STOP lamps or HWClock4 widgets placed inside the same banner).
 */
export function computeBannerTitleAvailableWidth(screen: HmiScreen, bannerPanel: HmiWidget): number {
  const startX = bannerPanel.x + 14;
  let rightLimit = bannerPanel.x + bannerPanel.width - 14;
  for (const other of screen.widgets) {
    if (other.id === bannerPanel.id || other.type === 'GROUP_PANEL') continue;
    const verticalOverlap =
      other.y < bannerPanel.y + bannerPanel.height && other.y + other.height > bannerPanel.y;
    const insideHorizontal =
      other.x >= bannerPanel.x && other.x < bannerPanel.x + bannerPanel.width;
    if (verticalOverlap && insideHorizontal && other.x > startX + 40) {
      rightLimit = Math.min(rightLimit, other.x - 12);
    }
  }
  return Math.max(60, rightLimit - startX);
}

/**
 * Estimates horizontal pixel width of proportional Arial / IBM Plex Sans text.
 * Intentionally slightly conservative (+5% margin) to prevent Haiwell nowrap clipping.
 */
export function estimateTextWidthPx(text: string, fontSize: number, bold = false): number {
  if (!text) return 0;
  let units = 0;
  for (const ch of text) {
    if (ch === ' ' || ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === ':' || ch === '!' || ch === '|') {
      units += 0.36;
    } else if (ch === 'W' || ch === 'M' || ch === '@' || ch === '%' || ch === '—') {
      units += 0.88;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.70;
    } else if (ch >= '0' && ch <= '9') {
      units += 0.58;
    } else if (ch.charCodeAt(0) > 0x2e80) {
      // CJK full-width glyph
      units += 1.02;
    } else {
      units += 0.54;
    }
  }
  const weightFactor = bold ? 1.07 : 1.0;
  return Math.ceil(units * fontSize * weightFactor);
}

export function fitFontSizeToWidth(
  text: string,
  maxWidthPx: number,
  preferredSize: number,
  minSize = 8,
  bold = false
): number {
  if (!text || maxWidthPx <= 0) return Math.max(minSize, preferredSize);
  let size = preferredSize;
  while (size > minSize && estimateTextWidthPx(text, size, bold) > maxWidthPx) {
    size = Number((size - 0.5).toFixed(1));
  }
  return Math.max(minSize, size);
}

function computeIconLabelGeometry(
  w: HmiWidget,
  cfg: {
    isHorizontal: boolean;
    hMinIcon: number;
    hMaxIcon: number;
    hIconPad: number;
    hIconOffset: number;
    hLabelPad: number;
    vLabelRatio: number;
    vMinIcon: number;
    vMaxIconCap?: number;
  }
): {
  horizontal: boolean;
  iconSize: number;
  iconX: number;
  iconY: number;
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
  labelAlign: 'left' | 'center';
} {
  if (cfg.isHorizontal) {
    const iconSize = Math.max(cfg.hMinIcon, Math.min(cfg.hMaxIcon, w.height - cfg.hIconPad));
    const iconX = w.x + cfg.hIconOffset;
    const labelH = Math.min(18, Math.max(14, w.height - cfg.hIconPad));
    return {
      horizontal: true,
      iconSize,
      iconX,
      iconY: w.y + Math.round((w.height - iconSize) / 2),
      labelX: iconX + iconSize + 6,
      labelY: w.y + Math.round((w.height - labelH) / 2),
      labelW: Math.max(24, w.width - iconSize - cfg.hLabelPad),
      labelH,
      labelAlign: 'left',
    };
  }
  const labelH = Math.min(18, Math.max(13, Math.floor(w.height * cfg.vLabelRatio)));
  const gap = 2;
  const maxIconH = Math.max(cfg.vMinIcon, w.height - labelH - gap);
  const iconSize = Math.max(
    cfg.vMinIcon,
    cfg.vMaxIconCap !== undefined
      ? Math.min(cfg.vMaxIconCap, w.width - 4, maxIconH)
      : Math.min(w.width - 4, maxIconH)
  );
  const topPad = Math.max(0, Math.floor((w.height - (iconSize + gap + labelH)) / 2));
  return {
    horizontal: false,
    iconSize,
    iconX: w.x + (w.width - iconSize) / 2,
    iconY: w.y + topPad,
    labelX: w.x + 2,
    labelY: w.y + topPad + iconSize + gap,
    labelW: Math.max(20, w.width - 4),
    labelH,
    labelAlign: 'center',
  };
}

/**
 * Computes safe internal icon & caption geometry for BIT_BUTTON so its caption
 * never overflows below w.y + w.height regardless of button aspect ratio or scaling.
 */
export function computeBitButtonGeometry(w: HmiWidget): {
  mode: 'vertical' | 'horizontal';
  iconSize: number;
  iconX: number;
  iconY: number;
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
  labelAlign: 'left' | 'center';
} {
  const { horizontal, ...geom } = computeIconLabelGeometry(w, {
    isHorizontal: w.height < 64 && w.width >= w.height * 1.8,
    hMinIcon: 20,
    hMaxIcon: 38,
    hIconPad: 8,
    hIconOffset: 6,
    hLabelPad: 18,
    vLabelRatio: 0.28,
    vMinIcon: 20,
  });
  return { mode: horizontal ? 'horizontal' : 'vertical', ...geom };
}

/**
 * Computes safe internal LED & caption geometry for BIT_LAMP so neither the LED
 * nor the caption ever overflows w.y + w.height.
 */
export function computeBitLampGeometry(w: HmiWidget): {
  horizontal: boolean;
  ledSize: number;
  ledX: number;
  ledY: number;
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
  labelAlign: 'left' | 'center';
} {
  const { iconSize, iconX, iconY, ...rest } = computeIconLabelGeometry(w, {
    isHorizontal: w.width >= w.height * 2.0 || (w.height < 48 && w.width >= w.height * 1.4),
    hMinIcon: 16,
    hMaxIcon: 36,
    hIconPad: 4,
    hIconOffset: 4,
    hLabelPad: 14,
    vLabelRatio: 0.32,
    vMinIcon: 18,
    vMaxIconCap: 44,
  });
  return { ledSize: iconSize, ledX: iconX, ledY: iconY, ...rest };
}

export function getRoleCardColors(
  role: HmiVisualRole | undefined,
  theme: HmiThemeTokens
): { fill: string; border: string; valueColor: string } {
  if (role === 'KPI_HERO') {
    return {
      fill: theme.heroCardBg,
      border: theme.heroCardBorder,
      valueColor: pickReadableTextColor(theme.heroCardBg, theme.textPrimary),
    };
  }
  if (role === 'DANGER_ACTION') {
    return {
      fill: theme.dangerCardBg,
      border: theme.dangerCardBorder,
      valueColor: pickReadableTextColor(theme.dangerCardBg, theme.textPrimary),
    };
  }
  return {
    fill: theme.cardBg,
    border: theme.cardBorder,
    valueColor: pickReadableTextColor(theme.cardBg, theme.textPrimary),
  };
}

export type VisualAuditIssueCode =
  | 'HMI-VIS-INVISIBLE-TEXT'
  | 'HMI-VIS-LOW-CONTRAST'
  | 'HMI-VIS-TEXT-OVERFLOW'
  | 'HMI-VIS-UNFIXABLE-OVERFLOW'
  | 'HMI-VIS-PANEL-HEADER-OVERLAP'
  | 'HMI-VIS-SUBELEMENT-OVERFLOW'
  | 'HMI-VIS-TOUCH-TARGET'
  | 'HMI-HF-COLOR-ONLY-CODING'
  | 'HMI-HF-ALARM-COLOR-DILUTION'
  | 'HMI-HF-MISSING-PROCESS-CONTEXT'
  | 'HMI-HF-DANGER-PROXIMITY'
  | 'HMI-HF-DENSITY-OVERLOAD';

export interface VisualAuditIssue {
  code: VisualAuditIssueCode;
  severity: 'ERROR' | 'WARNING';
  evidenceBasis: HmiEvidenceBasis;
  widgetId: string;
  widgetType: HmiWidgetType;
  message: string;
  measured?: Record<string, string | number>;
  remediation: string;
}

export interface HmiVisualAuditOptions {
  targetHardware?: HaiwellTargetHardware;
  industryDomain?: HmiIndustryDomain;
  screenLevel?: HmiScreenLevel;
}

export interface HmiVisualAuditResult {
  screenId: string;
  screenName: string;
  valid: boolean;
  blockingCount: number;
  warningCount: number;
  themeId: HmiThemeId;
  industryDomain: HmiIndustryDomain;
  screenLevel?: HmiScreenLevel;
  evidenceSummary: {
    empiricalFact: number;
    industryStandard: number;
    practitionerOpinion: number;
  };
  issues: VisualAuditIssue[];
}

export const INTERACTIVE_WIDGET_TYPES = new Set<HmiWidgetType>([
  'BIT_BUTTON',
  'NUMERIC_INPUT',
  'PUMP',
  'VALVE',
  'STATION',
  'ACTUATOR',
  'RECIPE_SELECTOR',
  'NAV_BAR',
]);

function pushContrastIssue(
  issues: VisualAuditIssue[],
  w: HmiWidget,
  fg: string,
  bg: string,
  subject: string,
  propHint: string
): void {
  const ratio = contrastRatio(fg, bg);
  const suggested = pickReadableTextColor(bg);
  if (ratio < 3.0) {
    issues.push({
      code: 'HMI-VIS-INVISIBLE-TEXT',
      severity: 'ERROR',
      evidenceBasis: 'EMPIRICAL_FACT',
      widgetId: w.id,
      widgetType: w.type,
      message: `${w.type} "${w.id}" ${subject} color ${fg} on ${bg} has contrast ${ratio}:1 (< 3.0:1, unreadable).`,
      measured: { fg, bg, contrastRatio: ratio },
      remediation: `Set ${propHint} to ${suggested} or run haiwell_hmi_design_audit with autoFix=true.`,
    });
  } else if (ratio < 4.5) {
    issues.push({
      code: 'HMI-VIS-LOW-CONTRAST',
      severity: 'WARNING',
      evidenceBasis: 'EMPIRICAL_FACT',
      widgetId: w.id,
      widgetType: w.type,
      message: `${w.type} "${w.id}" ${subject} contrast ${ratio}:1 (${fg} on ${bg}) is below WCAG AA 4.5:1.`,
      measured: { fg, bg, contrastRatio: ratio },
      remediation: `Set ${propHint} to ${suggested} for WCAG AA readability.`,
    });
  }
}

function pushTextFitIssue(
  issues: VisualAuditIssue[],
  w: HmiWidget,
  text: string,
  fontSize: number,
  availW: number,
  bold: boolean,
  warnFactor: number,
  errFactor: number,
  slotLabel: string
): void {
  if (!text) return;
  const estW = estimateTextWidthPx(text, fontSize, bold);
  if (estW <= availW * warnFactor) return;

  const minFloorW = estimateTextWidthPx(text, 8, bold);
  if (minFloorW > availW * warnFactor) {
    issues.push({
      code: 'HMI-VIS-UNFIXABLE-OVERFLOW',
      severity: minFloorW > availW * errFactor ? 'ERROR' : 'WARNING',
      evidenceBasis: 'EMPIRICAL_FACT',
      widgetId: w.id,
      widgetType: w.type,
      message: `${w.type} "${w.id}" text "${text}" still overflows ${slotLabel} (${availW}px) even at the 8px minimum font floor (~${minFloorW}px).`,
      measured: { estimatedPx: estW, minFloorPx: minFloorW, availablePx: availW, fontSize },
      remediation: `Widen "${w.id}" to >= ${Math.ceil(minFloorW + 12)}px or shorten the label text (auto-fix preserves full text without truncation).`,
    });
    return;
  }

  issues.push({
    code: 'HMI-VIS-TEXT-OVERFLOW',
    severity: estW > availW * errFactor ? 'ERROR' : 'WARNING',
    evidenceBasis: 'EMPIRICAL_FACT',
    widgetId: w.id,
    widgetType: w.type,
    message: `${w.type} "${w.id}" text "${text}" (~${estW}px at ${fontSize}px) exceeds ${slotLabel} (${availW}px).`,
    measured: { estimatedPx: estW, availablePx: availW, fontSize },
    remediation: `Shorten the text, widen "${w.id}", or set props.fontSize <= ${fitFontSizeToWidth(text, availW, fontSize, 8, bold)}.`,
  });
}

export function findEnclosingPanel(
  widgets: HmiWidget[],
  w: HmiWidget,
  panels?: HmiWidget[]
): HmiWidget | null {
  if (w.type === 'GROUP_PANEL') return null;
  const candidatePanels = panels ?? widgets;
  if (w.parentGroupId) {
    const direct = candidatePanels.find((p) => p.type === 'GROUP_PANEL' && p.id === w.parentGroupId);
    if (direct) return direct;
  }
  return findSmallestContainingPanel(candidatePanels, w.x + w.width / 2, w.y + w.height / 2, w.id);
}

export function isRectContained(
  child: { x: number; y: number; width: number; height: number },
  container: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    child.x >= container.x &&
    child.y >= container.y &&
    child.x + child.width <= container.x + container.width &&
    child.y + child.height <= container.y + container.height
  );
}

export function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0
  );
}

export function findNearestFreeSlot(
  width: number,
  height: number,
  origX: number,
  origY: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  steps: number[],
  isBlocked: (cand: { x: number; y: number; width: number; height: number }) => boolean
): { x: number; y: number } | null {
  let bestX = 0;
  let bestY = 0;
  let bestDist = Infinity;
  for (const stepPx of steps) {
    for (let y = bounds.minY; y <= bounds.maxY - height; y += stepPx) {
      for (let x = bounds.minX; x <= bounds.maxX - width; x += stepPx) {
        if (!isBlocked({ x, y, width, height })) {
          const dist = Math.hypot(x - origX, y - origY);
          if (dist < bestDist) {
            bestDist = dist;
            bestX = x;
            bestY = y;
          }
        }
      }
    }
    if (bestDist < Infinity) return { x: bestX, y: bestY };
  }
  return null;
}

function widgetsCollide(a: HmiWidget, b: HmiWidget): boolean {
  if (a.type === 'GROUP_PANEL' && b.type !== 'GROUP_PANEL' && isRectContained(b, a)) return false;
  if (b.type === 'GROUP_PANEL' && a.type !== 'GROUP_PANEL' && isRectContained(a, b)) return false;
  return rectsOverlap(a, b);
}

function repairAutoFixCollisions(screen: HmiScreen, appliedFixes: string[]): void {
  const panels = screen.widgets.filter((w) => w.type === 'GROUP_PANEL');
  const nonPanels = screen.widgets.filter((w) => w.type !== 'GROUP_PANEL');

  let hasCollision = false;
  for (let i = 0; i < screen.widgets.length && !hasCollision; i++) {
    for (let j = i + 1; j < screen.widgets.length; j++) {
      if (widgetsCollide(screen.widgets[i], screen.widgets[j])) {
        hasCollision = true;
        break;
      }
    }
  }
  if (!hasCollision) return;

  // Sort non-panel widgets top-to-bottom, left-to-right so top nudges cascade cleanly downward
  const ordered = [...nonPanels].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: HmiWidget[] = [];

  const overlapsPlaced = (
    cand: { x: number; y: number; width: number; height: number },
    parent: HmiWidget | null
  ): boolean =>
    placed.some((o) => rectsOverlap(cand, o)) || (!parent && panels.some((p) => rectsOverlap(cand, p)));

  for (const w of ordered) {
    const parent = findEnclosingPanel(screen.widgets, w, panels);
    const hdrH = parent ? getGroupPanelHeaderHeight(parent) : 0;
    const minX = parent ? parent.x + 4 : 4;
    const maxX = parent ? parent.x + parent.width - 4 : screen.width - 4;
    const minY = parent ? parent.y + (hdrH > 0 ? hdrH + 4 : 2) : 4;
    const maxY = parent ? parent.y + parent.height - 4 : screen.height - 4;

    const origX = w.x;
    const origY = w.y;

    w.x = Math.max(minX, Math.min(w.x, Math.max(minX, maxX - w.width)));
    w.y = Math.max(minY, Math.min(w.y, Math.max(minY, maxY - w.height)));

    if (overlapsPlaced(w, parent)) {
      let moved = false;
      // Prefer shifting straight down first to preserve column alignment
      for (let y = w.y + 2; y <= maxY - w.height; y += 2) {
        if (!overlapsPlaced({ x: w.x, y, width: w.width, height: w.height }, parent)) {
          w.y = y;
          moved = true;
          break;
        }
      }
      if (!moved) {
        const slot = findNearestFreeSlot(w.width, w.height, origX, origY, { minX, maxX, minY, maxY }, [8, 4, 2], (cand) =>
          overlapsPlaced(cand, parent)
        );
        if (slot) {
          w.x = slot.x;
          w.y = slot.y;
        }
      }
    }

    if (w.x !== origX || w.y !== origY) {
      appliedFixes.push(
        `Resolved post-fix collision for "${w.id}" (${origX},${origY}) -> (${w.x},${w.y}).`
      );
    }
    placed.push(w);
  }
}

const COLOR_ONLY_LABEL_RE =
  /^(?:(?:red|green|yellow|amber|orange|blue|white)(?:\s+(?:lamp|led|light|indicator|status|btn|button))?|lamp|led|light|indicator|status|btn|button|on\/off|\d+)$/i;
const DISCRETE_COUNTER_RE =
  /\b(count|counter|cycles?|parts?|pcs|qty|batch|recipe|code|fault.?code|shift|index|id)\b/i;
const ANALOG_PROCESS_LABEL_RE =
  /\b(temp|temperature|press|pressure|flow|level|ph|humidity|speed|rpm|freq|frequency|voltage|current|power|torque|vacuum|setpoint|delta|dp)\b/i;

function isSaturatedAlarmHue(hex: string | null): boolean {
  const rgb = parseHexColor(hex);
  if (!rgb) return false;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (max < 0.55 || delta === 0) return false;
  const sat = delta / max;
  if (sat < 0.65) return false;
  let hue = 0;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  // Red, orange, or amber alarm hues
  return hue <= 45 || hue >= 340;
}

function rectEdgeDistance(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): number {
  const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dy = Math.max(0, b.y - (a.y + a.height), a.y - (b.y + b.height));
  return Math.hypot(dx, dy);
}

function computeNonPanelCanvasCoverage(screen: HmiScreen, nonPanels: HmiWidget[]): number {
  if (screen.width <= 0 || screen.height <= 0 || nonPanels.length === 0) return 0;
  const step = 8;
  const cols = Math.max(1, Math.ceil(screen.width / step));
  const rows = Math.max(1, Math.ceil(screen.height / step));
  const grid = new Uint8Array(cols * rows);
  for (const w of nonPanels) {
    const x0 = Math.max(0, Math.floor(w.x / step));
    const x1 = Math.min(cols - 1, Math.floor((w.x + w.width - 1) / step));
    const y0 = Math.max(0, Math.floor(w.y / step));
    const y1 = Math.min(rows - 1, Math.floor((w.y + w.height - 1) / step));
    for (let ry = y0; ry <= y1; ry++) {
      const rowOffset = ry * cols;
      for (let cx = x0; cx <= x1; cx++) {
        grid[rowOffset + cx] = 1;
      }
    }
  }
  let occupied = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) occupied++;
  }
  return occupied / grid.length;
}

function isDiscreteCounterWidget(w: HmiWidget, tag?: TagDefinition): boolean {
  const text = `${w.label} ${w.tagName ?? ''}`;
  if (DISCRETE_COUNTER_RE.test(text)) return true;
  const unit = (w.unit ?? tag?.unit ?? '').trim();
  if (/^(pcs|cnt|cycles?|units?|parts?)$/i.test(unit)) return true;
  return false;
}

function isAnalogProcessWidget(w: HmiWidget, tag?: TagDefinition): boolean {
  if (isDiscreteCounterWidget(w, tag)) return false;
  if (tag && (tag.dataType === 'FLOAT32' || tag.dataType === 'FLOAT64')) return true;
  if (ANALOG_PROCESS_LABEL_RE.test(`${w.label} ${w.tagName ?? ''}`)) return true;
  return false;
}

interface ContrastCheckSpec {
  fg: string;
  bg: string;
  subject: string;
  propHint: string;
  fixKey: 'color' | 'labelColor';
  mirrorColor?: boolean;
}

interface TextFitCheckSpec {
  text: string;
  defaultSize: number;
  availW: number;
  bold: boolean;
  auditWarn: number;
  auditErr: number;
  fixWarn: number;
  slotLabel: string;
}

function getOverlappingHeaderPanel(w: HmiWidget, panels: HmiWidget[]): { panel: HmiWidget; hdrH: number } | null {
  if (w.type === 'GROUP_PANEL') return null;
  for (const panel of panels) {
    const hdrH = getGroupPanelHeaderHeight(panel);
    if (hdrH <= 0 || !panel.label) continue;
    if (isRectContained(w, panel) && w.y < panel.y + hdrH) {
      return { panel, hdrH };
    }
  }
  return null;
}

function resolveWidgetTypographyChecks(
  screen: HmiScreen,
  theme: HmiThemeTokens,
  w: HmiWidget,
  surface: WidgetSurfaceContext
): {
  contrast: ContrastCheckSpec[];
  textFit?: TextFitCheckSpec;
  subElementOverflowMsg?: { bottomY: number; remediation: string };
} {
  const props = w.props;
  if (w.type === 'GROUP_PANEL') {
    if (!w.label) return { contrast: [] };
    const pCols = getGroupPanelColors(w, theme);
    const isBanner = pCols.isDarkBar || props?.theme === 'light_banner';
    return {
      contrast: [
        {
          fg: readHexProp(props, 'color') ?? pCols.headerText,
          bg: pCols.headerBg,
          subject: 'title',
          propHint: 'props.color',
          fixKey: 'color',
        },
      ],
      textFit: {
        text: w.label,
        defaultSize: isBanner ? 14 : 11,
        availW: isBanner ? computeBannerTitleAvailableWidth(screen, w) : Math.max(60, w.width - 20),
        bold: true,
        auditWarn: 1.15,
        auditErr: 1.45,
        fixWarn: 1.1,
        slotLabel: 'header width',
      },
    };
  }
  if (w.type === 'LABEL') {
    if (props?.customImageBase64 || props?.nativeSymbol === 'HWClock4') return { contrast: [] };
    return {
      contrast: [
        {
          fg: readHexProp(props, 'color') ?? surface.defaultTextColor,
          bg: readHexProp(props, 'backgroundColor') ?? surface.surfaceBg,
          subject: 'text',
          propHint: 'props.color',
          fixKey: 'color',
        },
      ],
      textFit: {
        text: w.label,
        defaultSize: 12,
        availW: Math.max(16, w.width),
        bold: props?.bold !== false,
        auditWarn: 1.15,
        auditErr: 1.45,
        fixWarn: 1.1,
        slotLabel: 'widget width',
      },
    };
  }
  if (w.type === 'BIT_LAMP' || w.type === 'BIT_BUTTON') {
    const isLamp = w.type === 'BIT_LAMP';
    const lampGeom = isLamp ? computeBitLampGeometry(w) : null;
    const geom = lampGeom ?? computeBitButtonGeometry(w);
    return {
      contrast: [
        {
          fg: readHexProp(props, 'labelColor', 'color') ?? surface.defaultTextColor,
          bg: surface.surfaceBg,
          subject: isLamp ? 'label' : 'caption',
          propHint: 'props.labelColor',
          fixKey: 'labelColor',
          mirrorColor: true,
        },
      ],
      textFit: {
        text: w.label,
        defaultSize: lampGeom?.horizontal ? 11 : 10,
        availW: geom.labelW,
        bold: true,
        auditWarn: isLamp ? 1.2 : 1.25,
        auditErr: isLamp ? 1.55 : 1.6,
        fixWarn: 1.15,
        slotLabel: isLamp ? 'label slot width' : 'button width',
      },
      ...(geom.labelY + geom.labelH > w.y + w.height + 1
        ? {
            subElementOverflowMsg: {
              bottomY: geom.labelY + geom.labelH,
              remediation: isLamp
                ? `Increase height of "${w.id}" to >= 40px or widen for horizontal layout.`
                : `Increase height of "${w.id}" to >= 56px.`,
            },
          }
        : {}),
    };
  }
  if (w.type === 'NAV_BAR') {
    const navBg =
      readHexProp(props, 'backgroundColor') ?? (Boolean(props?.active) ? theme.navActiveBg : theme.navBg);
    return {
      contrast: [
        {
          fg: readHexProp(props, 'color') ?? theme.navText,
          bg: navBg,
          subject: 'text',
          propHint: 'props.color',
          fixKey: 'color',
        },
      ],
      textFit: {
        text: w.label,
        defaultSize: 12,
        availW: Math.max(24, w.width - 12),
        bold: true,
        auditWarn: 1.2,
        auditErr: 1.55,
        fixWarn: 1.15,
        slotLabel: 'tab width',
      },
    };
  }
  if (w.type === 'NUMERIC_DISPLAY' || w.type === 'NUMERIC_INPUT' || w.type === 'MULTI_STATE_INDICATOR') {
    const cardCols = getRoleCardColors(w.visualRole, theme);
    const isMulti = w.type === 'MULTI_STATE_INDICATOR';
    const boxBg = readHexProp(props, 'backgroundColor') ?? (isMulti ? '#1E293B' : cardCols.fill);
    const valFg = readHexProp(props, 'color') ?? (isMulti ? '#F8FAFC' : cardCols.valueColor);
    return {
      contrast: [
        {
          fg: readHexProp(props, 'labelColor') ?? surface.secondaryTextColor,
          bg: surface.surfaceBg,
          subject: 'label',
          propHint: 'props.labelColor',
          fixKey: 'labelColor',
        },
        {
          fg: valFg,
          bg: boxBg,
          subject: 'value',
          propHint: 'props.color',
          fixKey: 'color',
        },
      ],
      textFit: {
        text: w.label,
        defaultSize: 10,
        availW: Math.max(30, w.width - 8),
        bold: true,
        auditWarn: 1.25,
        auditErr: 1.65,
        fixWarn: 1.2,
        slotLabel: 'card width',
      },
    };
  }
  if (w.type === 'GAUGE' || w.type === 'BAR_GRAPH') {
    return {
      contrast: [
        {
          fg: readHexProp(props, 'labelColor', 'color') ?? surface.defaultTextColor,
          bg: surface.surfaceBg,
          subject: 'title',
          propHint: 'props.labelColor',
          fixKey: 'labelColor',
          mirrorColor: true,
        },
      ],
      textFit: {
        text: `${w.label}${w.unit ? ` (${w.unit})` : ''}`,
        defaultSize: 11,
        availW: Math.max(30, w.width - 4),
        bold: true,
        auditWarn: 1.2,
        auditErr: 1.55,
        fixWarn: 1.15,
        slotLabel: 'widget width',
      },
    };
  }
  const simpleHeaderSpecs: Partial<
    Record<HmiWidgetType, { defaultFg: string; bg: string; subject: string; inset: number; slotLabel: string }>
  > = {
    STATION: { defaultFg: '#F8FAFC', bg: '#334155', subject: 'header', inset: 16, slotLabel: 'station header width' },
    RECIPE_SELECTOR: {
      defaultFg: theme.panelHeaderText,
      bg: theme.panelHeaderBg,
      subject: 'header',
      inset: 16,
      slotLabel: 'recipe header width',
    },
    CAMERA_VIEW: { defaultFg: '#F8FAFC', bg: '#0F172A', subject: 'caption', inset: 20, slotLabel: 'camera caption width' },
    FACEPLATE_INSTANCE: {
      defaultFg: theme.darkHeaderText,
      bg: theme.darkHeaderBg,
      subject: 'header',
      inset: 16,
      slotLabel: 'faceplate header width',
    },
  };
  const hdrSpec = simpleHeaderSpecs[w.type];
  if (hdrSpec) {
    return {
      contrast: [
        {
          fg: readHexProp(props, 'color') ?? hdrSpec.defaultFg,
          bg: hdrSpec.bg,
          subject: hdrSpec.subject,
          propHint: 'props.color',
          fixKey: 'color',
        },
      ],
      textFit: {
        text: w.label,
        defaultSize: 11,
        availW: Math.max(w.type === 'STATION' ? 24 : w.type === 'CAMERA_VIEW' ? 40 : 30, w.width - hdrSpec.inset),
        bold: true,
        auditWarn: 1.2,
        auditErr: 1.55,
        fixWarn: 1.15,
        slotLabel: hdrSpec.slotLabel,
      },
    };
  }
  if (
    w.type === 'PUMP' ||
    w.type === 'VALVE' ||
    w.type === 'TANK' ||
    w.type === 'CONVEYOR' ||
    w.type === 'ACTUATOR'
  ) {
    const explicitFg = readHexProp(props, 'labelColor', 'color');
    return {
      contrast: explicitFg
        ? [
            {
              fg: explicitFg,
              bg: surface.surfaceBg,
              subject: 'label',
              propHint: 'props.labelColor',
              fixKey: 'labelColor',
              mirrorColor: true,
            },
          ]
        : [],
    };
  }
  if (w.type === 'PIPELINE' && w.label && w.width >= 40 && w.height >= 16) {
    return {
      contrast: [
        {
          fg: readHexProp(props, 'color') ?? '#0F172A',
          bg: '#94A3B8',
          subject: 'label',
          propHint: 'props.color',
          fixKey: 'color',
        },
      ],
    };
  }
  return { contrast: [] };
}

/**
 * Concrete pass/fail visual readability, ergonomics & evidence-tagged human-factors
 * audit for an HMI screen.
 * Checks WCAG contrast against the true enclosing surface (catching dark-on-dark
 * and white-on-white invisible text), text overflow against available pixel width,
 * unfixable overflow at the 8px minimum font floor, child overlap onto GROUP_PANEL
 * headers, compact sub-element bounds, touch targets, plus domain-aware human-factors
 * checks (red-green CVD redundant coding, alarm color dilution, Endsley SA L2/L3
 * process context, danger button proximity, and screen density).
 */
export function auditHmiScreenDesign(
  screen: HmiScreen,
  tags: Record<string, TagDefinition> = {},
  options: HmiVisualAuditOptions = {}
): HmiVisualAuditResult {
  const theme = resolveScreenTheme(screen);
  const industryDomain = options.industryDomain ?? inferHmiIndustryDomain(screen, tags);
  const screenLevel = options.screenLevel ?? screen.screenLevel;
  const issues: VisualAuditIssue[] = [];
  const isTouchPanel = Boolean(options.targetHardware?.startsWith('CLOUD_HMI_'));

  const panels = screen.widgets.filter((w) => w.type === 'GROUP_PANEL');

  for (const w of screen.widgets) {
    // 1. Check child overlap with titled GROUP_PANEL header strip
    const hdrOverlap = getOverlappingHeaderPanel(w, panels);
    if (hdrOverlap) {
      const { panel, hdrH } = hdrOverlap;
      issues.push({
        code: 'HMI-VIS-PANEL-HEADER-OVERLAP',
        severity: 'ERROR',
        evidenceBasis: 'EMPIRICAL_FACT',
        widgetId: w.id,
        widgetType: w.type,
        message: `Widget "${w.id}" (y=${w.y}) overlaps the top ${hdrH}px title bar of GROUP_PANEL "${panel.id}" (header ends at y=${panel.y + hdrH}).`,
        measured: { widgetY: w.y, panelHeaderBottom: panel.y + hdrH, overlapPx: panel.y + hdrH - w.y },
        remediation: `Move widget "${w.id}" down to y >= ${panel.y + hdrH + 4} or run haiwell_hmi_design_audit with autoFix=true.`,
      });
    }

    // 2. Touch target size check
    if ((INTERACTIVE_WIDGET_TYPES.has(w.type) || w.writeEnabled) && (w.width < 44 || w.height < 44)) {
      issues.push({
        code: 'HMI-VIS-TOUCH-TARGET',
        severity: isTouchPanel ? 'ERROR' : 'WARNING',
        evidenceBasis: 'EMPIRICAL_FACT',
        widgetId: w.id,
        widgetType: w.type,
        message: `Interactive widget "${w.id}" is ${w.width}x${w.height}px (< 44x44px minimum touch target).`,
        measured: { width: w.width, height: w.height, minPx: 44 },
        remediation: `Increase "${w.id}" dimensions to at least 44x44px.`,
      });
    }

    // 3. Contrast & text-width checks per widget type
    if (w.type === 'ALARM_BANNER' || w.type === 'TREND_CHART' || w.type === 'DATA_TABLE') {
      if (w.width < 120 || w.height < 36) {
        issues.push({
          code: 'HMI-VIS-SUBELEMENT-OVERFLOW',
          severity: 'WARNING',
          evidenceBasis: 'EMPIRICAL_FACT',
          widgetId: w.id,
          widgetType: w.type,
          message: `${w.type} "${w.id}" is ${w.width}x${w.height}px, too compact for readable headers/axes.`,
          measured: { width: w.width, height: w.height },
          remediation: `Resize "${w.id}" to at least 160x44px (or >= 240x140px for trend/table readability).`,
        });
      }
      if (w.type === 'ALARM_BANNER' && w.label) {
        const fontSize = typeof w.props?.fontSize === 'number' ? w.props.fontSize : 12;
        pushTextFitIssue(issues, w, w.label, fontSize, Math.max(40, w.width - 96), true, 1.25, 1.6, 'alarm banner width');
      }
      continue;
    }

    const surface = resolveWidgetSurfaceContext(screen, w);
    const checks = resolveWidgetTypographyChecks(screen, theme, w, surface);
    for (const c of checks.contrast) {
      pushContrastIssue(issues, w, c.fg, c.bg, c.subject, c.propHint);
    }
    if (checks.subElementOverflowMsg) {
      issues.push({
        code: 'HMI-VIS-SUBELEMENT-OVERFLOW',
        severity: 'ERROR',
        evidenceBasis: 'EMPIRICAL_FACT',
        widgetId: w.id,
        widgetType: w.type,
        message: `${w.type} "${w.id}" caption overflows bottom edge of widget.`,
        measured: { bottomY: checks.subElementOverflowMsg.bottomY, widgetBottom: w.y + w.height },
        remediation: checks.subElementOverflowMsg.remediation,
      });
    }
    if (checks.textFit) {
      const tf = checks.textFit;
      const fontSize = typeof w.props?.fontSize === 'number' ? w.props.fontSize : tf.defaultSize;
      pushTextFitIssue(issues, w, tf.text, fontSize, tf.availW, tf.bold, tf.auditWarn, tf.auditErr, tf.slotLabel);
    }
  }

  // 4. Evidence-tagged S&P 500 Factory Human-Factors & Domain-Aware Audits (WARNING-tier guidance)
  const nonPanels = screen.widgets.filter((w) => w.type !== 'GROUP_PANEL');

  // 4a. [EMPIRICAL_FACT] Redundant coding for ~8% male red-green CVD (never color-only state)
  for (const w of nonPanels) {
    if (
      w.type === 'BIT_LAMP' ||
      w.type === 'BIT_BUTTON' ||
      w.type === 'MULTI_STATE_INDICATOR' ||
      w.type === 'ALARM_BANNER'
    ) {
      const trimmed = (w.label ?? '').trim();
      if (!trimmed || COLOR_ONLY_LABEL_RE.test(trimmed)) {
        issues.push({
          code: 'HMI-HF-COLOR-ONLY-CODING',
          severity: 'WARNING',
          evidenceBasis: 'EMPIRICAL_FACT',
          widgetId: w.id,
          widgetType: w.type,
          message: `${w.type} "${w.id}" label "${w.label}" relies on color/position alone without descriptive state text (~8% of male operators have red-green color-vision deficiency).`,
          remediation: `Give "${w.id}" an explicit operational label (e.g., "PUMP 1 RUN", "E-STOP TRIP", "HIGH TEMP") so color is never the sole status indicator.`,
        });
      }
    }
  }

  // 4b. [EMPIRICAL_FACT] Alarm color dilution — saturated red/amber backgrounds on non-alarm widgets
  const decorativeAlarmWidgets = nonPanels.filter((w) => {
    if (w.type === 'ALARM_BANNER') return false;
    if (w.visualRole === 'DANGER_ACTION' || w.visualRole === 'WARNING_ACTION') return false;
    return isSaturatedAlarmHue(readHexProp(w.props, 'backgroundColor'));
  });
  if (decorativeAlarmWidgets.length >= 2) {
    issues.push({
      code: 'HMI-HF-ALARM-COLOR-DILUTION',
      severity: 'WARNING',
      evidenceBasis: 'EMPIRICAL_FACT',
      widgetId: decorativeAlarmWidgets[0].id,
      widgetType: decorativeAlarmWidgets[0].type,
      message: `${decorativeAlarmWidgets.length} non-alarm widgets (${decorativeAlarmWidgets.slice(0, 3).map((w) => w.id).join(', ')}) use saturated red/amber backgrounds, diluting visual pop-out for real alarms.`,
      measured: { saturatedNonAlarmCount: decorativeAlarmWidgets.length },
      remediation: `Reserve saturated red/amber backgrounds for ALARM_BANNER and DANGER_ACTION/WARNING_ACTION controls; use neutral theme surfaces for normal telemetry.`,
    });
  }

  // 4c. [EMPIRICAL_FACT] Endsley SA L2/L3 process context (domain-aware: skipped on DISCRETE_MANUFACTURING counters!)
  if (industryDomain === 'PROCESS_CONTINUOUS' || industryDomain === 'HYBRID_BATCH_CPG') {
    const analogNumerics: HmiWidget[] = [];
    for (const w of nonPanels) {
      if (w.type !== 'NUMERIC_DISPLAY' && w.type !== 'NUMERIC_INPUT') continue;
      const tag = w.tagName ? tags[w.tagName] : undefined;
      if (!isAnalogProcessWidget(w, tag)) continue;
      analogNumerics.push(w);

      const hasUnit = Boolean((w.unit ?? tag?.unit ?? '').trim());
      const hasBounds =
        w.min !== undefined ||
        w.max !== undefined ||
        tag?.safeMin !== undefined ||
        tag?.safeMax !== undefined ||
        tag?.scaling?.engMin !== undefined ||
        tag?.scaling?.engMax !== undefined;

      if (!hasUnit && !hasBounds) {
        issues.push({
          code: 'HMI-HF-MISSING-PROCESS-CONTEXT',
          severity: 'WARNING',
          evidenceBasis: 'EMPIRICAL_FACT',
          widgetId: w.id,
          widgetType: w.type,
          message: `Analog ${w.type} "${w.id}" (${w.label}) lacks both engineering unit and operating bounds (min/max), limiting operators to Level 1 perception without Level 2/3 range context.`,
          remediation: `Set unit (e.g., "°C", "bar") and min/max (or tag safeMin/safeMax) on "${w.id}".`,
        });
      }
    }

    const hasContextualVisualizer = nonPanels.some(
      (w) => w.type === 'TREND_CHART' || w.type === 'GAUGE' || w.type === 'BAR_GRAPH' || w.type === 'TANK'
    );
    if (industryDomain === 'PROCESS_CONTINUOUS' && analogNumerics.length >= 4 && !hasContextualVisualizer) {
      issues.push({
        code: 'HMI-HF-MISSING-PROCESS-CONTEXT',
        severity: 'WARNING',
        evidenceBasis: 'EMPIRICAL_FACT',
        widgetId: analogNumerics[0].id,
        widgetType: analogNumerics[0].type,
        message: `Continuous process screen "${screen.name}" displays ${analogNumerics.length} bare analog numeric readouts with zero TREND_CHART/GAUGE/BAR_GRAPH context (ASM/NOVA Chemicals simulator studies showed contextual displays raised pre-alarm detection from 10% to 48%).`,
        measured: { bareAnalogNumericCount: analogNumerics.length },
        remediation: `Add an embedded TREND_CHART, BAR_GRAPH, or GAUGE showing normal operating bands and direction of change alongside key process variables.`,
      });
    }
  }

  // 4d. [INDUSTRY_STANDARD] Spatial separation between destructive DANGER_ACTION buttons and PRIMARY_ACTION / NAV_BAR
  const dangerButtons = nonPanels.filter(
    (w) => w.type === 'BIT_BUTTON' && w.writeEnabled && w.visualRole === 'DANGER_ACTION'
  );
  const routineControls = nonPanels.filter(
    (w) =>
      (w.type === 'BIT_BUTTON' && w.visualRole === 'PRIMARY_ACTION') ||
      w.type === 'NAV_BAR'
  );
  for (const danger of dangerButtons) {
    for (const routine of routineControls) {
      if (danger.id === routine.id) continue;
      const dist = Math.round(rectEdgeDistance(danger, routine));
      if (dist < 12) {
        issues.push({
          code: 'HMI-HF-DANGER-PROXIMITY',
          severity: 'WARNING',
          evidenceBasis: 'INDUSTRY_STANDARD',
          widgetId: danger.id,
          widgetType: danger.type,
          message: `Destructive button "${danger.id}" (${danger.label}) is only ${dist}px from routine control "${routine.id}" (${routine.label}), risking accidental touch activation (< 12px separation).`,
          measured: { gapPx: dist, minRecommendedPx: 12 },
          remediation: `Separate "${danger.id}" from "${routine.id}" by at least 12px (or place stop/abort controls in a dedicated guarded zone).`,
        });
      }
    }
  }

  // 4e. [EMPIRICAL_FACT] Visual density / clutter overload
  const coverage = Number(computeNonPanelCanvasCoverage(screen, nonPanels).toFixed(2));
  const isCompactPanel = screen.width * screen.height <= 800 * 480;
  if (coverage > 0.65 || (isCompactPanel && nonPanels.length > 30)) {
    issues.push({
      code: 'HMI-HF-DENSITY-OVERLOAD',
      severity: 'WARNING',
      evidenceBasis: 'EMPIRICAL_FACT',
      widgetId: nonPanels[0]?.id ?? screen.id,
      widgetType: nonPanels[0]?.type ?? 'GROUP_PANEL',
      message: `Screen "${screen.name}" has high visual clutter (${Math.round(coverage * 100)}% canvas coverage, ${nonPanels.length} non-panel widgets), degrading operator visual search speed.`,
      measured: { coverageRatio: coverage, widgetCount: nonPanels.length },
      remediation: `Split secondary diagnostics into a Level 3 detail/faceplate screen to keep operator canvas coverage <= 65% and uncluttered.`,
    });
  }

  const blockingCount = issues.filter((i) => i.severity === 'ERROR').length;
  const warningCount = issues.filter((i) => i.severity === 'WARNING').length;
  const evidenceSummary = {
    empiricalFact: issues.filter((i) => i.evidenceBasis === 'EMPIRICAL_FACT').length,
    industryStandard: issues.filter((i) => i.evidenceBasis === 'INDUSTRY_STANDARD').length,
    practitionerOpinion: issues.filter((i) => i.evidenceBasis === 'PRACTITIONER_OPINION').length,
  };

  return {
    screenId: screen.id,
    screenName: screen.name,
    valid: blockingCount === 0,
    blockingCount,
    warningCount,
    themeId: theme.id,
    industryDomain,
    ...(screenLevel ? { screenLevel } : {}),
    evidenceSummary,
    issues,
  };
}

export interface HmiVisualAutoFixResult {
  screen: HmiScreen;
  appliedFixes: string[];
  auditBefore: HmiVisualAuditResult;
  auditAfter: HmiVisualAuditResult;
}

/**
 * Deterministically repairs visual readability defects on an HMI screen:
 * - Fixes unreadable foreground/label colors against true enclosing surfaces (WCAG >= 4.5:1)
 * - Scales down oversized fontSize props to fit available pixel widths (down to 8px floor without truncating text)
 * - Nudges widgets overlapping a titled GROUP_PANEL header below the header bar
 * - Repairs compact BIT_LAMP/BIT_BUTTON sub-element overflow and touch targets
 * - Re-runs container-aware collision repair whenever any nudge/resize occurs so fixes never introduce overlaps
 */
export function autoFixHmiScreenDesign(
  screen: HmiScreen,
  tags: Record<string, TagDefinition> = {},
  options: HmiVisualAuditOptions = {}
): HmiVisualAutoFixResult {
  const auditBefore = auditHmiScreenDesign(screen, tags, options);
  const theme = resolveScreenTheme(screen);
  const appliedFixes: string[] = [];

  const cloned: HmiScreen = {
    ...screen,
    widgets: screen.widgets.map((w) => ({
      ...w,
      ...(w.props ? { props: { ...w.props } } : {}),
    })),
  };

  const panels = cloned.widgets.filter((w) => w.type === 'GROUP_PANEL');
  const isTouchPanel = Boolean(options.targetHardware?.startsWith('CLOUD_HMI_'));
  let geometryChanged = false;

  for (const w of cloned.widgets) {
    const parent = findEnclosingPanel(cloned.widgets, w, panels);
    const parentMaxX = parent ? parent.x + parent.width - 4 : cloned.width;
    const parentMaxY = parent ? parent.y + parent.height - 4 : cloned.height;

    // 1. Nudge widgets overlapping a titled GROUP_PANEL header bar
    const hdrOverlap = getOverlappingHeaderPanel(w, panels);
    if (hdrOverlap) {
      const { panel, hdrH } = hdrOverlap;
      const targetY = panel.y + hdrH + 4;
      const maxBottom = panel.y + panel.height - 4;
      if (targetY + w.height <= maxBottom) {
        w.y = targetY;
        geometryChanged = true;
        appliedFixes.push(`Moved "${w.id}" down to y=${targetY} below GROUP_PANEL "${panel.id}" header.`);
      } else if (maxBottom - targetY >= 24) {
        w.y = targetY;
        w.height = Math.max(24, maxBottom - targetY);
        geometryChanged = true;
        appliedFixes.push(`Moved and trimmed "${w.id}" inside GROUP_PANEL "${panel.id}" body (y=${w.y}, h=${w.height}).`);
      }
    }

    // 2. Repair sub-element caption overflow on compact BIT_LAMP / BIT_BUTTON
    if (w.type === 'BIT_LAMP' || w.type === 'BIT_BUTTON') {
      const isLamp = w.type === 'BIT_LAMP';
      const geom = isLamp ? computeBitLampGeometry(w) : computeBitButtonGeometry(w);
      if (geom.labelY + geom.labelH > w.y + w.height + 1) {
        const neededH = Math.max(isLamp ? 40 : 56, geom.labelY + geom.labelH - w.y);
        if (w.y + neededH <= parentMaxY) {
          w.height = neededH;
          geometryChanged = true;
          appliedFixes.push(`Expanded ${w.type} "${w.id}" height to ${w.height}px to prevent caption overflow.`);
        } else {
          const neededW = Math.ceil(w.height * (isLamp ? 1.45 : 1.85));
          if (w.x + neededW <= parentMaxX) {
            w.width = Math.max(w.width, neededW);
            geometryChanged = true;
            appliedFixes.push(`Widened ${w.type} "${w.id}" to ${w.width}px for horizontal layout to prevent caption overflow.`);
          }
        }
      }
    }

    // 3. Repair touch targets on touch panels (respecting enclosing panel bounds)
    if (isTouchPanel && (INTERACTIVE_WIDGET_TYPES.has(w.type) || w.writeEnabled)) {
      if (w.width < 44 && w.x + 44 <= parentMaxX) {
        w.width = 44;
        geometryChanged = true;
        appliedFixes.push(`Expanded "${w.id}" width to 44px for touch compliance.`);
      }
      if (w.height < 44 && w.y + 44 <= parentMaxY) {
        w.height = 44;
        geometryChanged = true;
        appliedFixes.push(`Expanded "${w.id}" height to 44px for touch compliance.`);
      }
    }
  }

  // 4. Re-run container-aware collision repair if any nudge or resize occurred
  if (geometryChanged) {
    repairAutoFixCollisions(cloned, appliedFixes);
  }

  // 5. Repair contrast (< 4.5:1 WCAG AA) and oversized fonts (never truncating labels)
  for (const w of cloned.widgets) {
    const surface = resolveWidgetSurfaceContext(cloned, w);
    const props = w.props ? { ...w.props } : {};
    const checks = resolveWidgetTypographyChecks(cloned, theme, w, surface);
    let propsChanged = false;

    for (const c of checks.contrast) {
      if (contrastRatio(c.fg, c.bg) < 4.5) {
        const fixed = pickReadableTextColor(c.bg);
        props[c.fixKey] = fixed;
        if (c.mirrorColor && typeof props.color === 'string') {
          props.color = fixed;
        }
        propsChanged = true;
        appliedFixes.push(`Fixed ${w.type} "${w.id}" ${c.subject} color ${c.fg} -> ${fixed} on ${c.bg}.`);
      }
    }

    if (checks.textFit && checks.textFit.text) {
      const tf = checks.textFit;
      const curSize = typeof props.fontSize === 'number' ? props.fontSize : tf.defaultSize;
      if (estimateTextWidthPx(tf.text, curSize, tf.bold) > tf.availW * tf.fixWarn) {
        const fitted = fitFontSizeToWidth(tf.text, tf.availW, curSize, 8, tf.bold);
        if (fitted < curSize) {
          props.fontSize = fitted;
          propsChanged = true;
          appliedFixes.push(`Scaled ${w.type} "${w.id}" fontSize ${curSize} -> ${fitted}px to fit ${tf.availW}px.`);
        }
      }
    }

    if (propsChanged) {
      w.props = props;
    }
  }

  const auditAfter = auditHmiScreenDesign(cloned, tags, options);
  return {
    screen: cloned,
    appliedFixes,
    auditBefore,
    auditAfter,
  };
}
