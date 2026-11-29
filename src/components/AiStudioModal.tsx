import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  Film,
  Music,
  MessageSquare,
  Upload,
  Sparkles,
  Download,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';

export type AiStudioTab = 'chat' | 'video' | 'music';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
}

interface AiStudioModalProps {
  open: boolean;
  onClose: () => void;
  getCurrentPortraitDataUrl: () => Promise<{ base64: string; mimeType: string; previewUrl: string } | null>;
}

const CHAT_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (General)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fast)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Complex)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deep Reasoning)' },
] as const;

const SYSTEM_ROLES = [
  {
    id: 'director',
    label: 'Creative Director',
    prompt:
      'You are the Creative Director for a Living ASCII Portrait and 3D Digital Studio. Give concise, high-taste art direction, lighting suggestions, and prompt ideas.',
  },
  {
    id: 'engineer',
    label: 'ASCII & Shader Engineer',
    prompt:
      'You are a graphics and creative-coding engineer specializing in HTML5 canvas ASCII dithering, Three.js PBR shaders, and procedural textures. Be direct and technical.',
  },
  {
    id: 'choreographer',
    label: '3D Stage & Motion Stylist',
    prompt:
      'You are a kinetic motion and 3D stage lighting stylist for the Living ASCII Portrait studio. Recommend expressive spherical sculpture setups, sound-reactive tuning, and visual compositions.',
  },
] as const;

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export const AiStudioModal: React.FC<AiStudioModalProps> = ({
  open,
  onClose,
  getCurrentPortraitDataUrl,
}) => {
  const [activeTab, setActiveTab] = useState<AiStudioTab>('chat');

  // Chat state
  const [chatModel, setChatModel] = useState<string>('gemini-4-hydrogen');
  const [roleId, setRoleId] = useState<string>('director');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Studio assistant ready. Ask for portrait styling presets, 3D shader tips, or prompts for Omni video and Lyria tracks.',
      model: 'gemini-4-hydrogen',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Video state
  const [videoMode, setVideoMode] = useState<'image' | 'text'>('image');
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoDuration, setVideoDuration] = useState<string>('6s');
  const [videoPrompt, setVideoPrompt] = useState<string>(
    'Subtle cinematic portrait motion with drifting cybernetic light and crisp optical focus.'
  );
  const [videoImage, setVideoImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [videoResultUrl, setVideoResultUrl] = useState<string | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const videoFileRef = useRef<HTMLInputElement | null>(null);

  // Music state
  const [musicModel, setMusicModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>(
    'lyria-3-clip-preview'
  );
  const [musicPrompt, setMusicPrompt] = useState<string>(
    'Moody analog synthesizer pulse with warm sub-bass and crisp arpeggiated highlights.'
  );
  const [inspireFromPortrait, setInspireFromPortrait] = useState<boolean>(false);
  const [musicResultUrl, setMusicResultUrl] = useState<string | null>(null);
  const [musicLyrics, setMusicLyrics] = useState<string>('');
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);

  const blobUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, chatBusy]);

  if (!open) return null;

  const activeRole = SYSTEM_ROLES.find((r) => r.id === roleId) ?? SYSTEM_ROLES[0];

  const handleSendChat = async (overrideText?: string) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || chatBusy) return;
    setChatError(null);
    if (!overrideText) setChatInput('');

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setChatBusy(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => m.id !== 'welcome')
        .slice(0, -1)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: chatModel,
          systemInstruction: activeRole.prompt,
          history: historyPayload,
          message: text,
        }),
      });
      const data = (await res.json()) as { reply?: string; model?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Chat request failed (${res.status})`);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply || '',
          model: data.model || chatModel,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach Gemini chat API.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleUploadVideoPhoto = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) return;
      const base64 = result.slice(commaIdx + 1);
      setVideoImage({
        base64,
        mimeType: file.type || 'image/png',
        previewUrl: result,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUsePortraitForVideo = async () => {
    const data = await getCurrentPortraitDataUrl();
    if (data) {
      setVideoImage(data);
    }
  };

  const handleGenerateVideo = async () => {
    if (videoBusy) return;
    setVideoError(null);
    if (videoMode === 'image' && !videoImage) {
      setVideoError('Upload a photo or click "Use Active Portrait" first.');
      return;
    }
    if (videoMode === 'text' && !videoPrompt.trim()) {
      setVideoError('Enter a video prompt first.');
      return;
    }

    setVideoBusy(true);
    try {
      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: videoPrompt.trim(),
          aspectRatio: videoAspect,
          duration: videoDuration,
          imageBase64: videoMode === 'image' ? videoImage?.base64 : undefined,
          imageMimeType: videoMode === 'image' ? videoImage?.mimeType : undefined,
        }),
      });
      const data = (await res.json()) as {
        videoBase64?: string | null;
        videoUri?: string | null;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Video request failed (${res.status})`);
      }

      if (data.videoBase64) {
        const url = base64ToBlobUrl(data.videoBase64, data.mimeType || 'video/mp4');
        blobUrlsRef.current.push(url);
        setVideoResultUrl(url);
      } else if (data.videoUri) {
        setVideoResultUrl(data.videoUri);
      } else {
        throw new Error('No video stream was returned.');
      }
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video generation failed.');
    } finally {
      setVideoBusy(false);
    }
  };

  const handleGenerateMusic = async () => {
    if (musicBusy) return;
    setMusicError(null);
    if (!musicPrompt.trim()) {
      setMusicError('Enter a music prompt first.');
      return;
    }

    setMusicBusy(true);
    setMusicLyrics('');
    try {
      let portraitData: { base64: string; mimeType: string } | null = null;
      if (inspireFromPortrait) {
        portraitData = await getCurrentPortraitDataUrl();
      }

      const res = await fetch('/api/music/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: musicModel,
          prompt: musicPrompt.trim(),
          imageBase64: portraitData?.base64,
          imageMimeType: portraitData?.mimeType,
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        lyrics?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Music request failed (${res.status})`);
      }
      if (!data.audioBase64) {
        throw new Error('Lyria did not return encoded audio data.');
      }
      const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      blobUrlsRef.current.push(url);
      setMusicResultUrl(url);
      setMusicLyrics(data.lyrics || '');
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Music generation failed.');
    } finally {
      setMusicBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gemini Media and Chat Studio"
      className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl max-h-[88vh] bg-zinc-950 border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header + Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white tracking-tight">
              AI Media Studio
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === 'chat'
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === 'video'
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Omni Video</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('music')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === 'music'
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>Lyria Music</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Studio"
            className="p-1.5 text-zinc-400 hover:text-white rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'chat' && (
            <div className="flex flex-col h-[56vh] min-h-[380px]">
              {/* Model & Persona Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-zinc-400">Model</span>
                  <select
                    value={chatModel}
                    onChange={(e) => setChatModel(e.target.value)}
                    className="bg-zinc-900 border border-white/12 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-white/30"
                  >
                    {CHAT_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-col gap-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Assistant Role</span>
                    <button
                      type="button"
                      onClick={() =>
                        setMessages((prev) => prev.slice(0, 1))
                      }
                      className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear
                    </button>
                  </div>
                  <select
                    value={roleId}
                    onChange={(e) => setRoleId(e.target.value)}
                    className="bg-zinc-900 border border-white/12 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-white/30"
                  >
                    {SYSTEM_ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Scrollable Message Thread */}
              <div
                ref={chatScrollRef}
                className="flex-1 overflow-y-auto bg-zinc-900/60 border border-white/10 rounded-xl p-4 space-y-3"
              >
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-white text-black font-medium'
                          : 'bg-zinc-800/90 text-zinc-100 border border-white/10'
                      }`}
                    >
                      {msg.text}
                    </div>
                    {msg.role === 'model' && msg.model && (
                      <span className="text-[10px] font-mono text-zinc-500 mt-1 px-1">
                        {msg.model}
                      </span>
                    )}
                  </div>
                ))}
                {chatBusy && (
                  <div className="text-xs text-zinc-400 italic">Thinking…</div>
                )}
              </div>

              {chatError && (
                <div className="mt-2 px-3 py-2 text-xs text-red-200 bg-red-950/75 border border-red-500/30 rounded-lg">
                  {chatError}
                </div>
              )}

              {/* Quick Starters & Input */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[
                  'Suggest an atmospheric ASCII portrait preset',
                  'Write a kinetic video prompt for my portrait',
                  'Recommend 3D Stage spherical sculpture lighting ideas',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void handleSendChat(chip)}
                    className="px-2.5 py-1 text-[11px] bg-white/5 hover:bg-white/10 border border-white/10 rounded-md text-zinc-300 transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChat();
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask Gemini about portraits, 3D stage lighting, or video prompts…"
                  className="flex-1 bg-zinc-900 border border-white/12 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                />
                <button
                  type="submit"
                  disabled={chatBusy || !chatInput.trim()}
                  className="px-4 py-2.5 bg-white hover:bg-zinc-200 disabled:opacity-40 text-black text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}

          {activeTab === 'video' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => setVideoMode('image')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      videoMode === 'image'
                        ? 'bg-white text-black'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Animate Photo (Image-to-Video)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoMode('text')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      videoMode === 'text'
                        ? 'bg-white text-black'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Text-to-Video
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                    {(['16:9', '9:16'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setVideoAspect(ratio)}
                        className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                          videoAspect === ratio
                            ? 'bg-sky-400 text-black font-semibold'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                  <select
                    value={videoDuration}
                    onChange={(e) => setVideoDuration(e.target.value)}
                    className="bg-zinc-900 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200"
                  >
                    <option value="5s">5s</option>
                    <option value="6s">6s</option>
                    <option value="8s">8s</option>
                    <option value="10s">10s</option>
                  </select>
                </div>
              </div>

              {videoMode === 'image' && (
                <div className="flex flex-wrap items-center gap-3 p-3.5 bg-zinc-900/60 border border-white/10 rounded-xl">
                  <input
                    ref={videoFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadVideoPhoto(f);
                      e.target.value = '';
                    }}
                  />
                  {videoImage ? (
                    <img
                      src={videoImage.previewUrl}
                      alt="Source frame"
                      className="w-16 h-16 object-cover rounded-lg border border-white/15"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-lg border border-dashed border-white/20 flex items-center justify-center text-zinc-500">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => videoFileRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-lg transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUsePortraitForVideo()}
                      className="px-3 py-1.5 text-xs font-medium bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 rounded-lg transition-colors"
                    >
                      Use Active Portrait
                    </button>
                  </div>
                </div>
              )}

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="text-zinc-400">Motion / Scene Prompt (gemini-omni-1.2-flash)</span>
                <textarea
                  rows={3}
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                  className="bg-zinc-900 border border-white/12 rounded-xl p-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                  placeholder="Describe the camera movement, lighting shift, and subject motion…"
                />
              </label>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-500">
                  Uses Gemini Interactions API (`gemini-omni-1.2-flash`, 720p). Requires paid API key.
                </span>
                <button
                  type="button"
                  onClick={() => void handleGenerateVideo()}
                  disabled={videoBusy}
                  className="px-4 py-2 bg-white hover:bg-zinc-200 disabled:opacity-45 text-black text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  {videoBusy ? 'Rendering Video…' : 'Generate Video'}
                </button>
              </div>

              {videoError && (
                <div className="px-3.5 py-2.5 text-xs text-red-200 bg-red-950/75 border border-red-500/30 rounded-xl">
                  {videoError}
                </div>
              )}

              {videoResultUrl && (
                <div className="p-3 bg-zinc-900/70 border border-white/12 rounded-xl space-y-2.5">
                  <video
                    src={videoResultUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="w-full max-h-72 rounded-lg bg-black"
                  />
                  <div className="flex justify-end">
                    <a
                      href={videoResultUrl}
                      download={`omni-video-${Date.now()}.mp4`}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download MP4</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'music' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-zinc-400">Lyria Model</span>
                  <select
                    value={musicModel}
                    onChange={(e) =>
                      setMusicModel(
                        e.target.value as 'lyria-3-clip-preview' | 'lyria-3-pro-preview'
                      )
                    }
                    className="bg-zinc-900 border border-white/12 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="lyria-3-clip-preview">
                      lyria-3-clip-preview (30s Clip)
                    </option>
                    <option value="lyria-3-pro-preview">
                      lyria-3-pro-preview (Full Track)
                    </option>
                  </select>
                </label>

                <label className="flex items-center gap-2.5 pt-5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inspireFromPortrait}
                    onChange={(e) => setInspireFromPortrait(e.target.checked)}
                    className="accent-sky-400"
                  />
                  <span>Inspire soundtrack mood from active portrait</span>
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="text-zinc-400">Music Prompt</span>
                <textarea
                  rows={3}
                  value={musicPrompt}
                  onChange={(e) => setMusicPrompt(e.target.value)}
                  className="bg-zinc-900 border border-white/12 rounded-xl p-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                  placeholder="Describe tempo, instruments, mood, and texture…"
                />
              </label>

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Atmospheric darkroom ambient with warm tape hiss and slow Rhodes chords',
                  'High-energy 132 BPM arcade synthwave with punchy bassline',
                  'Minimalist cinematic piano & cello underscore',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMusicPrompt(preset)}
                    className="px-2.5 py-1 text-[11px] bg-white/5 hover:bg-white/10 border border-white/10 rounded-md text-zinc-300 transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-500">
                  Streams encoded WAV audio via Lyria. Requires paid API key.
                </span>
                <button
                  type="button"
                  onClick={() => void handleGenerateMusic()}
                  disabled={musicBusy}
                  className="px-4 py-2 bg-white hover:bg-zinc-200 disabled:opacity-45 text-black text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  {musicBusy ? 'Composing Track…' : 'Generate Music'}
                </button>
              </div>

              {musicError && (
                <div className="px-3.5 py-2.5 text-xs text-red-200 bg-red-950/75 border border-red-500/30 rounded-xl">
                  {musicError}
                </div>
              )}

              {musicResultUrl && (
                <div className="p-4 bg-zinc-900/70 border border-white/12 rounded-xl space-y-3">
                  <audio src={musicResultUrl} controls className="w-full" />
                  {musicLyrics && (
                    <div className="text-xs text-zinc-300 bg-black/40 border border-white/8 rounded-lg p-3 whitespace-pre-wrap max-h-36 overflow-y-auto">
                      {musicLyrics}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <a
                      href={musicResultUrl}
                      download={`lyria-track-${Date.now()}.wav`}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Audio</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
