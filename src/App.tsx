import React, { useState, useRef, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import { Box, Gamepad2, Grid3X3, Sparkles } from 'lucide-react';
import { AsciiPortraitCanvas } from './components/AsciiPortraitCanvas';
import { ControlDock } from './components/ControlDock';
import { GmailModal } from './components/GmailModal';
import { ThreeStageGame } from './components/ThreeStageGame';
import { AiStudioModal } from './components/AiStudioModal';
import { initAuth, logout } from './lib/gmailAuth';
import { SoundReactiveController } from './lib/soundReactive';
import {
  AsciiSettings,
  DEFAULT_ASCII_SETTINGS,
  PortraitSourceMode,
} from './types/ascii';

const DEFAULT_PORTRAIT_PATH =
  '/src/assets/images/living_ascii_selfie_portrait_1795927323568.jpg';

type AppWorkspaceMode = 'portrait2d' | 'stage3d' | 'game3d';

export function App() {
  const [workspaceMode, setWorkspaceMode] = useState<AppWorkspaceMode>('portrait2d');
  const [settings, setSettings] = useState<AsciiSettings>(DEFAULT_ASCII_SETTINGS);
  const [sourceMode, setSourceMode] = useState<PortraitSourceMode>('default');
  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundError, setSoundError] = useState<string | null>(null);
  const [revealSeed, setRevealSeed] = useState<number>(1);
  const [controlsOpen, setControlsOpen] = useState<boolean>(false);
  const [uiHidden, setUiHidden] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // AI Studio & Gmail Modal states
  const [aiStudioOpen, setAiStudioOpen] = useState<boolean>(false);
  const [gmailOpen, setGmailOpen] = useState<boolean>(false);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const asciiExportFnRef = useRef<(() => string) | null>(null);
  const customUrlRef = useRef<string | null>(null);
  const soundControllerRef = useRef<SoundReactiveController | null>(null);

  const stopCameraStream = useCallback(() => {
    setVideoStream((prev) => {
      if (prev) {
        prev.getTracks().forEach((track) => track.stop());
      }
      return null;
    });
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setAuthUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      () => {
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  // Clean up object URLs and media streams on unmount
  useEffect(() => {
    return () => {
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
      }
      stopCameraStream();
      soundControllerRef.current?.stop();
    };
  }, [stopCameraStream]);

  // Keyboard shortcut: 'H' toggles UI visibility, 'R' replays reveal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        gmailOpen ||
        aiStudioOpen
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setUiHidden((prev) => !prev);
      } else if ((e.key === 'r' || e.key === 'R') && workspaceMode === 'portrait2d') {
        setRevealSeed((s) => s + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gmailOpen, aiStudioOpen, workspaceMode]);

  const loadCustomImageUrl = useCallback(
    (nextUrl: string) => {
      stopCameraStream();
      setCameraError(null);
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
      }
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

  const handleUploadFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const nextUrl = URL.createObjectURL(file);
      loadCustomImageUrl(nextUrl);
    },
    [loadCustomImageUrl]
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

  const handleToggleSoundReactive = useCallback(async () => {
    setSoundError(null);
    if (settings.soundReactive) {
      soundControllerRef.current?.stop();
      setSettings((prev) => ({ ...prev, soundReactive: false }));
      return;
    }

    if (!soundControllerRef.current) {
      soundControllerRef.current = new SoundReactiveController();
    }

    try {
      await soundControllerRef.current.start();
      setSettings((prev) => ({ ...prev, soundReactive: true }));
    } catch (err) {
      soundControllerRef.current.stop();
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow mic access to use Sound Reactive mode.'
          : err instanceof Error
            ? err.message
            : 'Unable to access microphone for Sound Reactive mode.';
      setSoundError(message);
      setSettings((prev) => ({ ...prev, soundReactive: false }));
    }
  }, [settings.soundReactive]);

  const getAudioMetrics = useCallback((sensitivity: number) => {
    return soundControllerRef.current
      ? soundControllerRef.current.sample(sensitivity)
      : { volume: 0, bass: 0, peak: 0 };
  }, []);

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

  const handleAuthSuccess = useCallback((user: User, token: string) => {
    setAuthUser(user);
    setAccessToken(token);
    setNeedsAuth(false);
  }, []);

  const handleAuthReset = useCallback(async () => {
    await logout();
    setAuthUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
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

  const getCurrentPortraitDataUrl = useCallback(async () => {
    // Capture current 2D canvas if mounted, otherwise fetch active portrait image
    if (canvasRef.current && workspaceMode === 'portrait2d') {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const idx = dataUrl.indexOf(',');
      if (idx !== -1) {
        return {
          base64: dataUrl.slice(idx + 1),
          mimeType: 'image/png',
          previewUrl: dataUrl,
        };
      }
    }
    try {
      const response = await fetch(activeImageSrc);
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read portrait image.'));
        reader.readAsDataURL(blob);
      });
      const idx = dataUrl.indexOf(',');
      if (idx === -1) return null;
      return {
        base64: dataUrl.slice(idx + 1),
        mimeType: blob.type || 'image/jpeg',
        previewUrl: dataUrl,
      };
    } catch {
      return null;
    }
  }, [activeImageSrc, workspaceMode]);

  return (
    <main
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-screen h-screen bg-black overflow-hidden"
    >
      {/* Top-Left Title & Top-Right Workspace Switcher */}
      {!uiHidden && (
        <>
          <header className="fixed top-5 left-6 z-30 pointer-events-none select-none">
            <h1 className="text-sm font-medium tracking-tight text-zinc-200">
              Living ASCII Portrait
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              {workspaceMode === 'portrait2d'
                ? settings.zoom > 1
                  ? 'Drag to pan · Double-click to center · Press H for pure canvas'
                  : 'Move cursor to disturb · Press H for pure canvas'
                : workspaceMode === 'stage3d'
                  ? 'Drag to orbit · Scroll to zoom · Press H for pure view'
                  : 'Signal Breach · WASD / Arrows or Drag · Space to Dash'}
            </p>
          </header>

          <nav
            aria-label="Workspace Mode"
            className="fixed top-4 right-4 sm:right-6 z-30 flex items-center gap-1 p-1 bg-zinc-950/92 border border-white/12 rounded-xl shadow-xl"
          >
            <button
              type="button"
              onClick={() => setWorkspaceMode('portrait2d')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                workspaceMode === 'portrait2d'
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white hover:bg-white/8'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>2D Portrait</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('stage3d')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                workspaceMode === 'stage3d'
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white hover:bg-white/8'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Stage</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('game3d')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                workspaceMode === 'game3d'
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white hover:bg-white/8'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>3D Game</span>
            </button>

            <div className="w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setAiStudioOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/30 text-sky-200 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Studio</span>
            </button>
          </nav>
        </>
      )}

      {/* Primary Active Viewport */}
      {workspaceMode === 'portrait2d' ? (
        <>
          <AsciiPortraitCanvas
            imageSrc={activeImageSrc}
            sourceMode={sourceMode}
            videoStream={videoStream}
            settings={settings}
            revealSeed={revealSeed}
            getAudioMetrics={getAudioMetrics}
            onCanvasReady={(el) => {
              canvasRef.current = el;
            }}
            onAsciiExportReady={(fn) => {
              asciiExportFnRef.current = fn;
            }}
            onCameraFrameError={(msg) => setCameraError(msg)}
            onZoomChange={(nextZoom) =>
              setSettings((prev) => ({ ...prev, zoom: nextZoom }))
            }
          />

          <ControlDock
            settings={settings}
            onSettingsChange={setSettings}
            sourceMode={sourceMode}
            onReplayReveal={() => setRevealSeed((s) => s + 1)}
            onUploadFile={handleUploadFile}
            onToggleCamera={handleToggleCamera}
            onToggleSoundReactive={handleToggleSoundReactive}
            onResetDefault={handleResetDefault}
            onDownloadPng={handleDownloadPng}
            onOpenGmail={() => setGmailOpen(true)}
            gmailConnected={!needsAuth && Boolean(accessToken)}
            controlsOpen={controlsOpen}
            onToggleControlsOpen={() => setControlsOpen((o) => !o)}
            uiHidden={uiHidden}
            onToggleUiHidden={() => setUiHidden((h) => !h)}
            cameraError={cameraError}
            soundError={soundError}
          />
        </>
      ) : (
        <ThreeStageGame
          subMode={workspaceMode === 'stage3d' ? 'stage' : 'game'}
          portraitSrc={activeImageSrc}
          uiHidden={uiHidden}
          onToggleUiHidden={() => setUiHidden((h) => !h)}
        />
      )}

      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-40 bg-black/80 border-2 border-dashed border-white/30 m-4 rounded-2xl flex items-center justify-center pointer-events-none">
          <p className="text-base font-medium text-white">
            Drop a portrait image to render in 2D ASCII & 3D Relief
          </p>
        </div>
      )}

      {/* Gmail Modal */}
      <GmailModal
        open={gmailOpen}
        onClose={() => setGmailOpen(false)}
        user={authUser}
        accessToken={accessToken}
        needsAuth={needsAuth}
        onAuthSuccess={handleAuthSuccess}
        onAuthReset={handleAuthReset}
        getPortraitPngDataUrl={() => canvasRef.current?.toDataURL('image/png') ?? null}
        getPortraitAsciiText={() => asciiExportFnRef.current?.() ?? ''}
        onLoadImageFromGmail={loadCustomImageUrl}
      />

      {/* AI Media & Chat Studio Modal */}
      <AiStudioModal
        open={aiStudioOpen}
        onClose={() => setAiStudioOpen(false)}
        getCurrentPortraitDataUrl={getCurrentPortraitDataUrl}
      />
    </main>
  );
}

export default App;
