import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';
import {
  ThreeStageGameEngine,
  type StageShapeMode,
} from '../three/sceneEngine';
import type { StagePalette } from '../three/proceduralModels';

interface ThreeStageGameProps {
  portraitSrc: string;
  uiHidden: boolean;
  onToggleUiHidden: () => void;
}

const PALETTE_SWATCHES: Array<{
  id: StagePalette;
  label: string;
  gradient: string;
}> = [
  { id: 'prism', label: 'Prism', gradient: 'from-sky-400 via-fuchsia-400 to-amber-300' },
  { id: 'sunset', label: 'Sunset', gradient: 'from-rose-500 via-orange-400 to-amber-300' },
  { id: 'aurora', label: 'Aurora', gradient: 'from-emerald-400 via-cyan-400 to-indigo-400' },
  { id: 'cyber', label: 'Cyber', gradient: 'from-pink-500 via-purple-500 to-cyan-400' },
];

export const ThreeStageGame: React.FC<ThreeStageGameProps> = ({
  portraitSrc,
  uiHidden,
  onToggleUiHidden,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ThreeStageGameEngine | null>(null);

  const [explode, setExplode] = useState<number>(0);
  const [shapeMode, setShapeMode] = useState<StageShapeMode>('planar');
  const [palette, setPalette] = useState<StagePalette>('prism');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new ThreeStageGameEngine({
      container,
      portraitSrc,
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount once; portrait source synchronizes via dedicated effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.updatePortraitSource(portraitSrc);
  }, [portraitSrc]);

  const handleExplodeChange = (val: number) => {
    setExplode(val);
    engineRef.current?.setExplodeAmount(val);
  };

  const handleShapeModeChange = (next: StageShapeMode) => {
    setShapeMode(next);
    engineRef.current?.setStageShapeMode(next);
  };

  const handlePaletteChange = (next: StagePalette) => {
    setPalette(next);
    engineRef.current?.setStagePalette(next);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d0b1e]">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Simple Bottom Control Dock (no backdrop-blur over WebGL) */}
      {uiHidden ? (
        <div className="fixed bottom-5 right-5 z-30">
          <button
            type="button"
            onClick={onToggleUiHidden}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-950/92 border border-white/12 rounded-lg"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Show Controls</span>
          </button>
        </div>
      ) : (
        <div className="fixed inset-x-0 bottom-5 z-30 pointer-events-none flex justify-center px-4">
          <div className="pointer-events-auto bg-zinc-950/92 border border-white/12 rounded-xl px-4 py-2.5 shadow-2xl flex flex-wrap items-center justify-center gap-3">
            {/* Planar / Spherical Toggle */}
            <div className="flex items-center gap-1" role="group" aria-label="Surface shape">
              {(['planar', 'spherical'] as StageShapeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleShapeModeChange(mode)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    shapeMode === mode
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <div className="hidden sm:block w-px h-4 bg-white/12" />

            {/* Relief Depth Slider */}
            <label className="flex items-center gap-2 text-xs">
              <span className="text-zinc-400">Depth</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explode}
                onChange={(e) => handleExplodeChange(Number(e.target.value))}
                className="ascii-slider w-20"
              />
            </label>

            <div className="hidden sm:block w-px h-4 bg-white/12" />

            {/* Colorful Stage Palettes */}
            <div className="flex items-center gap-1" role="group" aria-label="Color palette">
              {PALETTE_SWATCHES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePaletteChange(item.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    palette === item.id
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full bg-gradient-to-tr ${item.gradient}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="hidden sm:block w-px h-4 bg-white/12" />

            <button
              type="button"
              onClick={() => engineRef.current?.resetCamera()}
              title="Reset view"
              className="flex items-center gap-1 px-2 py-1 text-xs text-zinc-300 hover:text-white hover:bg-white/10 rounded-md transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleUiHidden}
              title="Hide controls (H)"
              className="flex items-center gap-1.5 px-2 py-1 text-xs text-zinc-400 hover:text-white hover:bg-white/10 rounded-md transition-colors"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
