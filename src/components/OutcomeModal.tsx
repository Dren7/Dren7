import { Film, Ghost, Play } from 'lucide-react';
import { LevelOutcome } from '../types/oran';

interface OutcomeModalProps {
  outcome: LevelOutcome | null;
  hasReplay: boolean;
  hasGhostForLevel: boolean;
  onWatchReplay: () => void;
  onDownloadVideo: () => void;
  onStartGhostRetry: () => void;
  onNextLevel: () => void;
  onRetry: () => void;
  onBackToMenu: () => void;
}

export function OutcomeModal({
  outcome,
  hasReplay,
  hasGhostForLevel,
  onWatchReplay,
  onDownloadVideo,
  onStartGhostRetry,
  onNextLevel,
  onRetry,
  onBackToMenu,
}: OutcomeModalProps) {
  if (!outcome) return null;

  const isVictory = outcome.victory;
  const defeatSubtitle =
    outcome.failReason === 'INTEGRITY_ZERO'
      ? 'Server Integrity jatuh ke 0% — rootkit mengambil alih klaster'
      : outcome.failReason === 'TIMEOUT'
      ? 'Batas waktu respons habis sebelum insiden selesai'
      : 'SLA jaringan jatuh ke 0% — layanan 5G terputus total';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
      <div
        className={`w-full max-w-lg border bg-black p-6 ${
          isVictory ? 'border-[#00ff41]' : 'border-[#ff0033] incident-glitch'
        }`}
      >
        <div className="border-b border-[#00ff41]/25 pb-3 text-center">
          <div
            className={`text-lg font-bold tracking-wider ${
              isVictory ? 'text-[#00ff41] crt-glow-green' : 'text-[#ff0033] crt-glow-red'
            }`}
          >
            {isVictory ? 'MISSION COMPLETE' : 'SERVER DOWN: DATA LOST'}
          </div>
          {!isVictory && (
            <div className="mt-1 text-[11px] text-[#ffb000]">
              {defeatSubtitle} · Rekaman tersimpan di Black Box Recorder
            </div>
          )}
          <div className="mt-1 text-xs text-[#00e5ff]">
            Mode {outcome.mode} · Level {outcome.level} · Tier {outcome.tierName}
            {outcome.isBoss ? ' [BOSS]' : ''}
          </div>
        </div>

        {isVictory && (
          <div className="my-4 text-center text-2xl tracking-widest text-[#ffb000] crt-glow-amber">
            {'★'.repeat(outcome.stars)}
            {'☆'.repeat(3 - outcome.stars)}
          </div>
        )}

        <div className="my-4 grid grid-cols-2 gap-2.5 border border-[#00ff41]/25 bg-[#020803] p-3 text-xs tabular-nums">
          <div className="text-[#00ff41]/70">Skor Akhir</div>
          <div className="text-right font-bold text-[#ffb000]">{outcome.score}</div>

          <div className="text-[#00ff41]/70">XP Didapat</div>
          <div className="text-right font-bold text-[#00ff41]">+{outcome.xpEarned} XP</div>

          <div className="text-[#00ff41]/70">Waktu Selesai</div>
          <div className="text-right text-[#00e5ff]">{Math.round(outcome.elapsedSec)} detik</div>

          <div className="text-[#00ff41]/70">Perintah / Error / Hint</div>
          <div className="text-right">
            {outcome.commandsExecuted} / {outcome.invalidCommands} / {outcome.hintsUsed}
          </div>

          <div className="text-[#00ff41]/70">Sisa SLA / Integrity</div>
          <div className="text-right">
            {outcome.slaRemaining.toFixed(0)}% / {outcome.integrityRemaining.toFixed(0)}%
          </div>
        </div>

        {outcome.rankAfter !== outcome.rankBefore && (
          <div className="mb-3 border border-[#00e5ff]/60 bg-[#00e5ff]/10 p-2.5 text-center text-xs text-[#00e5ff]">
            NAIK PANGKAT! {outcome.rankBefore} → <span className="font-bold">{outcome.rankAfter}</span>
          </div>
        )}

        {(outcome.newlyUnlockedCommands.length > 0 || outcome.newlyUnlockedXApps.length > 0) && (
          <div className="mb-4 border border-[#00ff41]/40 bg-[#00ff41]/5 p-2.5 text-xs">
            <div className="font-semibold text-[#00ff41]">FITUR BARU TERBUKA:</div>
            {outcome.newlyUnlockedCommands.length > 0 && (
              <div className="mt-1 text-[#00e5ff]">
                Perintah: {outcome.newlyUnlockedCommands.join(', ')}
              </div>
            )}
            {outcome.newlyUnlockedXApps.length > 0 && (
              <div className="mt-0.5 text-[#ffb000]">
                xApp: {outcome.newlyUnlockedXApps.join(', ')}
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          {hasReplay && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={onWatchReplay}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#ffb000] bg-[#ffb000]/15 px-3 py-2 text-xs font-bold tracking-wider text-[#ffb000] hover:bg-[#ffb000]/25"
              >
                <Play className="h-4 w-4" />
                <span>WATCH REPLAY</span>
              </button>
              <button
                type="button"
                onClick={onDownloadVideo}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#00e5ff] bg-[#00e5ff]/15 px-3 py-2 text-xs font-bold tracking-wider text-[#00e5ff] hover:bg-[#00e5ff]/25"
              >
                <Film className="h-4 w-4" />
                <span>[ DOWNLOAD VIDEO ]</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {isVictory && (outcome.mode === 'CAMPAIGN' || outcome.mode === 'SKIRMISH') && (
              <button
                type="button"
                onClick={onNextLevel}
                className="min-h-[44px] flex-1 border border-[#00ff41] bg-[#00ff41]/15 px-4 py-2 text-xs font-bold text-[#00ff41] hover:bg-[#00ff41]/25 whitespace-nowrap"
              >
                Next Level ({outcome.level + 1})
              </button>
            )}
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] flex-1 border border-[#00e5ff]/70 bg-[#00e5ff]/10 px-4 py-2 text-xs font-bold text-[#00e5ff] hover:bg-[#00e5ff]/20 whitespace-nowrap"
            >
              Retry
            </button>
            {hasGhostForLevel && (
              <button
                type="button"
                onClick={onStartGhostRetry}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 border border-[#00e5ff] px-3 py-2 text-xs font-bold text-[#00e5ff] hover:bg-[#00e5ff]/15 whitespace-nowrap"
              >
                <Ghost className="h-3.5 w-3.5" />
                <span>Ghost Mode</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToMenu}
              className="min-h-[44px] flex-1 border border-[#00ff41]/40 px-4 py-2 text-xs text-[#00ff41]/85 hover:bg-[#00ff41]/10 whitespace-nowrap"
            >
              Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
