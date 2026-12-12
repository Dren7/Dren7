import { AlertTriangle } from 'lucide-react';
import { TierSpec } from '../types/oran';

interface EscalationBannerProps {
  open: boolean;
  tier: TierSpec;
  level: number;
  isBoss: boolean;
  bossPhasesTotal: number;
  onAcknowledge: () => void;
}

export function EscalationBanner({
  open,
  tier,
  level,
  isBoss,
  bossPhasesTotal,
  onAcknowledge,
}: EscalationBannerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
      <div
        className="w-full max-w-lg border-2 bg-black p-6"
        style={{ borderColor: tier.accentHex }}
      >
        <div className="flex items-center gap-2 text-sm font-bold tracking-wider text-[#ff0033] crt-glow-red">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>
            {isBoss
              ? `ESCALATION WARNING · BOSS EVENT LEVEL ${level}`
              : `ESCALATION WARNING · TIER BARU: ${tier.name.toUpperCase()}`}
          </span>
        </div>

        <div className="mt-3 border-t border-[#00ff41]/25 pt-3 text-xs space-y-2">
          <div className="font-semibold" style={{ color: tier.accentHex }}>
            Tier Ancaman: {tier.name} (Level {level})
          </div>
          <p className="leading-relaxed text-[#00ff41]/90">{tier.summary}</p>

          {isBoss && (
            <div className="border border-[#ff0033]/50 bg-[#ff0033]/10 p-2.5 text-[#ffb000]">
              BOSS MULTI-FASE ({bossPhasesTotal} Fase Beruntun): Setiap ancaman yang berhasil dinetralkan akan langsung memicu fase serangan berikutnya!
            </div>
          )}

          <div className="text-[11px] text-[#00e5ff]">
            Timer Misi: {Math.floor(tier.baseTimerSec / 60)}:00 · Perintah & xApp pertahanan tier ini sudah tersedia.
          </div>
        </div>

        <button
          type="button"
          onClick={onAcknowledge}
          style={{ borderColor: tier.accentHex, color: tier.accentHex }}
          className="mt-5 min-h-[44px] w-full border bg-black px-4 py-2 text-xs font-bold tracking-wider hover:bg-white/10"
        >
          SIAP BERTAHAN — MASUK TERMINAL
        </button>
      </div>
    </div>
  );
}
