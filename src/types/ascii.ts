export type GlyphPresetId = 'classic' | 'dense' | 'blocks' | 'binary';

export type RenderMode = 'dots' | 'ascii';

export type ColorMode = 'chromatic' | 'original' | 'warm' | 'cool' | 'mono';

export interface GlyphPreset {
  id: GlyphPresetId;
  label: string;
  ramp: string; // Ordered from darkest (non-empty) to brightest
}

export const GLYPH_PRESETS: Record<GlyphPresetId, GlyphPreset> = {
  classic: {
    id: 'classic',
    label: 'Classic',
    ramp: ' .:-=+*#%@',
  },
  dense: {
    id: 'dense',
    label: 'Dense',
    ramp: ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  },
  blocks: {
    id: 'blocks',
    label: 'Blocks',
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
  contrast: number; // 0.7..2.0
  brightness: number; // -0.25..0.25
  motion: number; // 0..1.5
  glow: boolean;
  invert: boolean;
}

export const DEFAULT_ASCII_SETTINGS: AsciiSettings = {
  renderMode: 'dots',
  colorMode: 'chromatic',
  glyphPreset: 'classic',
  cellSize: 9,
  contrast: 1.24,
  brightness: 0.02,
  motion: 1.0,
  glow: true,
  invert: false,
};

export type PortraitSourceMode = 'default' | 'upload' | 'camera';
