import React, { useEffect, useRef, useCallback } from 'react';
import {
  AsciiSettings,
  ColorMode,
  GLYPH_PRESETS,
  GlyphPresetId,
  PortraitSourceMode,
  RenderMode,
} from '../types/ascii';
import type { AudioReactiveMetrics } from '../lib/soundReactive';

interface AsciiPortraitCanvasProps {
  imageSrc: string;
  sourceMode: PortraitSourceMode;
  videoStream: MediaStream | null;
  settings: AsciiSettings;
  revealSeed: number;
  getAudioMetrics?: (sensitivity: number) => AudioReactiveMetrics;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onAsciiExportReady?: (exportFn: () => string) => void;
  onCameraFrameError?: (message: string) => void;
  onZoomChange?: (zoom: number) => void;
}

interface CellSample {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  lum: number; // 0..1 processed luminance
  edge: number; // 0..1 local edge detail
  nx: number; // normalized 0..1 x
  ny: number; // normalized 0..1 y
  phase: number; // deterministic pseudo-random phase 0..2PI
  revealOrder: number; // normalized 0..1 when this cell materializes
}

const SHADE_COUNT = 28;
const SHADE_PALETTE: string[] = Array.from({ length: SHADE_COUNT }, (_, i) => {
  const t = i / (SHADE_COUNT - 1);
  const v = Math.round(Math.pow(t, 0.85) * 255);
  return `rgb(${v},${v},${v})`;
});

const SCRAMBLE_CHARS = '.:-=+*#%@01WM8&';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hue < 60) {
    rPrime = c;
    gPrime = x;
  } else if (hue < 120) {
    rPrime = x;
    gPrime = c;
  } else if (hue < 180) {
    gPrime = c;
    bPrime = x;
  } else if (hue < 240) {
    gPrime = x;
    bPrime = c;
  } else if (hue < 300) {
    rPrime = x;
    bPrime = c;
  } else {
    rPrime = c;
    bPrime = x;
  }

  return [
    Math.round((rPrime + m) * 255),
    Math.round((gPrime + m) * 255),
    Math.round((bPrime + m) * 255),
  ];
}

function getDotOrGlyphColor(
  colorMode: ColorMode,
  cell: CellSample,
  finalLum: number,
  timeSec: number,
  motionAmp: number,
  sparkBoost: number
): string {
  if (colorMode === 'mono') {
    const shadeIdx = Math.min(
      SHADE_COUNT - 1,
      Math.max(1, Math.round(finalLum * (SHADE_COUNT - 1)))
    );
    return SHADE_PALETTE[shadeIdx];
  }

  if (colorMode === 'original') {
    const baseLum = Math.max(0.04, cell.lum);
    const scale = (Math.pow(finalLum, 0.9) / baseLum) * (1 + sparkBoost * 0.45);
    const r = Math.min(255, Math.max(0, Math.round(cell.r * scale + sparkBoost * 70)));
    const g = Math.min(255, Math.max(0, Math.round(cell.g * scale + sparkBoost * 70)));
    const b = Math.min(255, Math.max(0, Math.round(cell.b * scale + sparkBoost * 70)));
    return `rgb(${r},${g},${b})`;
  }

  let hue = 0;
  let sat = 0.85;
  let light = 0.14 + Math.pow(finalLum, 0.86) * 0.68;

  if (colorMode === 'chromatic') {
    // Flowing multi-hue chromatic spectrum mapped across facial contours + gentle time drift
    const drift = motionAmp > 0 ? timeSec * 14 * motionAmp : 0;
    hue =
      cell.nx * 190 +
      cell.ny * 130 +
      (1 - finalLum) * 55 +
      Math.sin(cell.nx * 4.2 + cell.ny * 3.1) * 24 +
      drift;
    sat = 0.88 - finalLum * 0.16;
    light = 0.16 + Math.pow(finalLum, 0.84) * 0.66;
  } else if (colorMode === 'warm') {
    // Deep crimson shadows -> tangerine -> warm gold highlights
    hue = 8 + finalLum * 38 + Math.sin(cell.ny * 3 + cell.nx * 2) * 8;
    sat = 0.92 - finalLum * 0.18;
    light = 0.15 + Math.pow(finalLum, 0.85) * 0.68;
  } else if (colorMode === 'cool') {
    // Deep indigo shadows -> electric cobalt -> crisp ice-cyan highlights
    hue = 248 - finalLum * 58 + Math.cos(cell.nx * 3 + cell.ny * 2) * 10;
    sat = 0.9 - finalLum * 0.16;
    light = 0.16 + Math.pow(finalLum, 0.85) * 0.68;
  }

  if (sparkBoost > 0) {
    light = Math.min(0.95, light + sparkBoost * 0.25);
    sat = Math.max(0.25, sat - sparkBoost * 0.35);
  }

  const [r, g, b] = hslToRgb(hue, sat, Math.min(0.96, Math.max(0.05, light)));
  return `rgb(${r},${g},${b})`;
}

export const AsciiPortraitCanvas: React.FC<AsciiPortraitCanvasProps> = ({
  imageSrc,
  sourceMode,
  videoStream,
  settings,
  revealSeed,
  getAudioMetrics,
  onCanvasReady,
  onAsciiExportReady,
  onCameraFrameError,
  onZoomChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bloomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bloomTightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bloomWideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanlinePatternRef = useRef<CanvasPattern | null>(null);
  const prevTrailContextRef = useRef<{
    zoom: number;
    sourceMode: PortraitSourceMode;
    renderMode: RenderMode;
    revealSeed: number;
  }>({ zoom: 1, sourceMode: 'default', renderMode: 'dots', revealSeed: 1 });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const gridRef = useRef<{
    cols: number;
    rows: number;
    offsetX: number;
    offsetY: number;
    drawWidth: number;
    drawHeight: number;
    cellW: number;
    cellH: number;
    cells: CellSample[];
  } | null>(null);

  const pointerRef = useRef<{ x: number; y: number; active: boolean; strength: number }>({
    x: -9999,
    y: -9999,
    active: false,
    strength: 0,
  });

  const panRef = useRef<{
    x: number;
    y: number;
    dragging: boolean;
    lastX: number;
    lastY: number;
  }>({
    x: 0,
    y: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const revealStartRef = useRef<number>(performance.now());
  const prevGlyphPresetRef = useRef<GlyphPresetId>(settings.glyphPreset);
  const presetMorphRef = useRef<{
    fromPreset: GlyphPresetId;
    toPreset: GlyphPresetId;
    startTime: number;
    durationMs: number;
    active: boolean;
  }>({
    fromPreset: settings.glyphPreset,
    toPreset: settings.glyphPreset,
    startTime: 0,
    durationMs: 780,
    active: false,
  });
  const settingsRef = useRef<AsciiSettings>(settings);
  settingsRef.current = settings;
  const audioMetricsFnRef = useRef(getAudioMetrics);
  audioMetricsFnRef.current = getAudioMetrics;
  const shakeRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    lastImpulseAt: number;
    lastFrameAt: number;
  }>({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lastImpulseAt: 0,
    lastFrameAt: 0,
  });
  const sphereBlendRef = useRef<number>(settings.spherical ? 1 : 0);

  const prefersReducedMotion = useRef<boolean>(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    prefersReducedMotion.current = mq.matches;
    const listener = (e: MediaQueryListEvent) => {
      prefersReducedMotion.current = e.matches;
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    onCanvasReady?.(canvasRef.current);
    onAsciiExportReady?.(() => {
      const grid = gridRef.current;
      if (!grid) return '';
      const currentSettings = settingsRef.current;
      const ramp = GLYPH_PRESETS[currentSettings.glyphPreset].ramp;
      const rampLen = ramp.length;
      // Downsample slightly if grid is huge so email text remains readable (~72 chars wide)
      const stepX = Math.max(1, Math.ceil(grid.cols / 72));
      const stepY = Math.max(1, Math.ceil(stepX * 1.8));
      const lines: string[] = [];
      for (let y = 0; y < grid.rows; y += stepY) {
        let rowStr = '';
        for (let x = 0; x < grid.cols; x += stepX) {
          const cell = grid.cells[y * grid.cols + x];
          let v = cell.lum;
          if (currentSettings.invert) v = 1 - v;
          v = (v - 0.5) * currentSettings.contrast + 0.5 + currentSettings.brightness;
          v = Math.max(0, Math.min(1, v + cell.edge * 0.12));
          if (v < 0.065) {
            rowStr += ' ';
          } else {
            const rampIdx = Math.min(rampLen - 1, Math.max(1, Math.floor(v * (rampLen - 1))));
            rowStr += ramp[rampIdx];
          }
        }
        lines.push(rowStr.replace(/\s+$/, ''));
      }
      return lines.join('\n');
    });
    return () => {
      onCanvasReady?.(null);
    };
  }, [onCanvasReady, onAsciiExportReady]);

  useEffect(() => {
    revealStartRef.current = performance.now();
    if (trailCanvasRef.current) {
      const tCtx = trailCanvasRef.current.getContext('2d');
      tCtx?.clearRect(0, 0, trailCanvasRef.current.width, trailCanvasRef.current.height);
    }
  }, [revealSeed]);

  useEffect(() => {
    const prevPreset = prevGlyphPresetRef.current;
    if (prevPreset !== settings.glyphPreset) {
      if (settings.renderMode === 'ascii' && !prefersReducedMotion.current) {
        presetMorphRef.current = {
          fromPreset: prevPreset,
          toPreset: settings.glyphPreset,
          startTime: performance.now(),
          durationMs: 780,
          active: true,
        };
      } else {
        presetMorphRef.current.active = false;
      }
      prevGlyphPresetRef.current = settings.glyphPreset;
    }
  }, [settings.glyphPreset, settings.renderMode]);

  const sampleMediaToGrid = useCallback(
    (
      media: HTMLImageElement | HTMLVideoElement,
      mediaW: number,
      mediaH: number,
      viewportW: number,
      viewportH: number,
      cellSize: number,
      zoom: number,
      renderMode: RenderMode,
      mirrorHorizontal: boolean
    ) => {
      if (!mediaW || !mediaH || !viewportW || !viewportH) return;

      const paddingY = viewportH > 640 ? 28 : 16;
      const maxH = Math.max(200, viewportH - paddingY * 2);
      const maxW = Math.max(200, viewportW - 32);

      const aspect = mediaW / mediaH;
      let baseHeight = maxH;
      let baseWidth = baseHeight * aspect;

      if (baseWidth > maxW) {
        baseWidth = maxW;
        baseHeight = baseWidth / aspect;
      }

      const safeZoom = Math.max(0.5, Math.min(3.5, zoom || 1));
      const drawWidth = baseWidth * safeZoom;
      const drawHeight = baseHeight * safeZoom;

      // Scale character/dot size gently with zoom so zoomed regions remain crisp & detailed
      const effectiveCellSize =
        safeZoom >= 1
          ? cellSize * (1 + (safeZoom - 1) * 0.52)
          : cellSize * (1 - (1 - safeZoom) * 0.45);

      // Square cells for crisp circular dots; monospace aspect ratio for ASCII characters
      const cellW = renderMode === 'dots' ? effectiveCellSize * 0.94 : effectiveCellSize * 0.72;
      const cellH = renderMode === 'dots' ? effectiveCellSize * 0.94 : effectiveCellSize;

      const cols = Math.max(16, Math.floor(drawWidth / cellW));
      const rows = Math.max(16, Math.floor(drawHeight / cellH));

      const actualW = cols * cellW;
      const actualH = rows * cellH;
      const offsetX = (viewportW - actualW) * 0.5;
      const offsetY = (viewportH - actualH) * 0.5;

      if (!sampleCanvasRef.current) {
        sampleCanvasRef.current = document.createElement('canvas');
      }
      const sCanvas = sampleCanvasRef.current;
      if (sCanvas.width !== cols || sCanvas.height !== rows) {
        sCanvas.width = cols;
        sCanvas.height = rows;
      }

      const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
      if (!sCtx) return;

      sCtx.save();
      sCtx.clearRect(0, 0, cols, rows);
      if (mirrorHorizontal) {
        sCtx.translate(cols, 0);
        sCtx.scale(-1, 1);
      }
      sCtx.drawImage(media, 0, 0, cols, rows);
      sCtx.restore();

      const imgData = sCtx.getImageData(0, 0, cols, rows).data;
      const rawLum = new Float32Array(cols * rows);

      for (let i = 0; i < cols * rows; i++) {
        const idx = i * 4;
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];
        rawLum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      }

      const cells: CellSample[] = new Array(cols * rows);
      const originX = 0.5;
      const originY = 0.24;

      for (let y = 0; y < rows; y++) {
        const ny = y / Math.max(1, rows - 1);
        for (let x = 0; x < cols; x++) {
          const nx = x / Math.max(1, cols - 1);
          const idx = y * cols + x;
          const pIdx = idx * 4;
          const lum = rawLum[idx];

          const left = x > 0 ? rawLum[idx - 1] : lum;
          const right = x < cols - 1 ? rawLum[idx + 1] : lum;
          const up = y > 0 ? rawLum[idx - cols] : lum;
          const down = y < rows - 1 ? rawLum[idx + cols] : lum;
          const grad = Math.min(1, (Math.abs(right - left) + Math.abs(down - up)) * 2.2);

          const dx = nx - originX;
          const dy = (ny - originY) * 0.92;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const jitter = (hash2D(x, y) - 0.5) * 0.16;
          const revealOrder = Math.max(0, Math.min(1, ny * 0.55 + dist * 0.45 + jitter));

          cells[idx] = {
            r: imgData[pIdx],
            g: imgData[pIdx + 1],
            b: imgData[pIdx + 2],
            lum,
            edge: grad,
            nx,
            ny,
            phase: hash2D(x * 1.7, y * 2.3) * Math.PI * 2,
            revealOrder,
          };
        }
      }

      gridRef.current = {
        cols,
        rows,
        offsetX,
        offsetY,
        drawWidth: actualW,
        drawHeight: actualH,
        cellW,
        cellH,
        cells,
      };
    },
    []
  );

  useEffect(() => {
    if (sourceMode === 'camera') return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      loadedImageRef.current = img;
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        sampleMediaToGrid(
          img,
          img.naturalWidth,
          img.naturalHeight,
          rect.width || window.innerWidth,
          rect.height || window.innerHeight,
          settingsRef.current.cellSize,
          settingsRef.current.zoom,
          settingsRef.current.renderMode,
          settingsRef.current.mirror
        );
      }
      revealStartRef.current = performance.now();
    };
    img.src = imageSrc;

    return () => {
      cancelled = true;
    };
  }, [imageSrc, sourceMode, sampleMediaToGrid]);

  useEffect(() => {
    if (sourceMode !== 'camera' || !videoStream) {
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      return;
    }

    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.srcObject = videoStream;

    video.play().catch((err) => {
      onCameraFrameError?.(err instanceof Error ? err.message : 'Unable to start camera playback.');
    });

    videoRef.current = video;
    revealStartRef.current = performance.now();

    return () => {
      video.pause();
      video.srcObject = null;
      videoRef.current = null;
    };
  }, [sourceMode, videoStream, onCameraFrameError]);

  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = window.innerWidth;
      const height = window.innerHeight;
      if (width <= 0 || height <= 0) return;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      if (settings.zoom <= 1) {
        panRef.current.x = 0;
        panRef.current.y = 0;
      }

      if (sourceMode !== 'camera' && loadedImageRef.current) {
        sampleMediaToGrid(
          loadedImageRef.current,
          loadedImageRef.current.naturalWidth,
          loadedImageRef.current.naturalHeight,
          width,
          height,
          settings.cellSize,
          settings.zoom,
          settings.renderMode,
          settings.mirror
        );
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [settings.cellSize, settings.zoom, settings.renderMode, settings.mirror, sourceMode, sampleMediaToGrid]);

  useEffect(() => {
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      if (viewportW <= 0 || viewportH <= 0) return;

      const targetW = Math.max(1, Math.floor(viewportW * dpr));
      const targetH = Math.max(1, Math.floor(viewportH * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      if (canvas.width <= 0 || canvas.height <= 0) return;

      const currentSettings = settingsRef.current;

      if (sourceMode === 'camera' && videoRef.current && videoRef.current.readyState >= 2) {
        const v = videoRef.current;
        if (v.videoWidth > 0 && v.videoHeight > 0) {
          sampleMediaToGrid(
            v,
            v.videoWidth,
            v.videoHeight,
            viewportW,
            viewportH,
            currentSettings.cellSize,
            currentSettings.zoom,
            currentSettings.renderMode,
            !currentSettings.mirror
          );
        }
      }

      if (!offscreenRef.current) {
        offscreenRef.current = document.createElement('canvas');
      }
      const offCanvas = offscreenRef.current;
      if (offCanvas.width !== canvas.width || offCanvas.height !== canvas.height) {
        offCanvas.width = canvas.width;
        offCanvas.height = canvas.height;
      }

      const oCtx = offCanvas.getContext('2d');
      if (!oCtx) return;

      oCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      oCtx.clearRect(0, 0, viewportW, viewportH);

      const grid = gridRef.current;
      if (grid) {
        const { cols, rows, offsetX, offsetY, cellW, cellH, cells } = grid;
        const isDots = currentSettings.renderMode === 'dots';
        const ramp = GLYPH_PRESETS[currentSettings.glyphPreset].ramp;
        const rampLen = ramp.length;

        const reduced = prefersReducedMotion.current;
        const morph = presetMorphRef.current;
        let morphRaw = 1;
        let fromRamp = ramp;
        let morphing = false;
        if (morph.active && !isDots && !reduced) {
          morphRaw = (now - morph.startTime) / morph.durationMs;
          if (morphRaw >= 1) {
            morph.active = false;
            morphRaw = 1;
          } else {
            morphing = true;
            fromRamp = GLYPH_PRESETS[morph.fromPreset].ramp;
          }
        }
        const fromRampLen = fromRamp.length;
        const elapsedSec = (now - revealStartRef.current) / 1000;
        const revealDuration = reduced ? 0.01 : 3.6;
        const revealProgress = Math.min(1.28, elapsedSec / revealDuration);

        const motionAmp = reduced ? 0 : currentSettings.motion;
        const timeSec = now * 0.001;

        const audioMetrics =
          currentSettings.soundReactive && audioMetricsFnRef.current
            ? audioMetricsFnRef.current(currentSettings.soundSensitivity ?? 1.2)
            : { volume: 0, bass: 0, peak: 0 };
        const audioVol = reduced ? 0 : audioMetrics.volume;
        const audioBass = reduced ? 0 : audioMetrics.bass;
        const audioPeak = reduced ? 0 : audioMetrics.peak;

        const ptr = pointerRef.current;
        ptr.strength += ((ptr.active ? 1 : 0) - ptr.strength) * 0.12;

        if (!isDots) {
          const fontSize = Math.max(5, Math.round(cellH * 1.06));
          oCtx.font = `600 ${fontSize}px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
          oCtx.textAlign = 'center';
          oCtx.textBaseline = 'middle';
        }

        const scanY = ((timeSec * 0.16) % 1.3) - 0.15;
        const maxDotRadius = cellW * 0.46;

        // Apply clamped pan offset when zoomed in
        const maxPanX = Math.max(0, (grid.drawWidth - viewportW * 0.4) * 0.5);
        const maxPanY = Math.max(0, (grid.drawHeight - viewportH * 0.4) * 0.5);
        panRef.current.x = Math.max(-maxPanX, Math.min(maxPanX, panRef.current.x));
        panRef.current.y = Math.max(-maxPanY, Math.min(maxPanY, panRef.current.y));

        // Subtle spring-damped 2-6px micro-jolt screen shake on sudden sound peaks & bass hits
        const shake = shakeRef.current;
        const dt = Math.min(0.05, Math.max(0.001, (now - (shake.lastFrameAt || now)) / 1000));
        shake.lastFrameAt = now;

        if (currentSettings.soundReactive && currentSettings.soundShake && !reduced) {
          if ((audioPeak > 0.32 || audioBass > 0.65) && now - shake.lastImpulseAt > 90) {
            const impact = Math.min(
              1,
              Math.max(audioPeak * 1.15, (audioBass - 0.5) * 1.6)
            );
            const kick = 2 + impact * 4; // 2..6px target impulse scale
            const angle = now * 0.17 + audioBass * 11.3;
            shake.vx += Math.cos(angle) * kick * 24;
            shake.vy += Math.sin(angle) * kick * 24;
            shake.lastImpulseAt = now;
          }
          const ax = -280 * shake.x - 18 * shake.vx;
          const ay = -280 * shake.y - 18 * shake.vy;
          shake.vx += ax * dt;
          shake.vy += ay * dt;
          shake.x += shake.vx * dt;
          shake.y += shake.vy * dt;
          const mag = Math.hypot(shake.x, shake.y);
          if (mag > 6) {
            shake.x = (shake.x / mag) * 6;
            shake.y = (shake.y / mag) * 6;
          }
        } else if (Math.abs(shake.x) > 0.01 || Math.abs(shake.y) > 0.01) {
          shake.x *= 0.72;
          shake.y *= 0.72;
          shake.vx = 0;
          shake.vy = 0;
          if (Math.hypot(shake.x, shake.y) <= 0.02) {
            shake.x = 0;
            shake.y = 0;
          }
        } else {
          shake.x = 0;
          shake.y = 0;
          shake.vx = 0;
          shake.vy = 0;
        }

        const drawOriginX = offsetX + panRef.current.x + shake.x;
        const drawOriginY = offsetY + panRef.current.y + shake.y;

        // Smoothly interpolate spherical projection blend (0 = planar, 1 = 3D sphere)
        const targetSphere = currentSettings.spherical ? 1 : 0;
        if (reduced) {
          sphereBlendRef.current = targetSphere;
        } else {
          sphereBlendRef.current += (targetSphere - sphereBlendRef.current) * 0.14;
          if (Math.abs(targetSphere - sphereBlendRef.current) < 0.002) {
            sphereBlendRef.current = targetSphere;
          }
        }
        const sphereBlend = sphereBlendRef.current;
        const sphereCx = drawOriginX + grid.drawWidth * 0.5;
        const sphereCy = drawOriginY + grid.drawHeight * 0.5;
        const sphereR = Math.min(grid.drawWidth, grid.drawHeight) * 0.485;
        const sphereYaw =
          (ptr.active ? ((ptr.x - sphereCx) / Math.max(1, sphereR)) * 0.22 : 0) +
          (motionAmp > 0 ? Math.sin(timeSec * 0.65) * 0.15 * motionAmp : 0);

        // Viewport cell culling (disable tight rectangular cull while spherical warps edges inward)
        const startY =
          sphereBlend > 0.01
            ? 0
            : Math.max(0, Math.floor((-cellH - drawOriginY) / cellH));
        const endY =
          sphereBlend > 0.01
            ? rows - 1
            : Math.min(rows - 1, Math.ceil((viewportH + cellH - drawOriginY) / cellH));
        const startX =
          sphereBlend > 0.01
            ? 0
            : Math.max(0, Math.floor((-cellW - drawOriginX) / cellW));
        const endX =
          sphereBlend > 0.01
            ? cols - 1
            : Math.min(cols - 1, Math.ceil((viewportW + cellW - drawOriginX) / cellW));

        if (sphereBlend > 0.04) {
          oCtx.save();
          const rimGrad = oCtx.createRadialGradient(
            sphereCx - sphereR * 0.24,
            sphereCy - sphereR * 0.24,
            sphereR * 0.2,
            sphereCx,
            sphereCy,
            sphereR * 1.03
          );
          rimGrad.addColorStop(0, `rgba(125, 211, 252, ${0.04 * sphereBlend})`);
          rimGrad.addColorStop(0.84, `rgba(56, 189, 248, ${0.06 * sphereBlend})`);
          rimGrad.addColorStop(1, `rgba(56, 189, 248, ${0.18 * sphereBlend})`);
          oCtx.strokeStyle = `rgba(148, 163, 184, ${0.18 * sphereBlend})`;
          oCtx.lineWidth = 1.2;
          oCtx.fillStyle = rimGrad;
          oCtx.beginPath();
          oCtx.arc(sphereCx, sphereCy, sphereR * 1.01, 0, Math.PI * 2);
          oCtx.fill();
          oCtx.stroke();
          oCtx.restore();
        }

        for (let y = startY; y <= endY; y++) {
          const ny = y / Math.max(1, rows - 1);
          const py = drawOriginY + (y + 0.5) * cellH;
          const scanBoost =
            motionAmp > 0 ? Math.max(0, 1 - Math.abs(ny - scanY) * 9) * 0.06 * motionAmp : 0;

          for (let x = startX; x <= endX; x++) {
            const idx = y * cols + x;
            const cell = cells[idx];

            let v = cell.lum;
            if (currentSettings.invert) {
              v = 1 - v;
            }
            v = (v - 0.5) * currentSettings.contrast + 0.5 + currentSettings.brightness;
            v = v + cell.edge * 0.12;
            v = Math.max(0, Math.min(1, v));

            if (v < 0.065) continue;

            const deltaReveal = revealProgress - cell.revealOrder;
            if (deltaReveal <= 0) continue;

            const px = drawOriginX + (x + 0.5) * cellW;

            let shimmer = 0;
            if (motionAmp > 0) {
              const waveA = Math.sin(timeSec * 1.8 + x * 0.16 + y * 0.11 + cell.phase * 0.35);
              const waveB = Math.cos(timeSec * 2.9 - y * 0.21 + x * 0.09);
              shimmer = (waveA * 0.55 + waveB * 0.45) * 0.055 * motionAmp + scanBoost;
            }

            // Real-time microphone sound reactivity: radial bass ripple + intensity surge
            let audioLumBoost = 0;
            if (audioVol > 0.015) {
              const dxCenter = cell.nx - 0.5;
              const dyCenter = cell.ny - 0.5;
              const distCenter = Math.sqrt(dxCenter * dxCenter + dyCenter * dyCenter);
              const radialWave = Math.sin(distCenter * 11 - timeSec * 8.5);
              audioLumBoost =
                audioVol * 0.22 + radialWave * audioBass * 0.12 + audioPeak * 0.14;
            }

            let pointerInfluence = 0;
            if (ptr.strength > 0.01) {
              const dx = px - ptr.x;
              const dy = py - ptr.y;
              const distSq = dx * dx + dy * dy;
              const radius = 115;
              if (distSq < radius * radius) {
                pointerInfluence = (1 - Math.sqrt(distSq) / radius) * ptr.strength;
              }
            }

            let finalLum = Math.max(
              0,
              Math.min(1, v + shimmer + audioLumBoost + pointerInfluence * 0.22)
            );
            let sparkBoost = audioPeak * 0.35;
            if (deltaReveal < 0.16 && !reduced) {
              const settleT = deltaReveal / 0.16;
              sparkBoost = Math.max(sparkBoost, 1 - settleT);
              finalLum = Math.min(1, finalLum + (1 - settleT) * 0.42);
            }

            let drawX = px;
            let drawY = py;
            let sphereScale = 1;
            if (sphereBlend > 0.005) {
              const lat = (cell.ny - 0.5) * 2 * (Math.PI * 0.46);
              const lon = (cell.nx - 0.5) * 2 * (Math.PI * 0.46) + sphereYaw;
              const sx = Math.cos(lat) * Math.sin(lon);
              const sy = Math.sin(lat);
              const sz = Math.cos(lat) * Math.cos(lon);
              if (sz <= 0.02 && sphereBlend > 0.85) {
                continue;
              }
              const targetX = sphereCx + sx * sphereR;
              const targetY = sphereCy + sy * sphereR;
              drawX = px + (targetX - px) * sphereBlend;
              drawY = py + (targetY - py) * sphereBlend;
              const depthFactor = Math.max(0, sz);
              const limbShade = 0.32 + 0.68 * Math.pow(depthFactor, 0.52);
              finalLum *= 1 - sphereBlend * (1 - limbShade);
              sphereScale = 1 - sphereBlend * 0.38 * (1 - depthFactor);
            }

            if (audioVol > 0.03) {
              const jitterAmp = (audioVol * 2.4 + audioPeak * 3.8) * (0.4 + cell.edge * 0.6);
              drawX += Math.sin(timeSec * 34 + cell.phase * 5.0) * jitterAmp;
              drawY += Math.cos(timeSec * 29 + cell.phase * 3.7) * jitterAmp;
            }
            if (pointerInfluence > 0.02) {
              const angle = Math.atan2(drawY - ptr.y, drawX - ptr.x);
              const push = pointerInfluence * 5.5;
              drawX += Math.cos(angle) * push;
              drawY += Math.sin(angle) * push;
            }

            oCtx.fillStyle = getDotOrGlyphColor(
              currentSettings.colorMode,
              cell,
              finalLum,
              timeSec,
              motionAmp,
              sparkBoost
            );

            if (isDots) {
              const pulseScale =
                (motionAmp > 0
                  ? 1 + Math.sin(timeSec * 3.1 + cell.phase * 2.0) * 0.08 * motionAmp
                  : 1) *
                (1 + audioBass * 0.24);
              const radius = Math.max(
                0.7,
                maxDotRadius *
                  Math.pow(finalLum, 0.78) *
                  pulseScale *
                  sphereScale *
                  (1 + sparkBoost * 0.22 + pointerInfluence * 0.18)
              );
              oCtx.beginPath();
              oCtx.arc(drawX, drawY, radius, 0, Math.PI * 2);
              oCtx.fill();
            } else {
              let morphT = 1;
              if (morphing) {
                const wavePos =
                  cell.nx * 0.45 + cell.ny * 0.35 + (cell.phase / (Math.PI * 2)) * 0.2;
                const band = 0.34;
                const rawCellT = Math.max(
                  0,
                  Math.min(1, (morphRaw * (1 + band) - wavePos) / band)
                );
                morphT = rawCellT * rawCellT * (3 - 2 * rawCellT);
              }

              let char = ' ';
              let prevChar = ' ';

              if (deltaReveal < 0.16 && !reduced) {
                const settleT = deltaReveal / 0.16;
                const scrambleTick = Math.floor(timeSec * 26 + idx * 0.37);
                if (Math.random() > settleT * 0.85) {
                  char = SCRAMBLE_CHARS[(scrambleTick + idx) % SCRAMBLE_CHARS.length];
                } else {
                  const rampIdx = Math.min(
                    rampLen - 1,
                    Math.max(1, Math.floor(finalLum * (rampLen - 1)))
                  );
                  char = ramp[rampIdx];
                }
              } else {
                let glyphVal = finalLum;
                if (motionAmp > 0 && finalLum > 0.22) {
                  const microJitter =
                    Math.sin(timeSec * 3.8 + cell.phase * 3.0) * 0.045 * motionAmp;
                  glyphVal = Math.max(0.08, Math.min(1, glyphVal + microJitter));
                }
                if (audioVol > 0.04) {
                  const audioJitter =
                    Math.sin(timeSec * 22 + cell.phase * 4.0) * (audioVol * 0.22 + audioPeak * 0.18);
                  glyphVal = Math.max(0.08, Math.min(1, glyphVal + audioJitter));
                }
                const scrambleThreshold =
                  (pointerInfluence > 0.32 && Math.sin(timeSec * 24 + idx) > 0.2) ||
                  (audioPeak > 0.28 && Math.sin(timeSec * 30 + idx * 1.7) > 0.62 - audioPeak * 0.35);
                if (scrambleThreshold) {
                  const scrambleIdx = Math.floor(timeSec * 24 + idx) % SCRAMBLE_CHARS.length;
                  char = SCRAMBLE_CHARS[scrambleIdx];
                } else {
                  const rampIdx = Math.min(
                    rampLen - 1,
                    Math.max(1, Math.floor(glyphVal * (rampLen - 1)))
                  );
                  char = ramp[rampIdx];
                  if (morphing && morphT < 0.98) {
                    const prevIdx = Math.min(
                      fromRampLen - 1,
                      Math.max(1, Math.floor(glyphVal * (fromRampLen - 1)))
                    );
                    prevChar = fromRamp[prevIdx];
                  }
                }
              }

              const useSpherePerspective = sphereBlend > 0.02 && sphereScale < 0.985;
              if (useSpherePerspective) {
                oCtx.save();
                oCtx.translate(drawX, drawY);
                oCtx.scale(sphereScale, sphereScale);
              }
              const glyphX = useSpherePerspective ? 0 : drawX;
              const glyphY = useSpherePerspective ? 0 : drawY;

              if (morphing && morphT < 0.98 && deltaReveal >= 0.16) {
                if (morphT <= 0.02) {
                  if (prevChar !== ' ') {
                    oCtx.fillText(prevChar, glyphX, glyphY);
                  }
                } else {
                  const crest = Math.sin(morphT * Math.PI);
                  const sheenY = crest * 0.7;
                  if (prevChar !== ' ' && prevChar !== char) {
                    oCtx.globalAlpha = 1 - morphT;
                    oCtx.fillText(prevChar, glyphX, glyphY - sheenY);
                  }
                  if (char !== ' ') {
                    oCtx.globalAlpha = prevChar === char ? 1 : morphT;
                    oCtx.fillText(char, glyphX, glyphY + (prevChar === char ? 0 : sheenY));
                  }
                  oCtx.globalAlpha = 1;
                }
              } else if (char !== ' ') {
                oCtx.fillText(char, glyphX, glyphY);
              }

              if (useSpherePerspective) {
                oCtx.restore();
              }
            }
          }
        }
      }

      if (offCanvas.width <= 0 || offCanvas.height <= 0) return;

      const reducedMotion = prefersReducedMotion.current;
      const trailStrength = reducedMotion
        ? 0
        : Math.max(0, Math.min(0.94, currentSettings.motionTrail ?? 0.6));

      if (!trailCanvasRef.current) {
        trailCanvasRef.current = document.createElement('canvas');
      }
      const trailCanvas = trailCanvasRef.current;
      if (trailCanvas.width !== canvas.width || trailCanvas.height !== canvas.height) {
        trailCanvas.width = canvas.width;
        trailCanvas.height = canvas.height;
      }

      const prevTrailCtx = prevTrailContextRef.current;
      const trailResetNeeded =
        prevTrailCtx.zoom !== currentSettings.zoom ||
        prevTrailCtx.sourceMode !== sourceMode ||
        prevTrailCtx.renderMode !== currentSettings.renderMode;
      prevTrailCtx.zoom = currentSettings.zoom;
      prevTrailCtx.sourceMode = sourceMode;
      prevTrailCtx.renderMode = currentSettings.renderMode;

      const tCtx = trailCanvas.getContext('2d');
      if (tCtx && trailCanvas.width > 0 && trailCanvas.height > 0) {
        tCtx.setTransform(1, 0, 0, 1, 0, 0);
        if (trailResetNeeded || trailStrength <= 0.01) {
          tCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height);
        } else {
          // Decay previous frames smoothly toward transparency for ghosting trails
          const fadeAlpha = Math.max(0.06, 1 - trailStrength * 0.92);
          tCtx.save();
          tCtx.globalCompositeOperation = 'destination-out';
          tCtx.fillStyle = `rgba(0, 0, 0, ${fadeAlpha})`;
          tCtx.fillRect(0, 0, trailCanvas.width, trailCanvas.height);
          tCtx.restore();
        }
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (trailStrength > 0.01 && trailCanvas.width > 0 && trailCanvas.height > 0) {
        ctx.save();
        ctx.globalAlpha = 0.25 + trailStrength * 0.55;
        ctx.drawImage(trailCanvas, 0, 0);
        ctx.restore();
      }

      ctx.drawImage(offCanvas, 0, 0);

      // Stamp current live frame into persistent trail buffer for subsequent frames
      if (tCtx && trailStrength > 0.01 && trailCanvas.width > 0 && trailCanvas.height > 0) {
        tCtx.save();
        tCtx.globalCompositeOperation = 'source-over';
        tCtx.globalAlpha = 0.78;
        tCtx.drawImage(offCanvas, 0, 0);
        tCtx.restore();
      }

      // Multi-stage post-processing bloom for bright glyphs & luminous dots
      const liveAudioBloom =
        currentSettings.soundReactive && audioMetricsFnRef.current
          ? 1 + audioMetricsFnRef.current(currentSettings.soundSensitivity ?? 1.2).volume * 0.55
          : 1;
      const bloomAmount = currentSettings.glow
        ? Math.max(0, (currentSettings.bloomIntensity ?? 1.0) * liveAudioBloom)
        : 0;
      if (bloomAmount > 0.01 && grid) {
        if (!bloomCanvasRef.current) {
          bloomCanvasRef.current = document.createElement('canvas');
        }
        if (!bloomTightCanvasRef.current) {
          bloomTightCanvasRef.current = document.createElement('canvas');
        }
        if (!bloomWideCanvasRef.current) {
          bloomWideCanvasRef.current = document.createElement('canvas');
        }

        const extractCanvas = bloomCanvasRef.current;
        const tightCanvas = bloomTightCanvasRef.current;
        const wideCanvas = bloomWideCanvasRef.current;

        const eW = Math.max(64, Math.floor(viewportW * 0.45));
        const eH = Math.max(64, Math.floor(viewportH * 0.45));
        const tW = Math.max(48, Math.floor(viewportW * 0.25));
        const tH = Math.max(48, Math.floor(viewportH * 0.25));
        const wW = Math.max(32, Math.floor(viewportW * 0.11));
        const wH = Math.max(32, Math.floor(viewportH * 0.11));

        if (extractCanvas.width !== eW || extractCanvas.height !== eH) {
          extractCanvas.width = eW;
          extractCanvas.height = eH;
        }
        if (tightCanvas.width !== tW || tightCanvas.height !== tH) {
          tightCanvas.width = tW;
          tightCanvas.height = tH;
        }
        if (wideCanvas.width !== wW || wideCanvas.height !== wH) {
          wideCanvas.width = wW;
          wideCanvas.height = wH;
        }

        const eCtx = extractCanvas.getContext('2d');
        const tCtx = tightCanvas.getContext('2d');
        const wCtx = wideCanvas.getContext('2d');

        if (
          eCtx &&
          tCtx &&
          wCtx &&
          extractCanvas.width > 0 &&
          extractCanvas.height > 0 &&
          tightCanvas.width > 0 &&
          tightCanvas.height > 0 &&
          wideCanvas.width > 0 &&
          wideCanvas.height > 0
        ) {
          // Pass 1: Highlight extraction (self-multiply suppresses dim cells, preserves bright glyphs)
          eCtx.save();
          eCtx.globalCompositeOperation = 'source-over';
          eCtx.clearRect(0, 0, eW, eH);
          eCtx.imageSmoothingEnabled = true;
          eCtx.imageSmoothingQuality = 'high';
          eCtx.filter = 'brightness(1.22) contrast(1.28)';
          eCtx.drawImage(offCanvas, 0, 0, eW, eH);
          eCtx.filter = 'none';
          eCtx.globalCompositeOperation = 'multiply';
          eCtx.drawImage(extractCanvas, 0, 0, eW, eH);
          eCtx.restore();

          // Pass 2: Tight crisp phosphor halo
          tCtx.save();
          tCtx.clearRect(0, 0, tW, tH);
          tCtx.imageSmoothingEnabled = true;
          tCtx.imageSmoothingQuality = 'high';
          tCtx.filter = 'blur(3.5px)';
          tCtx.drawImage(extractCanvas, 0, 0, tW, tH);
          tCtx.restore();

          // Pass 3: Wide soft atmospheric bloom
          wCtx.save();
          wCtx.clearRect(0, 0, wW, wH);
          wCtx.imageSmoothingEnabled = true;
          wCtx.imageSmoothingQuality = 'high';
          wCtx.filter = 'blur(8px)';
          wCtx.drawImage(tightCanvas, 0, 0, wW, wH);
          wCtx.restore();

          // Composite both bloom octaves additively over the crisp base portrait
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';

          ctx.globalAlpha = Math.min(1, 0.44 * bloomAmount);
          ctx.drawImage(tightCanvas, 0, 0, canvas.width, canvas.height);

          ctx.globalAlpha = Math.min(1, 0.36 * bloomAmount);
          ctx.drawImage(wideCanvas, 0, 0, canvas.width, canvas.height);
          ctx.restore();
        }
      }

      // Subtle retro-CRT horizontal scanline overlay
      if (currentSettings.scanlines) {
        if (!scanlinePatternRef.current) {
          const patCanvas = document.createElement('canvas');
          patCanvas.width = 4;
          patCanvas.height = 3;
          const pCtx = patCanvas.getContext('2d');
          if (pCtx) {
            pCtx.clearRect(0, 0, 4, 3);
            pCtx.fillStyle = 'rgba(0, 0, 0, 0.28)';
            pCtx.fillRect(0, 2, 4, 1);
            scanlinePatternRef.current = ctx.createPattern(patCanvas, 'repeat');
          }
        }

        if (scanlinePatternRef.current) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = scanlinePatternRef.current;
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Soft rolling CRT electron-beam refresh band
          const reduced = prefersReducedMotion.current;
          if (!reduced && currentSettings.motion > 0) {
            const bandHeight = Math.max(40, canvas.height * 0.08);
            const bandProgress = ((now * 0.00014 * Math.max(0.4, currentSettings.motion)) % 1.3) - 0.15;
            const bandY = bandProgress * canvas.height;
            const grad = ctx.createLinearGradient(0, bandY - bandHeight, 0, bandY + bandHeight);
            grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
            grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.032)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, bandY - bandHeight, canvas.width, bandHeight * 2);
          }
          ctx.restore();
        }
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [sourceMode, sampleMediaToGrid]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (settingsRef.current.zoom <= 1) return;
    panRef.current.dragging = true;
    panRef.current.lastX = e.clientX;
    panRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current.x = e.clientX - rect.left;
    pointerRef.current.y = e.clientY - rect.top;
    pointerRef.current.active = true;

    if (panRef.current.dragging) {
      const dx = e.clientX - panRef.current.lastX;
      const dy = e.clientY - panRef.current.lastY;
      panRef.current.x += dx;
      panRef.current.y += dy;
      panRef.current.lastX = e.clientX;
      panRef.current.lastY = e.clientY;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panRef.current.dragging) {
      panRef.current.dragging = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
    panRef.current.dragging = false;
  };

  const handleDoubleClick = () => {
    panRef.current.x = 0;
    panRef.current.y = 0;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!onZoomChange) return;
    const delta = -e.deltaY * 0.0015;
    const next = Math.max(0.6, Math.min(3.0, Number((settingsRef.current.zoom + delta).toFixed(2))));
    if (next !== settingsRef.current.zoom) {
      onZoomChange(next);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onDoubleClick={handleDoubleClick}
      onWheel={handleWheel}
      aria-label="Living Color Dots and ASCII Portrait animated canvas"
      className={`block w-full h-full select-none touch-none ${
        settings.zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
      }`}
    />
  );
};
