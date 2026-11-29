export type GlyphPresetId = 'detailed' | 'standard' | 'minimalist' | 'blocky' | 'binary';

export type RenderMode = 'dots' | 'ascii';

export type ColorMode = 'chromatic' | 'original' | 'warm' | 'cool' | 'mono';

export interface GlyphPreset {
  id: GlyphPresetId;
  label: string;
  ramp: string; // Ordered from darkest (non-empty) to brightest
}

export const GLYPH_PRESETS: Record<GlyphPresetId, GlyphPreset> = {
  detailed: {
    id: 'detailed',
    label: 'Detailed',
    ramp: ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    ramp: ' .:-=+*#%@',
  },
  minimalist: {
    id: 'minimalist',
    label: 'Minimalist',
    ramp: ' .:-+*#',
  },
  blocky: {
    id: 'blocky',
    label: 'Blocky',
    ramp: ' ·░▒▓█',
  },
  binary: {
    id: 'binary',
    label: 'Binary',
    ramp: ' ·.:;01',
  },
};

export const COLOR_MODES: { id: ColorMode; label: string }[] = [
  { id: 'chromatic', label: 'Chromatic' },
  { id: 'original', label: 'True Color' },
  { id: 'warm', label: 'Amber' },
  { id: 'cool', label: 'Cobalt' },
  { id: 'mono', label: 'Mono' },
];

export interface AsciiSettings {
  renderMode: RenderMode;
  colorMode: ColorMode;
  glyphPreset: GlyphPresetId;
  cellSize: number; // px per grid cell (6..16)
  zoom: number; // 0.6..3.0
  contrast: number; // 0.7..2.0
  brightness: number; // -0.25..0.25
  motion: number; // 0..1.5
  motionTrail: number; // 0..0.94 ghosting persistence
  glow: boolean;
  bloomIntensity: number; // 0..1.5
  scanlines: boolean;
  invert: boolean;
  mirror: boolean;
  soundReactive: boolean;
  soundSensitivity: number; // 0.4..2.5
}

export const DEFAULT_ASCII_SETTINGS: AsciiSettings = {
  renderMode: 'dots',
  colorMode: 'chromatic',
  glyphPreset: 'standard',
  cellSize: 9,
  zoom: 1,
  contrast: 1.24,
  brightness: 0.02,
  motion: 1.0,
  motionTrail: 0.6,
  glow: true,
  bloomIntensity: 1.0,
  scanlines: true,
  invert: false,
  mirror: false,
  soundReactive: false,
  soundSensitivity: 1.2,
};

export type PortraitSourceMode = 'default' | 'upload' | 'camera';
