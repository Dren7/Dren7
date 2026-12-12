import { FormEvent, useState } from 'react';
import { ShieldCheck, Terminal, UserCheck } from 'lucide-react';
import { isValidNickname, sanitizeNickname } from '../engine/onlineLeaderboard';

interface NicknameModalProps {
  open: boolean;
  initialNickname: string;
  canClose: boolean;
  onSaveNickname: (nickname: string, withGoogle: boolean) => Promise<void> | void;
  onClose: () => void;
}

export function NicknameModal({
  open,
  initialNickname,
  canClose,
  onSaveNickname,
  onClose,
}: NicknameModalProps) {
  const [value, setValue] = useState(initialNickname || '');
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const submit = async (withGoogle: boolean) => {
    const clean = sanitizeNickname(value);
    if (!isValidNickname(clean)) {
      setErr('Nickname harus 2–24 karakter (huruf, angka, spasi, _, -).');
      return;
    }
    setErr(null);
    setSubmitting(true);
    try {
      await onSaveNickname(clean, withGoogle);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForm = (e: FormEvent) => {
    e.preventDefault();
    void submit(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
      <div className="w-full max-w-md border border-[#00ff41] bg-black p-5 text-xs text-[#00ff41]">
        <div className="flex items-center gap-2 border-b border-[#00ff41]/30 pb-3 text-sm font-bold text-[#00ff41]">
          <Terminal className="h-4 w-4 text-[#00e5ff]" />
          <span>IDENTITAS OPERATOR O-RAN NOC</span>
        </div>

        <form onSubmit={handleForm} className="mt-4 space-y-3">
          <p className="text-[#00ff41]/80 leading-relaxed">
            Masukkan nickname operator untuk Leaderboard Online & Multiplayer. Tanpa registrasi rumit—tidak ada data pribadi sensitif yang disimpan.
          </p>

          <div>
            <label htmlFor="operator-nickname" className="block text-[11px] text-[#00e5ff] mb-1">
              CALLSIGN / NICKNAME (2-24 KARAKTER)
            </label>
            <input
              id="operator-nickname"
              type="text"
              maxLength={24}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="mis. NeoAdmin_5G"
              className="w-full min-h-[42px] border border-[#00ff41]/60 bg-[#030904] px-3 py-2 text-sm text-[#00ff41] outline-none focus:border-[#00e5ff]"
            />
          </div>

          {err && <div className="text-[#ff0033]">{err}</div>}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 border border-[#00ff41] bg-[#00ff41]/15 px-4 py-2 font-bold text-[#00ff41] hover:bg-[#00ff41]/25 disabled:opacity-50"
            >
              <UserCheck className="h-4 w-4" />
              <span>{submitting ? 'Menghubungkan...' : 'Masuk Cepat (Guest / Anonymous)'}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit(true)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 border border-[#00e5ff] bg-[#00e5ff]/10 px-4 py-2 font-bold text-[#00e5ff] hover:bg-[#00e5ff]/20 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Tautkan Akun Google (Opsional)</span>
            </button>

            {canClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] w-full border border-[#00ff41]/30 px-3 py-1.5 text-[#00ff41]/70 hover:bg-[#00ff41]/10"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
