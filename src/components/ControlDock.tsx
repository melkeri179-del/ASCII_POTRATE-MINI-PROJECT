import React, { useRef } from 'react';
import {
  RotateCcw,
  Repeat,
  Upload,
  Camera,
  CameraOff,
  SlidersHorizontal,
  Download,
  Mail,
  Mic,
  MicOff,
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
  onToggleSoundReactive: () => void;
  onResetDefault: () => void;
  onDownloadPng: () => void;
  onOpenGmail: () => void;
  gmailConnected: boolean;
  onOpenSubscription?: () => void;
  exportScale?: 1 | 2 | 4;
  controlsOpen: boolean;
  onToggleControlsOpen: () => void;
  uiHidden: boolean;
  onToggleUiHidden: () => void;
  cameraError: string | null;
  soundError?: string | null;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  settings,
  onSettingsChange,
  sourceMode,
  onReplayReveal,
  onUploadFile,
  onToggleCamera,
  onToggleSoundReactive,
  onResetDefault,
  onDownloadPng,
  onOpenGmail,
  gmailConnected,
  onOpenSubscription,
  exportScale = 1,
  controlsOpen,
  onToggleControlsOpen,
  uiHidden,
  onToggleUiHidden,
  cameraError,
  soundError,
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
    <div className="fixed inset-x-0 bottom-0 z-30 pointer-events-none flex flex-col items-center justify-end p-4 sm:p-6 gap-2.5">
      {/* Media / Microphone error message if permission denied or unavailable */}
      {(cameraError || soundError) && (
        <div
          role="alert"
          className="pointer-events-auto px-4 py-2 text-xs text-red-200 bg-red-950/85 border border-red-500/30 rounded-lg backdrop-blur-md max-w-md text-center"
        >
          {cameraError || soundError}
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
              {onOpenSubscription && (
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className="text-xs text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
                >
                  Studio Presets
                </button>
              )}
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
            {/* ASCII Character Set Selector */}
            <div
              role="group"
              aria-label="ASCII Character Set"
              className="sm:col-span-2 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">ASCII Character Set</span>
                <span className="text-[11px] text-zinc-500">
                  {settings.renderMode === 'dots'
                    ? 'Color Dots active — select a set for ASCII texture'
                    : `Active: ${GLYPH_PRESETS[settings.glyphPreset].label}`}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 bg-white/5 rounded-lg border border-white/8">
                {(Object.keys(GLYPH_PRESETS) as GlyphPresetId[]).map((presetId) => {
                  const preset = GLYPH_PRESETS[presetId];
                  const active =
                    settings.renderMode === 'ascii' &&
                    settings.glyphPreset === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          renderMode: 'ascii',
                          glyphPreset: presetId,
                        })
                      }
                      title={`Use ${preset.label} character set (${preset.preview})`}
                      className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                        active
                          ? 'bg-white text-black'
                          : 'text-zinc-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <span className="text-xs font-medium whitespace-nowrap">
                        {preset.label}
                      </span>
                      <span
                        className={`text-[10px] font-mono leading-tight truncate max-w-full ${
                          active ? 'text-zinc-700' : 'text-zinc-500'
                        }`}
                      >
                        {preset.preview}
                      </span>
                    </button>
                  );
                })}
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

            {/* Post-Processing Bloom Intensity */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Bloom Glow Intensity</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {settings.glow ? `${Math.round(settings.bloomIntensity * 100)}%` : 'Off'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={settings.glow ? settings.bloomIntensity : 0}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onSettingsChange({
                    ...settings,
                    glow: next > 0,
                    bloomIntensity: next > 0 ? next : settings.bloomIntensity,
                  });
                }}
                className="ascii-slider w-full"
              />
            </label>

            {/* Mic Sound Sensitivity */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Mic Sensitivity</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {settings.soundSensitivity.toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.5}
                step={0.1}
                value={settings.soundSensitivity}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    soundSensitivity: Number(e.target.value),
                  })
                }
                className="ascii-slider w-full"
              />
            </label>

            {/* Persistent Motion Trail */}
            <label className="sm:col-span-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Motion Trail (Ghosting)</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {settings.motionTrail > 0.01
                    ? `${Math.round(settings.motionTrail * 100)}%`
                    : 'Off'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.94}
                step={0.02}
                value={settings.motionTrail}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    motionTrail: Number(e.target.value),
                  })
                }
                className="ascii-slider w-full"
              />
            </label>

            {/* Glow, Scanlines & Invert Toggles */}
            <div className="sm:col-span-2 flex items-center justify-between pt-2 border-t border-white/8">
              <div className="flex flex-wrap items-center gap-2.5">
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
                    onSettingsChange({ ...settings, scanlines: !settings.scanlines })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    settings.scanlines
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  CRT Scanlines: {settings.scanlines ? 'On' : 'Off'}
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
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, autoReveal: !settings.autoReveal })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    settings.autoReveal
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Auto-Reveal: {settings.autoReveal ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, soundShake: !settings.soundShake })
                  }
                  title="Micro-jolt screen shake triggered by sudden audio peaks and bass hits in Sound Reactive mode"
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    settings.soundShake
                      ? settings.soundReactive
                        ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                        : 'bg-white/15 border-white/30 text-white'
                      : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Screen Shake: {settings.soundShake ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, spherical: !settings.spherical })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    settings.spherical
                      ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                      : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Spherical: {settings.spherical ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {settings.autoReveal && (
              <label className="sm:col-span-2 flex flex-col gap-1.5 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Auto-Reveal Interval</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {settings.autoRevealIntervalSec}s
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={30}
                  step={1}
                  value={settings.autoRevealIntervalSec}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      autoRevealIntervalSec: Number(e.target.value),
                    })
                  }
                  className="ascii-slider w-full"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {/* Style & ASCII Character Density Presets Strip */}
      <div
        role="group"
        aria-label="Rendering Style and ASCII Character Density Presets"
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 p-1 bg-zinc-950/85 border border-white/12 rounded-xl backdrop-blur-xl shadow-xl"
      >
        <button
          type="button"
          onClick={() => onSettingsChange({ ...settings, renderMode: 'dots' })}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            settings.renderMode === 'dots'
              ? 'bg-white text-black'
              : 'text-zinc-300 hover:text-white hover:bg-white/8'
          }`}
        >
          Color Dots
        </button>

        <div className="w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />

        {(Object.keys(GLYPH_PRESETS) as GlyphPresetId[]).map((presetId) => {
          const preset = GLYPH_PRESETS[presetId];
          const active =
            settings.renderMode === 'ascii' && settings.glyphPreset === presetId;
          return (
            <button
              key={presetId}
              type="button"
              onClick={() =>
                onSettingsChange({
                  ...settings,
                  renderMode: 'ascii',
                  glyphPreset: presetId,
                })
              }
              title={`ASCII density preset: ${preset.label}`}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                active
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white hover:bg-white/8'
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <div className="hidden sm:block w-px h-4 bg-white/12 mx-1" aria-hidden="true" />

        {/* Zoom Slider */}
        <label className="flex items-center gap-2.5 px-2.5 py-1 select-none shrink-0">
          <span className="text-xs text-zinc-400 whitespace-nowrap">Zoom</span>
          <input
            type="range"
            min={0.6}
            max={3.0}
            step={0.05}
            value={settings.zoom}
            aria-label="Zoom"
            onChange={(e) =>
              onSettingsChange({ ...settings, zoom: Number(e.target.value) })
            }
            className="ascii-slider w-24 sm:w-28"
          />
          <button
            type="button"
            onClick={() => onSettingsChange({ ...settings, zoom: 1 })}
            title="Reset zoom to 1.00x"
            className="text-xs font-mono tabular-nums text-zinc-200 hover:text-white w-11 text-right whitespace-nowrap transition-colors"
          >
            {settings.zoom.toFixed(2)}x
          </button>
        </label>

        <div className="hidden sm:block w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />

        {/* Mirror Checkbox */}
        <label className="flex items-center gap-2 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={settings.mirror}
            onChange={(e) =>
              onSettingsChange({ ...settings, mirror: e.target.checked })
            }
            aria-label="Mirror"
            className="w-3.5 h-3.5 accent-white rounded cursor-pointer"
          />
          <span className="whitespace-nowrap">Mirror</span>
        </label>

        {/* Spherical Projection Checkbox */}
        <label className="flex items-center gap-2 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={settings.spherical}
            onChange={(e) =>
              onSettingsChange({ ...settings, spherical: e.target.checked })
            }
            aria-label="Spherical"
            className="w-3.5 h-3.5 accent-sky-400 rounded cursor-pointer"
          />
          <span className="whitespace-nowrap">Spherical</span>
        </label>
      </div>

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

        <button
          type="button"
          onClick={() =>
            onSettingsChange({ ...settings, autoReveal: !settings.autoReveal })
          }
          aria-pressed={settings.autoReveal}
          title={`Auto-Reveal (${settings.autoRevealIntervalSec}s loop & on source change)`}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            settings.autoReveal
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
              : 'text-zinc-200 hover:text-white hover:bg-white/8'
          }`}
        >
          <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Auto-Reveal</span>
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

        <button
          type="button"
          onClick={onToggleSoundReactive}
          aria-pressed={settings.soundReactive}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            settings.soundReactive
              ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
              : 'text-zinc-200 hover:text-white hover:bg-white/8'
          }`}
        >
          {settings.soundReactive ? (
            <>
              <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sound On</span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sound Reactive</span>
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
          <span>{exportScale > 1 ? `Save ${exportScale}x PNG` : 'Save PNG'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenGmail}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            gmailConnected
              ? 'bg-white/12 text-white border border-white/20'
              : 'text-zinc-200 hover:text-white hover:bg-white/8'
          }`}
        >
          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Gmail</span>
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
