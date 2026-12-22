import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MOSQUE_PRESETS = ['dry', 'prayer_hall', 'courtyard', 'grand_dome'] as const;
type MosquePreset = (typeof MOSQUE_PRESETS)[number];

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizePreset(raw: Record<string, unknown>, requestedStyle?: string) {
  const rawEq = (raw.eqBands && typeof raw.eqBands === 'object'
    ? raw.eqBands
    : {}) as Record<string, unknown>;

  const mosqueRaw = typeof raw.mosquePreset === 'string' ? raw.mosquePreset : 'prayer_hall';
  const mosquePreset: MosquePreset = (MOSQUE_PRESETS as readonly string[]).includes(mosqueRaw)
    ? (mosqueRaw as MosquePreset)
    : 'prayer_hall';

  const echoMix = clamp(raw.echoMix, 0, 0.65, 0.34);

  return {
    title:
      typeof raw.analysisTitle === 'string' && raw.analysisTitle.trim()
        ? raw.analysisTitle.trim().slice(0, 80)
        : 'Sweet Melodious Mastering',
    sweeteningSummary:
      typeof raw.sweeteningSummary === 'string' && raw.sweeteningSummary.trim()
        ? raw.sweeteningSummary.trim().slice(0, 500)
        : 'Lush stereo echo, silky vocal sweetness, chest warmth, and resonant sanctuary acoustics tuned to your voice.',
    acousticDiagnosis:
      typeof raw.acousticDiagnosis === 'string' && raw.acousticDiagnosis.trim()
        ? raw.acousticDiagnosis.trim().slice(0, 400)
        : '',
    vocalFeedback:
      typeof raw.vocalFeedback === 'string' && raw.vocalFeedback.trim()
        ? raw.vocalFeedback.trim().slice(0, 500)
        : '',
    tarteelNotes:
      typeof raw.tarteelNotes === 'string' && raw.tarteelNotes.trim()
        ? raw.tarteelNotes.trim().slice(0, 400)
        : '',
    recommendedPreset: {
      studioMagic: true,
      styleId: typeof requestedStyle === 'string' ? requestedStyle : 'indian_naat',
      deNoiseAmount: clamp(raw.deNoiseAmount, 0, 1, 0.68),
      deReverbAmount: clamp(raw.deReverbAmount, 0, 1, 0.56),
      warmthGain: clamp(raw.warmthGain, 0, 1, 0.72),
      shimmerAmount: clamp(raw.shimmerAmount, 0, 1, 0.34),
      mosquePreset,
      reverbRoomSize: clamp(raw.reverbRoomSize, 0.2, 1, 0.76),
      reverbDecay: clamp(raw.reverbDecay, 0.6, 5.2, 2.8),
      reverbMix: clamp(raw.reverbMix, 0, 0.72, 0.32),
      echoEnabled: echoMix > 0.02,
      echoDelayMs: Math.round(clamp(raw.echoDelayMs, 140, 680, 310)),
      echoFeedback: clamp(raw.echoFeedback, 0, 0.68, 0.44),
      echoMix,
      echoStereo: true,
      pitchShiftCents: Math.round(clamp(raw.pitchShiftCents, -25, 25, 0)),
      eq: {
        hz80: Number(clamp(rawEq.hz80, -8, 6, -2.5).toFixed(1)),
        hz250: Number(clamp(rawEq.hz250, -6, 6, 2.8).toFixed(1)),
        hz1000: Number(clamp(rawEq.hz1000, -6, 6, -0.8).toFixed(1)),
        hz3500: Number(clamp(rawEq.hz3500, -6, 6, 2.8).toFixed(1)),
        hz10000: Number(clamp(rawEq.hz10000, -6, 6, 3.0).toFixed(1)),
      },
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/enhance', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    const { audioBase64, mimeType, title, durationSeconds, intent, styleLabel, styleId } =
      req.body ?? {};

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Audio data is required for AI vocal analysis.' });
      return;
    }

    const safeMime =
      typeof mimeType === 'string' && mimeType.startsWith('audio/')
        ? mimeType
        : 'audio/wav';

    if (audioBase64.length > 24_000_000) {
      res.status(413).json({
        error: 'Audio clip is too large for analysis. Please trim to a shorter passage first.',
      });
      return;
    }

    const targetStyle =
      typeof styleLabel === 'string' && styleLabel.trim()
        ? styleLabel.trim().slice(0, 80)
        : 'Indian / Pakistani / Bangladeshi Naat & Arabic Quran Tilawat';

    const recitationIntent =
      typeof intent === 'string' && intent.trim()
        ? intent.trim().slice(0, 300)
        : 'Make this Quran Tilawat / Naat voice sound extraordinarily sweet, melodious, emotional, clear, and resonant with authentic stereo echo and warm mosque acoustics.';

    const systemInstruction = `You are a master South Asian & Arabic audio engineer specializing in Quran Tilawat, Hamd, Naat Sharif (Indian, Pakistani Mehfil, Bangladeshi Gojol), and Haram-style Arabic recitation mastering.
Listen closely to the user's vocal recording and craft a sweet, lush, emotionally resonant beautification chain WITHOUT altering any words:
- Indian Naat: velvety sweetness, silky highs, rhythmic stereo echo (~270-300ms, mix 0.32-0.40, feedback 0.38-0.48), warm hall reverb.
- Pakistani Mehfil Naat: iconic dramatic live echo (~320-360ms, mix 0.38-0.48, feedback 0.46-0.56), courtyard reverb, expressive upper-mid lift.
- Bangladeshi Gojol / Tilawat: tender soulful warmth, gentle soothing echo (~290-320ms, mix 0.30-0.38), soft rounded air.
- Arabic Tilawat (Haram): majestic Grand Dome reverb (decay 3.8-4.8s, mix 0.38-0.48), spacious echo (~360-420ms, mix 0.24-0.34), rich chest resonance and crisp Tajweed clarity.

Always recommend genuinely audible, musical Echo (never zero unless dry was asked) and sweet Shimmer doubler (0.22–0.45) to transform raw phone voice into a renowned Qari / Naat Khwan studio tone. Return strictly valid JSON.`;

    const promptText = `Recording title: "${typeof title === 'string' ? title.slice(0, 80) : 'Recitation'}"
Target Vocal Style: "${targetStyle}"
Duration: ${typeof durationSeconds === 'number' ? Math.round(durationSeconds) : 'unknown'} seconds
Goal: "${recitationIntent}"

Analyze this voice recording and return the ideal parameters: deNoiseAmount, deReverbAmount, warmthGain, shimmerAmount (0.0 to 1.0 stereo vocal sweetness), 5-band EQ gains in dB, mosquePreset, reverbRoomSize, reverbDecay, reverbMix, echoDelayMs, echoFeedback, echoMix, and subtle pitchShiftCents (-25 to 25).
Also write warm, concise feedback in:
- analysisTitle (short poetic 3–5 word title)
- sweeteningSummary (1–2 sentences describing the sweet echo/reverb/tone polish)
- acousticDiagnosis (noise or room traits heard)
- vocalFeedback (tone, sweetness, and breath/clarity notes)
- tarteelNotes (pacing and melody flow guidance)`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: [
          {
            type: 'audio',
            mime_type: safeMime,
            data: audioBase64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              analysisTitle: { type: 'string' },
              sweeteningSummary: { type: 'string' },
              acousticDiagnosis: { type: 'string' },
              vocalFeedback: { type: 'string' },
              tarteelNotes: { type: 'string' },
              deNoiseAmount: { type: 'number', description: '0.0 to 1.0' },
              deReverbAmount: { type: 'number', description: '0.0 to 1.0' },
              warmthGain: { type: 'number', description: '0.0 to 1.0' },
              shimmerAmount: { type: 'number', description: '0.0 to 1.0 stereo vocal sweetness' },
              mosquePreset: {
                type: 'string',
                enum: ['dry', 'prayer_hall', 'courtyard', 'grand_dome'],
              },
              reverbRoomSize: { type: 'number', description: '0.2 to 1.0' },
              reverbDecay: { type: 'number', description: '0.6 to 5.2 seconds' },
              reverbMix: { type: 'number', description: '0.0 to 0.72' },
              echoDelayMs: { type: 'number', description: '140 to 680 ms' },
              echoFeedback: { type: 'number', description: '0.0 to 0.68' },
              echoMix: { type: 'number', description: '0.0 to 0.65' },
              pitchShiftCents: { type: 'number', description: '-25 to 25 subtle cents' },
              eqBands: {
                type: 'object',
                properties: {
                  hz80: { type: 'number', description: '-8 to 6 dB' },
                  hz250: { type: 'number', description: '-6 to 6 dB' },
                  hz1000: { type: 'number', description: '-6 to 6 dB' },
                  hz3500: { type: 'number', description: '-6 to 6 dB' },
                  hz10000: { type: 'number', description: '-6 to 6 dB' },
                },
                required: ['hz80', 'hz250', 'hz1000', 'hz3500', 'hz10000'],
              },
            },
            required: [
              'analysisTitle',
              'sweeteningSummary',
              'acousticDiagnosis',
              'vocalFeedback',
              'tarteelNotes',
              'deNoiseAmount',
              'deReverbAmount',
              'warmthGain',
              'shimmerAmount',
              'mosquePreset',
              'reverbRoomSize',
              'reverbDecay',
              'reverbMix',
              'echoDelayMs',
              'echoFeedback',
              'echoMix',
              'pitchShiftCents',
              'eqBands',
            ],
          },
        },
      });

      const jsonText = interaction.output_text?.trim();
      if (!jsonText) {
        res.status(502).json({ error: 'The AI model returned an empty analysis. Please try again.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(jsonText) as Record<string, unknown>;
      } catch {
        res.status(502).json({ error: 'Could not parse AI acoustic recommendation. Please try again.' });
        return;
      }

      res.json(sanitizePreset(parsed, typeof styleId === 'string' ? styleId : undefined));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      console.error('[/api/enhance] Gemini error:', message);

      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403')) {
        res.status(403).json({
          error: 'API key permission error. Please verify your API key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'AI quota limit reached. Please wait a moment and try again.',
        });
        return;
      }

      res.status(502).json({
        error: `Voice analysis failed: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Qari Studio server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Qari Studio server:', err);
  process.exit(1);
});
