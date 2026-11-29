import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Shield,
} from 'lucide-react';
import {
  ThreeStageGameEngine,
  type CameraPresetId,
  type GameHudSnapshot,
  type ThreeSubMode,
} from '../three/sceneEngine';
import type { PedestalFinish } from '../three/proceduralModels';
import { synthAudio } from '../three/synthAudio';

interface ThreeStageGameProps {
  subMode: ThreeSubMode;
  portraitSrc: string;
  uiHidden: boolean;
  onToggleUiHidden: () => void;
}

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'title',
  score: 0,
  bestScore: 0,
  wave: 1,
  totalWaves: 3,
  coresCollected: 0,
  coresTarget: 20,
  shields: 3,
  maxShields: 3,
  combo: 1,
  dashReadyRatio: 1,
};

export const ThreeStageGame: React.FC<ThreeStageGameProps> = ({
  subMode,
  portraitSrc,
  uiHidden,
  onToggleUiHidden,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ThreeStageGameEngine | null>(null);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [explode, setExplode] = useState<number>(0);
  const [finish, setFinish] = useState<PedestalFinish>('obsidian');
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>('orbit');
  const [muted, setMuted] = useState<boolean>(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new ThreeStageGameEngine({
      container,
      initialSubMode: subMode,
      portraitSrc,
      onHudUpdate: (nextHud) => setHud(nextHud),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount once; prop updates synchronize via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setSubMode(subMode);
  }, [subMode]);

  useEffect(() => {
    engineRef.current?.updatePortraitSource(portraitSrc);
  }, [portraitSrc]);

  const handleExplodeChange = (val: number) => {
    setExplode(val);
    engineRef.current?.setExplodeAmount(val);
  };

  const handleFinishChange = (next: PedestalFinish) => {
    setFinish(next);
    engineRef.current?.setPedestalFinish(next);
  };

  const handlePresetClick = (preset: CameraPresetId) => {
    setActiveCamera(preset);
    engineRef.current?.setCameraPreset(preset);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    synthAudio.setMuted(next);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#060911]">
      {/* Isolated WebGL mount container (no sibling overlays inside) */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Game HUD (pointer-events-none wrapper, solid/rgba panels — zero backdrop-blur over WebGL) */}
      {subMode === 'game' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
          {/* Top-left minimal score & shield readout (keeps >= 85% viewport clear) */}
          {hud.phase === 'playing' || hud.phase === 'paused' ? (
            <div className="flex items-start justify-between pt-12 sm:pt-10">
              <div className="bg-zinc-950/90 border border-white/12 rounded-xl px-4 py-2.5 flex items-center gap-5">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Score
                  </div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-white">
                    {hud.score.toLocaleString()}
                  </div>
                </div>
                <div className="w-px h-7 bg-white/10" />
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Wave
                  </div>
                  <div className="text-sm font-mono tabular-nums text-sky-300">
                    {hud.wave}/{hud.totalWaves}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Cores
                  </div>
                  <div className="text-sm font-mono tabular-nums text-amber-300">
                    {hud.coresCollected}/{hud.coresTarget}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Combo
                  </div>
                  <div className="text-sm font-mono tabular-nums text-emerald-300">
                    x{hud.combo}
                  </div>
                </div>
                <div className="flex items-center gap-1" aria-label="Shields">
                  {Array.from({ length: hud.maxShields }).map((_, idx) => (
                    <Shield
                      key={idx}
                      className={`w-4 h-4 ${
                        idx < hud.shields
                          ? 'text-sky-400 fill-sky-400/25'
                          : 'text-zinc-700'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="p-2.5 bg-zinc-950/90 hover:bg-zinc-900 border border-white/12 rounded-lg text-zinc-300 hover:text-white transition-colors"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
                  className="flex items-center gap-1.5 px-3 py-2 bg-zinc-950/90 hover:bg-zinc-900 border border-white/12 rounded-lg text-xs font-medium text-zinc-200 hover:text-white transition-colors"
                >
                  {hud.phase === 'paused' ? (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-12 flex justify-end">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="pointer-events-auto p-2.5 bg-zinc-950/90 hover:bg-zinc-900 border border-white/12 rounded-lg text-zinc-300 hover:text-white transition-colors"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          )}

          {/* Center State Cards (Title / Paused / Victory / Game Over) */}
          {hud.phase === 'title' && (
            <div className="pointer-events-auto mx-auto my-auto max-w-md w-full bg-zinc-950/92 border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
              <p className="text-[11px] uppercase tracking-widest text-sky-400 font-mono mb-2">
                3D Spatial Arcade
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-white">
                Signal Breach
              </h2>
              <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
                Pilot the kinetic probe across the perimeter grid. Collect 20 Signal Cores
                across 3 waves and phase-dash past telegraphed Sentinel lunges.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2 text-left text-[11px] text-zinc-300 bg-white/5 border border-white/10 rounded-lg p-3">
                <div>
                  <span className="text-zinc-500 block">Move</span>
                  WASD / Arrows / Drag
                </div>
                <div>
                  <span className="text-zinc-500 block">Phase Dash</span>
                  Space / Shift
                </div>
              </div>
              {hud.bestScore > 0 && (
                <p className="mt-3 text-xs font-mono tabular-nums text-amber-300">
                  Best Score: {hud.bestScore.toLocaleString()}
                </p>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="mt-5 w-full flex items-center justify-center gap-2 px-5 py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Launch Mission</span>
              </button>
            </div>
          )}

          {hud.phase === 'paused' && (
            <div className="pointer-events-auto mx-auto my-auto max-w-xs w-full bg-zinc-950/94 border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
              <h2 className="text-xl font-semibold text-white">Paused</h2>
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  className="w-full py-2.5 bg-white hover:bg-zinc-200 text-black text-xs font-semibold rounded-lg transition-colors"
                >
                  Resume Mission
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.startGame()}
                  className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white text-xs font-medium rounded-lg transition-colors"
                >
                  Restart
                </button>
              </div>
            </div>
          )}

          {(hud.phase === 'victory' || hud.phase === 'gameover') && (
            <div className="pointer-events-auto mx-auto my-auto max-w-sm w-full bg-zinc-950/94 border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
              <p
                className={`text-[11px] uppercase tracking-widest font-mono mb-1 ${
                  hud.phase === 'victory' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {hud.phase === 'victory' ? 'All Waves Cleared' : 'Shields Depleted'}
              </p>
              <h2 className="text-2xl font-semibold text-white">
                {hud.phase === 'victory' ? 'Signal Restored' : 'Mission Failed'}
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 bg-white/5 border border-white/10 rounded-xl p-3">
                <div>
                  <div className="text-[10px] uppercase text-zinc-400">Final Score</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-white">
                    {hud.score.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-zinc-400">Best Score</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-amber-300">
                    {hud.bestScore.toLocaleString()}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="mt-5 w-full flex items-center justify-center gap-2 px-5 py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
            </div>
          )}

          {/* Compact Bottom Dash Bar during active play */}
          {hud.phase === 'playing' ? (
            <div className="mx-auto bg-zinc-950/90 border border-white/12 rounded-xl px-4 py-2 flex items-center gap-4">
              <span className="text-[11px] text-zinc-400">
                WASD / Arrows · Drag · Space Dash
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Dash
                </span>
                <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-75"
                    style={{ width: `${Math.round(hud.dashReadyRatio * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div />
          )}
        </div>
      )}

      {/* 3D Stage Collapsible Bottom Control Dock (Zero Viewport Occlusion, no backdrop-blur) */}
      {subMode === 'stage' && (
        <>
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
              <div className="pointer-events-auto max-w-[920px] w-full sm:w-auto bg-zinc-950/92 border border-white/12 rounded-xl px-4 py-2.5 shadow-2xl flex flex-wrap items-center justify-center gap-3">
                {/* Exploded Relief Slider */}
                <label className="flex items-center gap-2.5 text-xs">
                  <span className="text-zinc-400 whitespace-nowrap">Explode</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={explode}
                    onChange={(e) => handleExplodeChange(Number(e.target.value))}
                    className="ascii-slider w-24"
                  />
                  <span className="font-mono tabular-nums text-zinc-200 w-9 text-right">
                    {Math.round(explode * 100)}%
                  </span>
                </label>

                <div className="hidden sm:block w-px h-4 bg-white/12" />

                {/* Material Finishes */}
                <div className="flex items-center gap-1">
                  {(['obsidian', 'titanium', 'amber'] as PedestalFinish[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => handleFinishChange(f)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                        finish === f
                          ? 'bg-white text-black'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                <div className="hidden sm:block w-px h-4 bg-white/12" />

                {/* Camera Presets */}
                <div className="flex items-center gap-1">
                  {(['front', 'orbit', 'overhead', 'macro'] as CameraPresetId[]).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handlePresetClick(preset)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                          activeCamera === preset
                            ? 'bg-sky-400 text-black'
                            : 'text-zinc-300 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {preset}
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  onClick={onToggleUiHidden}
                  title="Hide controls (H)"
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-zinc-400 hover:text-white hover:bg-white/10 rounded-md transition-colors"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Hide UI</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
