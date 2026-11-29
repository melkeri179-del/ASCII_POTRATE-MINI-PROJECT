export type GlyphPresetId = 'detailed' | 'standard' | 'minimalist' | 'blocky' | 'binary';

export type RenderMode = 'dots' | 'ascii';

export type ColorMode = 'chromatic' | 'original' | 'warm' | 'cool' | 'mono';

export interface GlyphPreset {
  id: GlyphPresetId;
  label: string;
  ramp: string; // Ordered from darkest (non-empty) to brightest
  preview: string;
}

export const GLYPH_PRESETS: Record<GlyphPresetId, GlyphPreset> = {
  detailed: {
    id: 'detailed',
    label: 'Detailed',
    ramp: ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
    preview: '.:!*#8@$',
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    ramp: ' .:-=+*#%@',
    preview: '.:-=+*#%@',
  },
  minimalist: {
    id: 'minimalist',
    label: 'Minimal',
    ramp: ' .:-+*#',
    preview: '.:-+*#',
  },
  blocky: {
    id: 'blocky',
    label: 'Blocks',
    ramp: ' ·░▒▓█',
    preview: '·░▒▓█',
  },
  binary: {
    id: 'binary',
    label: 'Binary',
    ramp: ' ·.:;01',
    preview: '·.:;01',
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
  spherical: boolean;
  soundReactive: boolean;
  soundSensitivity: number; // 0.4..2.5
  soundShake: boolean;
  autoReveal: boolean;
  autoRevealIntervalSec: number; // 6..30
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
  spherical: false,
  soundReactive: false,
  soundSensitivity: 1.2,
  soundShake: true,
  autoReveal: false,
  autoRevealIntervalSec: 10,
};

export type PortraitSourceMode = 'default' | 'upload' | 'camera';
