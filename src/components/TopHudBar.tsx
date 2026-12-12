import { Volume2, VolumeX, Tv, Sparkles, LogOut } from 'lucide-react';
import { GameMode, RankTitle, TierSpec } from '../types/oran';

interface TopHudBarProps {
  mode: GameMode;
  level: number;
  tier: TierSpec;
  isBoss: boolean;
  bossPhaseCurrent: number;
  bossPhasesTotal: number;
  isBreather: boolean;
  slaHealth: number;
  serverIntegrity: number;
  elapsedSec: number;
  timeLimitSec: number;
  estimatedScore: number;
  rank: RankTitle;
  crtEnabled: boolean;
  soundEnabled: boolean;
  onToggleCrt: () => void;
  onToggleSound: () => void;
  onOpenMentor: () => void;
  onExitToMenu: () => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TopHudBar({
  mode,
  level,
  tier,
  isBoss,
  bossPhaseCurrent,
  bossPhasesTotal,
  isBreather,
  slaHealth,
  serverIntegrity,
  elapsedSec,
  timeLimitSec,
  estimatedScore,
  rank,
  crtEnabled,
  soundEnabled,
  onToggleCrt,
  onToggleSound,
  onOpenMentor,
  onExitToMenu,
}: TopHudBarProps) {
  const slaColor =
    slaHealth > 65
      ? 'text-[#00ff41]'
      : slaHealth > 35
      ? 'text-[#ffb000] crt-glow-amber'
      : 'text-[#ff0033] crt-glow-red';

  const intColor =
    serverIntegrity > 65
      ? 'text-[#00e5ff]'
      : serverIntegrity > 35
      ? 'text-[#ffb000]'
      : 'text-[#ff0033] crt-glow-red';

  const remainingSec = Math.max(0, timeLimitSec - elapsedSec);

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff41]/35 bg-black/95 px-3 py-2 text-xs">
      {/* Zone 1: Session & Tier */}
      <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
        <span className="font-bold tracking-wide text-[#00ff41] crt-glow-green">
          O-RAN OPS
        </span>
        <span className="text-[#00ff41]/35" aria-hidden="true">|</span>
        <span className="text-[#00e5ff] tabular-nums">
          {mode === 'SURVIVAL' ? 'SURVIVAL' : mode === 'DAILY' ? 'DAILY' : `LV.${level}`}
        </span>
        <span className="font-semibold" style={{ color: tier.accentHex }}>
          {tier.name}
        </span>
        {isBoss && (
          <span className="font-bold text-[#ff0033] crt-glow-red tabular-nums">
            BOSS {bossPhaseCurrent}/{bossPhasesTotal}
          </span>
        )}
        {isBreather && (
          <span className="text-[#00e5ff]">JEDA NAPAS</span>
        )}
        <span className="hidden xl:inline text-[#00ff41]/60">· {rank}</span>
      </div>

      {/* Zone 2: Live SLA, Integrity, Timer & Score */}
      <div className="flex items-center gap-3 tabular-nums whitespace-nowrap shrink-0">
        <div className={`font-semibold ${slaColor}`}>
          SLA {slaHealth.toFixed(0)}%
        </div>
        <span className="text-[#00ff41]/30" aria-hidden="true">·</span>
        <div className={`font-semibold ${intColor}`}>
          INT {serverIntegrity.toFixed(0)}%
        </div>
        <span className="text-[#00ff41]/30" aria-hidden="true">·</span>
        <div className={remainingSec < 45 && mode !== 'SURVIVAL' ? 'text-[#ff0033] font-semibold' : 'text-[#00e5ff]'}>
          {mode === 'SURVIVAL' ? `UP ${formatClock(elapsedSec)}` : `T-${formatClock(remainingSec)}`}
        </div>
        <span className="hidden sm:inline text-[#00ff41]/30" aria-hidden="true">·</span>
        <div className="hidden sm:block text-[#ffb000]">
          SKOR {estimatedScore}
        </div>
      </div>

      {/* Zone 3: Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenMentor}
          className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00e5ff]/50 px-2.5 py-1 text-xs text-[#00e5ff] hover:bg-[#00e5ff]/15 whitespace-nowrap shrink-0"
          title="Tanya Mentor AI (Gemini)"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Mentor AI</span>
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundEnabled ? 'Matikan suara' : 'Aktifkan suara'}
          className="inline-flex min-h-[36px] items-center justify-center border border-[#00ff41]/35 px-2 py-1 text-[#00ff41]/85 hover:bg-[#00ff41]/15"
        >
          {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-[#00ff41]/45" />}
        </button>

        <button
          type="button"
          onClick={onToggleCrt}
          aria-label={crtEnabled ? 'Matikan efek CRT' : 'Aktifkan efek CRT'}
          className={`inline-flex min-h-[36px] items-center justify-center border px-2 py-1 ${
            crtEnabled
              ? 'border-[#00ff41]/45 text-[#00ff41]'
              : 'border-[#00ff41]/20 text-[#00ff41]/45'
          }`}
        >
          <Tv className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onExitToMenu}
          className="inline-flex min-h-[36px] items-center gap-1 border border-[#ff0033]/45 px-2.5 py-1 text-xs text-[#ff0033] hover:bg-[#ff0033]/15 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Menu</span>
        </button>
      </div>
    </header>
  );
}
