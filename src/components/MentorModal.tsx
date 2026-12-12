import { FormEvent, useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { SimulationState } from '../types/oran';

interface MentorModalProps {
  open: boolean;
  initialQuestion?: string;
  simState: SimulationState;
  unlockedCommands: string[];
  onClose: () => void;
}

export function MentorModal({
  open,
  initialQuestion,
  simState,
  unlockedCommands,
  onClose,
}: MentorModalProps) {
  const [question, setQuestion] = useState(initialQuestion ?? '');
  const [loading, setLoading] = useState(false);
  const [advice, setAdvice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const askMentor = async (q: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/mentor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          level: simState.scenario.level,
          activeIncidents: simState.scenario.incidents
            .filter((i) => !i.resolved)
            .map((i) => ({
              type: i.type,
              targetNode: i.targetNode,
              symptoms: i.symptoms,
            })),
          metrics: simState.metrics,
          recentLogs: simState.logs
            .slice(0, 10)
            .map((l) => `[${l.component}] [${l.severity}] ${l.message}`),
          unlockedCommands,
        }),
      });
      const data = (await res.json()) as { advice?: string; error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal terhubung ke Mentor AI.');
        setAdvice(null);
      } else {
        setAdvice(data.advice || 'Tidak ada respons dari Mentor AI.');
      }
    } catch {
      setErrorMsg('Koneksi ke endpoint /api/ai/mentor gagal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialQuestion) {
      setQuestion(initialQuestion);
      void askMentor(initialQuestion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuestion]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askMentor(question || 'Bagaimana langkah investigasi jaringan saat ini?');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-xl border border-[#00e5ff] bg-black p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#00e5ff]/30 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#00e5ff]">
            <Sparkles className="h-4 w-4" />
            <span>MENTOR AI — SENIOR O-RAN ARCHITECT</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Mentor AI"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center border border-[#00e5ff]/40 text-[#00e5ff] hover:bg-[#00e5ff]/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-xs text-[#00ff41]/80">
          Tanyakan gejala log atau metrik yang kamu temukan. Mentor AI akan memandu cara diagnosanya tanpa membocorkan perintah jawaban secara langsung.
        </p>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Misal: Kenapa latency naik dan node mana yang harus dicek dulu?"
            className="min-w-0 flex-1 border border-[#00e5ff]/45 bg-black px-3 py-2 text-xs text-[#00ff41] placeholder-[#00ff41]/35 focus:outline-none focus:border-[#00e5ff]"
          />
          <button
            type="submit"
            disabled={loading}
            className="min-h-[40px] border border-[#00e5ff] bg-[#00e5ff]/15 px-4 py-2 text-xs font-semibold text-[#00e5ff] hover:bg-[#00e5ff]/25 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? 'Menganalisa...' : 'Tanya'}
          </button>
        </form>

        <div className="mt-4 min-h-[110px] border border-[#00ff41]/25 bg-[#030904] p-3 text-xs leading-relaxed">
          {loading && <div className="text-[#00e5ff]">Mentor AI sedang membaca log dan metrik klaster...</div>}
          {!loading && errorMsg && (
            <div className="space-y-1 text-[#ffb000]">
              <div className="font-semibold">[AI MENTOR TIDAK TERSEDIA]</div>
              <div>{errorMsg}</div>
              <div className="text-[#00ff41]/70">
                Kamu tetap bisa mengetik <span className="text-[#00e5ff]">hint</span> di terminal untuk petunjuk offline bawaan.
              </div>
            </div>
          )}
          {!loading && !errorMsg && advice && (
            <div className="whitespace-pre-wrap text-[#00ff41]">{advice}</div>
          )}
          {!loading && !errorMsg && !advice && (
            <div className="text-[#00ff41]/50">
              Ketik pertanyaan di atas atau klik Tanya untuk meminta analisa cepat dari kondisi saat ini.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
