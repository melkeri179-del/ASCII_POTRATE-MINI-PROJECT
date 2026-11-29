import React, { useRef } from 'react';
import {
  RotateCcw,
  Upload,
  Camera,
  CameraOff,
  SlidersHorizontal,
  Download,
  EyeOff,
  Eye,
  X,
} from 'lucide-react';
import {
  AsciiSettings,
  COLOR_MODES,
  DEFAULT_ASCII_SETTINGS,
  GLYPH_PRESETS,
  GlyphPresetId,
  PortraitSourceMode,
} from '../types/ascii';

interface ControlDockProps {
  settings: AsciiSettings;
  onSettingsChange: (next: AsciiSettings) => void;
  sourceMode: PortraitSourceMode;
  onReplayReveal: () => void;
  onUploadFile: (file: File) => void;
  onToggleCamera: () => void;
  onResetDefault: () => void;
  onDownloadPng: () => void;
  controlsOpen: boolean;
  onToggleControlsOpen: () => void;
  uiHidden: boolean;
  onToggleUiHidden: () => void;
  cameraError: string | null;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  settings,
  onSettingsChange,
  sourceMode,
  onReplayReveal,
  onUploadFile,
  onToggleCamera,
  onResetDefault,
  onDownloadPng,
  controlsOpen,
  onToggleControlsOpen,
  uiHidden,
  onToggleUiHidden,
  cameraError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  if (uiHidden) {
    return (
      <div className="fixed bottom-5 right-5 z-30">
        <button
          type="button"
          onClick={onToggleUiHidden}
          title="Show controls (H)"
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white bg-zinc-950/75 hover:bg-zinc-900/90 border border-white/10 rounded-lg backdrop-blur-md transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Show Controls</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 pointer-events-none flex flex-col items-center justify-end p-4 sm:p-6 gap-3">
      {/* Camera error message if permission denied or unavailable */}
      {cameraError && (
        <div
          role="alert"
          className="pointer-events-auto px-4 py-2 text-xs text-red-200 bg-red-950/85 border border-red-500/30 rounded-lg backdrop-blur-md max-w-md text-center"
        >
          {cameraError}
        </div>
      )}

      {/* Expandable Tuning Drawer */}
      {controlsOpen && (
        <div
          role="region"
          aria-label="Portrait Rendering Adjustments"
          className="pointer-events-auto w-full max-w-xl bg-zinc-950/90 border border-white/12 rounded-xl p-5 backdrop-blur-xl shadow-2xl transition-all duration-200"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-white tracking-tight">
              Portrait Parameters
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onSettingsChange(DEFAULT_ASCII_SETTINGS)}
                className="text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={onToggleControlsOpen}
                aria-label="Close adjustments"
                className="p-1 text-zinc-400 hover:text-white rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            {/* Render Mode Selector */}
            <div className="sm:col-span-2 flex flex-col gap-2">
              <span className="text-xs text-zinc-400">Style</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-lg border border-white/8">
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, renderMode: 'dots' })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                    settings.renderMode === 'dots'
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Color Dots
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, renderMode: 'ascii' })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                    settings.renderMode === 'ascii'
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  ASCII Glyphs
                </button>
              </div>
            </div>

            {/* Color Palette Selector */}
            <div className="sm:col-span-2 flex flex-col gap-2">
              <span className="text-xs text-zinc-400">Color Palette</span>
              <div className="grid grid-cols-5 gap-1 p-1 bg-white/5 rounded-lg border border-white/8">
                {COLOR_MODES.map((mode) => {
                  const active = settings.colorMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        onSettingsChange({ ...settings, colorMode: mode.id })
                      }
                      className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                        active
                          ? 'bg-white text-black'
                          : 'text-zinc-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Glyph Set Selector (shown in ASCII mode) */}
            {settings.renderMode === 'ascii' && (
              <div className="sm:col-span-2 flex flex-col gap-2">
                <span className="text-xs text-zinc-400">Character Ramp</span>
                <div className="grid grid-cols-4 gap-1 p-1 bg-white/5 rounded-lg border border-white/8">
                  {(Object.keys(GLYPH_PRESETS) as GlyphPresetId[]).map((presetId) => {
                    const preset = GLYPH_PRESETS[presetId];
                    const active = settings.glyphPreset === presetId;
                    return (
                      <button
                        key={presetId}
                        type="button"
                        onClick={() =>
                          onSettingsChange({ ...settings, glyphPreset: presetId })
                        }
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                          active
                            ? 'bg-white text-black'
                            : 'text-zinc-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Grid Density / Dot Size */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">
                  {settings.renderMode === 'dots' ? 'Dot Size' : 'Cell Size'}
                </span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {settings.cellSize}px
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={16}
                step={1}
                value={settings.cellSize}
                onChange={(e) =>
                  onSettingsChange({ ...settings, cellSize: Number(e.target.value) })
                }
                className="ascii-slider w-full"
              />
            </label>

            {/* Contrast */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Contrast</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {settings.contrast.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={2.0}
                step={0.02}
                value={settings.contrast}
                onChange={(e) =>
                  onSettingsChange({ ...settings, contrast: Number(e.target.value) })
                }
                className="ascii-slider w-full"
              />
            </label>

            {/* Brightness */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Brightness</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {settings.brightness >= 0 ? '+' : ''}
                  {Math.round(settings.brightness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={-0.25}
                max={0.25}
                step={0.01}
                value={settings.brightness}
                onChange={(e) =>
                  onSettingsChange({ ...settings, brightness: Number(e.target.value) })
                }
                className="ascii-slider w-full"
              />
            </label>

            {/* Motion Intensity */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Living Shimmer</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {Math.round(settings.motion * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={settings.motion}
                onChange={(e) =>
                  onSettingsChange({ ...settings, motion: Number(e.target.value) })
                }
                className="ascii-slider w-full"
              />
            </label>

            {/* Glow & Invert Toggles */}
            <div className="sm:col-span-2 flex items-center justify-between pt-2 border-t border-white/8">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, glow: !settings.glow })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    settings.glow
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Bloom Glow: {settings.glow ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, invert: !settings.invert })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    settings.invert
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Invert Tone: {settings.invert ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Primary Floating Dock */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-2 bg-zinc-950/85 border border-white/12 rounded-xl backdrop-blur-xl shadow-2xl">
        <button
          type="button"
          onClick={onReplayReveal}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-black bg-white hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Replay Reveal</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload portrait photo"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Upload Selfie</span>
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            sourceMode === 'camera'
              ? 'bg-white/15 text-white border border-white/25'
              : 'text-zinc-200 hover:text-white hover:bg-white/8'
          }`}
        >
          {sourceMode === 'camera' ? (
            <>
              <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stop Camera</span>
            </>
          ) : (
            <>
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Live Camera</span>
            </>
          )}
        </button>

        {sourceMode !== 'default' && (
          <button
            type="button"
            onClick={onResetDefault}
            className="px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            Default Portrait
          </button>
        )}

        <div className="hidden sm:block w-px h-5 bg-white/12 mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleControlsOpen}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            controlsOpen
              ? 'bg-white/15 text-white'
              : 'text-zinc-200 hover:text-white hover:bg-white/8'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Adjust</span>
        </button>

        <button
          type="button"
          onClick={onDownloadPng}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Save PNG</span>
        </button>

        <button
          type="button"
          onClick={onToggleUiHidden}
          title="Hide controls (Press H)"
          aria-label="Hide controls"
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Hide UI</span>
        </button>
      </div>
    </div>
  );
};
