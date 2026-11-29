import React, { useState, useRef, useEffect, useCallback } from 'react';
import { AsciiPortraitCanvas } from './components/AsciiPortraitCanvas';
import { ControlDock } from './components/ControlDock';
import {
  AsciiSettings,
  DEFAULT_ASCII_SETTINGS,
  PortraitSourceMode,
} from './types/ascii';

const DEFAULT_PORTRAIT_PATH =
  '/src/assets/images/living_ascii_selfie_portrait_1795927323568.jpg';

export function App() {
  const [settings, setSettings] = useState<AsciiSettings>(DEFAULT_ASCII_SETTINGS);
  const [sourceMode, setSourceMode] = useState<PortraitSourceMode>('default');
  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [revealSeed, setRevealSeed] = useState<number>(1);
  const [controlsOpen, setControlsOpen] = useState<boolean>(false);
  const [uiHidden, setUiHidden] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const customUrlRef = useRef<string | null>(null);

  const stopCameraStream = useCallback(() => {
    setVideoStream((prev) => {
      if (prev) {
        prev.getTracks().forEach((track) => track.stop());
      }
      return null;
    });
  }, []);

  // Clean up object URLs and media streams on unmount
  useEffect(() => {
    return () => {
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
      }
      stopCameraStream();
    };
  }, [stopCameraStream]);

  // Keyboard shortcut: 'H' toggles UI visibility, 'R' replays reveal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setUiHidden((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        setRevealSeed((s) => s + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUploadFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return;
      stopCameraStream();
      setCameraError(null);
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(file);
      customUrlRef.current = nextUrl;
      setCustomImageUrl(nextUrl);
      setSourceMode('upload');
      setSettings((prev) => ({
        ...prev,
        colorMode: 'original',
      }));
      setRevealSeed((s) => s + 1);
    },
    [stopCameraStream]
  );

  const handleToggleCamera = useCallback(async () => {
    if (sourceMode === 'camera') {
      stopCameraStream();
      setSourceMode(customImageUrl ? 'upload' : 'default');
      if (!customImageUrl) {
        setSettings((prev) => ({ ...prev, colorMode: 'chromatic' }));
      }
      setRevealSeed((s) => s + 1);
      return;
    }

    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } },
        audio: false,
      });
      setVideoStream(stream);
      setSourceMode('camera');
      setSettings((prev) => ({ ...prev, colorMode: 'original' }));
      setRevealSeed((s) => s + 1);
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Please allow camera access or upload a photo.'
          : 'Unable to access camera. Check device permissions or upload a photo.';
      setCameraError(message);
    }
  }, [sourceMode, customImageUrl, stopCameraStream]);

  const handleResetDefault = useCallback(() => {
    stopCameraStream();
    setCameraError(null);
    if (customUrlRef.current) {
      URL.revokeObjectURL(customUrlRef.current);
      customUrlRef.current = null;
    }
    setCustomImageUrl(null);
    setSourceMode('default');
    setSettings((prev) => ({ ...prev, colorMode: 'chromatic' }));
    setRevealSeed((s) => s + 1);
  }, [stopCameraStream]);

  const handleDownloadPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `living-ascii-portrait-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  }, []);

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (e.currentTarget === e.target) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleUploadFile(file);
    }
  };

  const activeImageSrc =
    sourceMode === 'upload' && customImageUrl ? customImageUrl : DEFAULT_PORTRAIT_PATH;

  return (
    <main
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-screen h-screen bg-black overflow-hidden"
    >
      {/* Subtle top-left editorial title (fades when UI is hidden so canvas matches video 1:1) */}
      {!uiHidden && (
        <header className="fixed top-5 left-6 z-20 pointer-events-none select-none">
          <h1 className="text-sm font-medium tracking-tight text-zinc-200">
            Living ASCII Portrait
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Move cursor to disturb · Press H for pure canvas
          </p>
        </header>
      )}

      {/* Full-viewport Living ASCII Portrait Canvas */}
      <AsciiPortraitCanvas
        imageSrc={activeImageSrc}
        sourceMode={sourceMode}
        videoStream={videoStream}
        settings={settings}
        revealSeed={revealSeed}
        onCanvasReady={(el) => {
          canvasRef.current = el;
        }}
        onCameraFrameError={(msg) => setCameraError(msg)}
      />

      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm border-2 border-dashed border-white/30 m-4 rounded-2xl flex items-center justify-center pointer-events-none">
          <p className="text-base font-medium text-white">
            Drop a portrait image to render in ASCII
          </p>
        </div>
      )}

      {/* Floating Minimal Studio Dock */}
      <ControlDock
        settings={settings}
        onSettingsChange={setSettings}
        sourceMode={sourceMode}
        onReplayReveal={() => setRevealSeed((s) => s + 1)}
        onUploadFile={handleUploadFile}
        onToggleCamera={handleToggleCamera}
        onResetDefault={handleResetDefault}
        onDownloadPng={handleDownloadPng}
        controlsOpen={controlsOpen}
        onToggleControlsOpen={() => setControlsOpen((o) => !o)}
        uiHidden={uiHidden}
        onToggleUiHidden={() => setUiHidden((h) => !h)}
        cameraError={cameraError}
      />
    </main>
  );
}

export default App;
