import React, { useEffect, useRef, useCallback } from 'react';
import {
  AsciiSettings,
  ColorMode,
  GLYPH_PRESETS,
  PortraitSourceMode,
  RenderMode,
} from '../types/ascii';

interface AsciiPortraitCanvasProps {
  imageSrc: string;
  sourceMode: PortraitSourceMode;
  videoStream: MediaStream | null;
  settings: AsciiSettings;
  revealSeed: number;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onCameraFrameError?: (message: string) => void;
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
  onCanvasReady,
  onCameraFrameError,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bloomCanvasRef = useRef<HTMLCanvasElement | null>(null);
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

  const revealStartRef = useRef<number>(performance.now());
  const settingsRef = useRef<AsciiSettings>(settings);
  settingsRef.current = settings;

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
    return () => onCanvasReady?.(null);
  }, [onCanvasReady]);

  useEffect(() => {
    revealStartRef.current = performance.now();
  }, [revealSeed]);

  const sampleMediaToGrid = useCallback(
    (
      media: HTMLImageElement | HTMLVideoElement,
      mediaW: number,
      mediaH: number,
      viewportW: number,
      viewportH: number,
      cellSize: number,
      renderMode: RenderMode,
      mirrorHorizontal: boolean
    ) => {
      if (!mediaW || !mediaH || !viewportW || !viewportH) return;

      const paddingY = viewportH > 640 ? 28 : 16;
      const maxH = Math.max(200, viewportH - paddingY * 2);
      const maxW = Math.max(200, viewportW - 32);

      const aspect = mediaW / mediaH;
      let drawHeight = maxH;
      let drawWidth = drawHeight * aspect;

      if (drawWidth > maxW) {
        drawWidth = maxW;
        drawHeight = drawWidth / aspect;
      }

      // Square cells for crisp circular dots; monospace aspect ratio for ASCII characters
      const cellW = renderMode === 'dots' ? cellSize * 0.94 : cellSize * 0.72;
      const cellH = renderMode === 'dots' ? cellSize * 0.94 : cellSize;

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
          settingsRef.current.renderMode,
          false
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
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      if (sourceMode !== 'camera' && loadedImageRef.current) {
        sampleMediaToGrid(
          loadedImageRef.current,
          loadedImageRef.current.naturalWidth,
          loadedImageRef.current.naturalHeight,
          width,
          height,
          settings.cellSize,
          settings.renderMode,
          false
        );
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [settings.cellSize, settings.renderMode, sourceMode, sampleMediaToGrid]);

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

      if (
        canvas.width !== Math.floor(viewportW * dpr) ||
        canvas.height !== Math.floor(viewportH * dpr)
      ) {
        canvas.width = Math.floor(viewportW * dpr);
        canvas.height = Math.floor(viewportH * dpr);
      }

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
            currentSettings.renderMode,
            true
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
      oCtx.fillStyle = '#000000';
      oCtx.fillRect(0, 0, viewportW, viewportH);

      const grid = gridRef.current;
      if (grid) {
        const { cols, rows, offsetX, offsetY, cellW, cellH, cells } = grid;
        const isDots = currentSettings.renderMode === 'dots';
        const ramp = GLYPH_PRESETS[currentSettings.glyphPreset].ramp;
        const rampLen = ramp.length;

        const reduced = prefersReducedMotion.current;
        const elapsedSec = (now - revealStartRef.current) / 1000;
        const revealDuration = reduced ? 0.01 : 3.6;
        const revealProgress = Math.min(1.28, elapsedSec / revealDuration);

        const motionAmp = reduced ? 0 : currentSettings.motion;
        const timeSec = now * 0.001;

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

        for (let y = 0; y < rows; y++) {
          const ny = y / Math.max(1, rows - 1);
          const py = offsetY + (y + 0.5) * cellH;
          const scanBoost =
            motionAmp > 0 ? Math.max(0, 1 - Math.abs(ny - scanY) * 9) * 0.06 * motionAmp : 0;

          for (let x = 0; x < cols; x++) {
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

            const px = offsetX + (x + 0.5) * cellW;

            let shimmer = 0;
            if (motionAmp > 0) {
              const waveA = Math.sin(timeSec * 1.8 + x * 0.16 + y * 0.11 + cell.phase * 0.35);
              const waveB = Math.cos(timeSec * 2.9 - y * 0.21 + x * 0.09);
              shimmer = (waveA * 0.55 + waveB * 0.45) * 0.055 * motionAmp + scanBoost;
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

            let finalLum = Math.max(0, Math.min(1, v + shimmer + pointerInfluence * 0.22));
            let sparkBoost = 0;
            if (deltaReveal < 0.16 && !reduced) {
              const settleT = deltaReveal / 0.16;
              sparkBoost = 1 - settleT;
              finalLum = Math.min(1, finalLum + sparkBoost * 0.42);
            }

            let drawX = px;
            let drawY = py;
            if (pointerInfluence > 0.02) {
              const angle = Math.atan2(py - ptr.y, px - ptr.x);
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
                motionAmp > 0
                  ? 1 + Math.sin(timeSec * 3.1 + cell.phase * 2.0) * 0.08 * motionAmp
                  : 1;
              const radius = Math.max(
                0.7,
                maxDotRadius *
                  Math.pow(finalLum, 0.78) *
                  pulseScale *
                  (1 + sparkBoost * 0.22 + pointerInfluence * 0.18)
              );
              oCtx.beginPath();
              oCtx.arc(drawX, drawY, radius, 0, Math.PI * 2);
              oCtx.fill();
            } else {
              let char = ' ';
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
                if (pointerInfluence > 0.32 && Math.sin(timeSec * 24 + idx) > 0.2) {
                  const scrambleIdx = Math.floor(timeSec * 18 + idx) % SCRAMBLE_CHARS.length;
                  char = SCRAMBLE_CHARS[scrambleIdx];
                } else {
                  const rampIdx = Math.min(
                    rampLen - 1,
                    Math.max(1, Math.floor(glyphVal * (rampLen - 1)))
                  );
                  char = ramp[rampIdx];
                }
              }

              if (char === ' ') continue;
              oCtx.fillText(char, drawX, drawY);
            }
          }
        }
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(offCanvas, 0, 0);

      if (currentSettings.glow && grid) {
        if (!bloomCanvasRef.current) {
          bloomCanvasRef.current = document.createElement('canvas');
        }
        const bloom = bloomCanvasRef.current;
        const bW = Math.max(64, Math.floor(viewportW * 0.22));
        const bH = Math.max(64, Math.floor(viewportH * 0.22));
        if (bloom.width !== bW || bloom.height !== bH) {
          bloom.width = bW;
          bloom.height = bH;
        }
        const bCtx = bloom.getContext('2d');
        if (bCtx) {
          bCtx.clearRect(0, 0, bW, bH);
          bCtx.imageSmoothingEnabled = true;
          bCtx.imageSmoothingQuality = 'high';
          bCtx.drawImage(offCanvas, 0, 0, bW, bH);

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.32;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(bloom, 0, 0, canvas.width, canvas.height);
          ctx.restore();
        }
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [sourceMode, sampleMediaToGrid]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current.x = e.clientX - rect.left;
    pointerRef.current.y = e.clientY - rect.top;
    pointerRef.current.active = true;
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="Living Color Dots and ASCII Portrait animated canvas"
      className="block w-full h-full cursor-crosshair select-none touch-none"
    />
  );
};
