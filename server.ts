import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Modality, type Content } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const ALLOWED_MUSIC_MODELS = new Set([
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Set your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('not configured')
  ) {
    return {
      status: 400,
      message:
        'Invalid or missing Gemini API key. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'Permission denied by Gemini API. Paid models require a billing-enabled API key in Settings > Secrets.',
    };
  }
  if (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('billing')
  ) {
    return {
      status: 429,
      message:
        'Quota exceeded or paid API key required for this model. Select a paid API key in Settings > Secrets or switch to Gemini 4 Hydrogen / Flash Lite.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Requested Gemini model was not found or is unavailable for this key (${raw}).`,
    };
  }
  return { status: 500, message: raw || 'Gemini API request failed.' };
}

interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Multi-turn Gemini Chatbot
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const {
        model = 'gemini-4-hydrogen',
        systemInstruction,
        history = [],
        message,
      } = req.body as {
        model?: string;
        systemInstruction?: string;
        history?: ChatTurnInput[];
        message?: string;
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      if (!ALLOWED_CHAT_MODELS.has(model)) {
        res.status(400).json({ error: `Unsupported chat model: ${model}` });
        return;
      }

      const ai = getGeminiClient();

      const contents: Content[] = [];
      if (Array.isArray(history)) {
        for (const turn of history.slice(-24)) {
          if (
            turn &&
            (turn.role === 'user' || turn.role === 'model') &&
            typeof turn.text === 'string' &&
            turn.text.trim()
          ) {
            contents.push({
              role: turn.role,
              parts: [{ text: turn.text }],
            });
          }
        }
      }
      contents.push({
        role: 'user',
        parts: [{ text: message.trim() }],
      });

      const response = await ai.models.generateContent({
        model,
        contents,
        config: systemInstruction
          ? { systemInstruction: String(systemInstruction).slice(0, 2000) }
          : undefined,
      });

      const reply = response.text ?? '';
      res.json({ reply, model });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Video Generation via Gemini Interactions API (Text-to-Video & Image-to-Video)
  app.post('/api/video/generate', async (req: Request, res: Response) => {
    try {
      const {
        prompt,
        aspectRatio = '16:9',
        duration = '6s',
        imageBase64,
        imageMimeType,
      } = req.body as {
        prompt?: string;
        aspectRatio?: '16:9' | '9:16';
        duration?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };

      const cleanPrompt = typeof prompt === 'string' ? prompt.trim() : '';
      if (!cleanPrompt && !imageBase64) {
        res.status(400).json({
          error: 'Provide a text prompt or an input photo to animate.',
        });
        return;
      }

      const safeAspect = aspectRatio === '9:16' ? '9:16' : '16:9';
      const safeDuration =
        typeof duration === 'string' && /^([3-9]|1[0-5])s$/.test(duration)
          ? duration
          : '6s';

      const ai = getGeminiClient();

      const inputPayload = imageBase64
        ? [
            {
              type: 'image' as const,
              mime_type: imageMimeType || 'image/jpeg',
              data: imageBase64,
            },
            {
              type: 'text' as const,
              text:
                cleanPrompt ||
                'Animate this portrait with subtle cinematic camera drift and atmospheric light.',
            },
          ]
        : cleanPrompt;

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: inputPayload,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: safeAspect,
            duration: safeDuration,
            resolution: '720p',
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart || (!videoPart.data && !videoPart.uri)) {
        res.status(502).json({
          error: 'Video generation completed without video output data.',
        });
        return;
      }

      res.json({
        videoBase64: videoPart.data ?? null,
        videoUri: videoPart.uri ?? null,
        mimeType: videoPart.mime_type || 'video/mp4',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Music Generation via Lyria
  app.post('/api/music/generate', async (req: Request, res: Response) => {
    try {
      const {
        model = 'lyria-3-clip-preview',
        prompt,
        imageBase64,
        imageMimeType,
      } = req.body as {
        model?: string;
        prompt?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!ALLOWED_MUSIC_MODELS.has(model)) {
        res.status(400).json({ error: `Unsupported music model: ${model}` });
        return;
      }
      const cleanPrompt = typeof prompt === 'string' ? prompt.trim() : '';
      if (!cleanPrompt) {
        res.status(400).json({ error: 'A music description prompt is required.' });
        return;
      }

      const ai = getGeminiClient();

      const contents = imageBase64
        ? {
            parts: [
              { text: cleanPrompt },
              {
                inlineData: {
                  data: imageBase64,
                  mimeType: imageMimeType || 'image/jpeg',
                },
              },
            ],
          }
        : cleanPrompt;

      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          responseModalities: [Modality.AUDIO],
        },
      });

      let audioBase64 = '';
      let lyrics = '';
      let mimeType = 'audio/wav';

      for await (const chunk of stream) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;

        for (const part of parts) {
          if (part.inlineData?.data) {
            if (!audioBase64 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioBase64 += part.inlineData.data;
          }
          if (part.text && !lyrics) {
            lyrics = part.text;
          }
        }
      }

      if (!audioBase64) {
        res.status(502).json({
          error: 'Lyria stream finished without encoded audio output.',
        });
        return;
      }

      res.json({ audioBase64, mimeType, lyrics, model });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Frontend serving (Vite dev middleware or static dist/)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
