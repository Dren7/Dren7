import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/ai/status', (_req, res) => {
    const client = getGeminiClient();
    res.json({ available: client !== null });
  });

  app.post('/api/ai/narrative', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi di Settings > Secrets.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    try {
      const { level, mode, incidents, difficulty, seed } = req.body as {
        level: number;
        mode: string;
        incidents: Array<{ type: string; targetNode: string; summary: string }>;
        difficulty: number;
        seed: string;
      };

      const prompt = `Buat narasi insiden jaringan 5G O-RAN singkat & atmosferik dalam Bahasa Indonesia (gaya NOC telekomunikasi realistis) untuk Level ${level} (mode: ${mode}, seed: ${seed}, difficulty: ${difficulty.toFixed(2)}).
Insiden aktif: ${JSON.stringify(incidents)}.
Jangan pernah membocorkan perintah terminal atau jawaban persisnya (jangan sebut nama command seperti restart, config set, ue detach, ric control, xapp install). Fokus pada gejala di lapangan dan dampak ke pelanggan 5G.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Kamu adalah sistem NOC Alert Dispatcher jaringan 5G O-RAN. Jawab dalam format JSON terstruktur dengan bahasa Indonesia teknis yang ringkas dan tegang.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Judul singkat insiden NOC (maks 10 kata)',
              },
              dispatchBrief: {
                type: Type.STRING,
                description: 'Narasi situasi 2-3 kalimat tanpa membocorkan perintah perbaikan',
              },
              extraLogs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 baris log gejala tambahan gaya syslog tanpa menyebut command',
              },
            },
            required: ['headline', 'dispatchBrief', 'extraLogs'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi Gemini API.';
      res.status(500).json({ error: message, code: 'GEMINI_ERROR' });
    }
  });

  app.post('/api/ai/mentor', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi di Settings > Secrets.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    try {
      const { question, level, activeIncidents, metrics, recentLogs, unlockedCommands } = req.body as {
        question: string;
        level: number;
        activeIncidents: Array<{ type: string; targetNode: string; symptoms: string[] }>;
        metrics: Record<string, number>;
        recentLogs: string[];
        unlockedCommands: string[];
      };

      const prompt = `Pemain sedang di Level ${level} dan bertanya: "${question || 'Saya bingung harus mulai cek dari mana.'}"

Kondisi jaringan saat ini:
- Metrik: ${JSON.stringify(metrics)}
- Insiden aktif (rahasia - jangan langsung bocorkan solusi!): ${JSON.stringify(activeIncidents)}
- Log terbaru: ${recentLogs.slice(0, 8).join('\n')}
- Command tersedia: ${unlockedCommands.join(', ')}

Tugasmu sebagai Senior O-RAN Mentor AI:
1. Berikan petunjuk diagnostik ala Socratic dalam Bahasa Indonesia (maksimal 4 kalimat).
2. Arahkan pemain ke komponen, log, atau metrik mana yang harus diperiksa terlebih dahulu.
3. JANGAN langsung menuliskan urutan perintah solusi lengkapnya.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Kamu adalah Senior 5G O-RAN Architect yang membimbing admin junior lewat terminal. Ringkas, teknis, suportif, tidak pernah memberi jawaban langsung.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({ advice: (response.text ?? '').trim() });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi Mentor AI.';
      res.status(500).json({ error: message, code: 'GEMINI_ERROR' });
    }
  });

  app.post('/api/ai/coach', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi di Settings > Secrets.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    try {
      const { level, mode, tierName, victory, durationSec, postMortem, commandSequence } = req.body as {
        level: number;
        mode: string;
        tierName: string;
        victory: boolean;
        durationSec: number;
        postMortem: Record<string, unknown>;
        commandSequence: Array<{ tSec: number; command: string; ok: boolean }>;
      };

      const prompt = `Analisis replay permainan 5G O-RAN SysAdmin berikut sebagai AI Coach dalam Bahasa Indonesia (maksimal 5 kalimat padat & tajam):
- Level: ${level} (${mode}, Tier: ${tierName})
- Hasil: ${victory ? 'MENANG' : 'KALAH'} dalam ${Math.round(durationSec)} detik
- Post-Mortem: ${JSON.stringify(postMortem)}
- Urutan Perintah Pemain: ${JSON.stringify(commandSequence.slice(0, 25))}

Berikan:
1. Evaluasi gaya diagnosa & kecepatan respons pemain.
2. Komentar spesifik atas kesalahan fatal atau momen kritis yang terjadi.
3. Tips taktis umum untuk level berikutnya TANPA membocorkan jawaban atau konfigurasi level baru.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Kamu adalah AI Post-Mortem Coach untuk operator jaringan 5G O-RAN. Analisa log replay secara objektif, suportif, dan taktis.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({ coaching: (response.text ?? '').trim() });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi AI Coach.';
      res.status(500).json({ error: message, code: 'GEMINI_ERROR' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`O-RAN SysAdmin server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
