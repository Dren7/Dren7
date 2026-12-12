import { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Download,
  Sparkles,
  ArrowLeft,
  AlertOctagon,
  Film,
} from 'lucide-react';
import {
  exportReplayJson,
  reconstructReplayTimeline,
} from '../engine/replay';
import { ReplayEvent, ReplayMarkerColor, ReplayRecord } from '../types/oran';
import { MetricsPanel } from './MetricsPanel';
import { TopologyPanel } from './TopologyPanel';
import { VideoExportModal } from './VideoExportModal';

interface ReplayPlayerProps {
  replay: ReplayRecord;
  onClose: () => void;
  onRetryLevel: () => void;
  onStartGhostMode: () => void;
}

type ReplayTab = 'PLAYER' | 'POSTMORTEM';

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function markerDotClass(color: ReplayMarkerColor): string {
  switch (color) {
    case 'red':
      return 'bg-[#ff0033] text-[#ff0033]';
    case 'green':
      return 'bg-[#00ff41] text-[#00ff41]';
    case 'amber':
      return 'bg-[#ffb000] text-[#ffb000]';
    case 'yellow':
      return 'bg-[#ffe600] text-[#ffe600]';
    case 'white':
      return 'bg-white text-white';
  }
}

export function ReplayPlayer({
  replay,
  onClose,
  onRetryLevel,
  onStartGhostMode,
}: ReplayPlayerProps) {
  const frames = useMemo(() => reconstructReplayTimeline(replay), [replay]);
  const maxSec = Math.max(1, frames.length - 1);

  const [tab, setTab] = useState<ReplayTab>('PLAYER');
  const [currentSec, setCurrentSec] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2 | 4>(1);

  const [coachLoading, setCoachLoading] = useState(false);
  const [coachText, setCoachText] = useState<string | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [videoModalOpen, setVideoModalOpen] = useState(false);

  useEffect(() => {
    if (!playing || tab !== 'PLAYER') return;
    const intervalMs = Math.round(1000 / speed);
    const id = window.setInterval(() => {
      setCurrentSec((prev) => {
        if (prev >= maxSec) {
          setPlaying(false);
          return maxSec;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, speed, maxSec, tab]);

  const frame = frames[Math.min(currentSec, frames.length - 1)] ?? frames[0];
  const simState = frame.state;
  const remainingTimerSec = Math.max(0, replay.timeLimitSec - currentSec);

  const sortedEvents = useMemo(
    () => [...replay.events].sort((a, b) => a.tSec - b.tSec),
    [replay.events]
  );

  const jumpToPrevEvent = () => {
    const prevEv = [...sortedEvents].reverse().find((e) => Math.floor(e.tSec) < currentSec);
    if (prevEv) {
      setCurrentSec(Math.min(maxSec, Math.floor(prevEv.tSec)));
    } else {
      setCurrentSec(0);
    }
  };

  const jumpToNextEvent = () => {
    const nextEv = sortedEvents.find((e) => Math.ceil(e.tSec) > currentSec);
    if (nextEv) {
      setCurrentSec(Math.min(maxSec, Math.ceil(nextEv.tSec)));
    } else {
      setCurrentSec(maxSec);
    }
  };

  const handleExportJson = () => {
    const json = exportReplayJson(replay);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oran-replay-lv${replay.level}-${replay.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAskCoach = async () => {
    setCoachLoading(true);
    setCoachError(null);
    try {
      const cmdSeq = replay.events
        .filter((e) => e.type === 'COMMAND' && e.command)
        .map((e) => ({
          tSec: Math.round(e.tSec),
          command: e.command!,
          ok: Boolean(e.commandOk),
        }));
      const res = await fetch('/api/ai/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: replay.level,
          mode: replay.mode,
          tierName: replay.tierName,
          victory: replay.victory,
          durationSec: replay.durationSec,
          postMortem: replay.postMortem,
          commandSequence: cmdSeq,
        }),
      });
      const data = (await res.json()) as { coaching?: string; error?: string };
      if (!res.ok) {
        setCoachError(data.error || 'Gagal menghubungi AI Coach.');
        setCoachText(null);
      } else {
        setCoachText(data.coaching || 'Tidak ada respons dari AI Coach.');
      }
    } catch {
      setCoachError('Endpoint /api/ai/coach tidak terjangkau.');
    } finally {
      setCoachLoading(false);
    }
  };

  // Current command being typed at this timestamp for typing visualization
  const activeTypedCmd: ReplayEvent | undefined = sortedEvents.find(
    (e) => e.type === 'COMMAND' && Math.ceil(e.tSec) === currentSec
  );

  const integrityPct = simState.metrics.serverIntegrity;
  const cmdSpeedPerMin =
    replay.durationSec > 0
      ? ((replay.postMortem.totalCommands / replay.durationSec) * 60).toFixed(1)
      : '0.0';

  return (
    <div className="relative z-20 flex h-screen flex-col overflow-hidden bg-black text-[#00ff41]">
      {/* Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff41]/35 bg-black/95 px-3 py-2 text-xs">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[36px] items-center gap-1 border border-[#00ff41]/45 px-2.5 py-1 text-xs text-[#00ff41] hover:bg-[#00ff41]/15"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali</span>
          </button>
          <span className="font-bold text-[#ffb000]">
            [REPLAY RECORDER] LV.{replay.level} · {replay.tierName}
          </span>
          <span className={replay.victory ? 'text-[#00ff41]' : 'text-[#ff0033]'}>
            {replay.victory ? 'MISSION COMPLETE' : 'SERVER DOWN'}
          </span>
        </div>

        {/* Mode tabs */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('PLAYER')}
            className={`min-h-[36px] border px-3 py-1 text-xs font-semibold whitespace-nowrap ${
              tab === 'PLAYER'
                ? 'border-[#00ff41] bg-[#00ff41]/15 text-[#00ff41]'
                : 'border-[#00ff41]/30 text-[#00ff41]/60'
            }`}
          >
            Pemutar Replay
          </button>
          <button
            type="button"
            onClick={() => setTab('POSTMORTEM')}
            className={`min-h-[36px] border px-3 py-1 text-xs font-semibold whitespace-nowrap ${
              tab === 'POSTMORTEM'
                ? 'border-[#ffb000] bg-[#ffb000]/15 text-[#ffb000]'
                : 'border-[#00ff41]/30 text-[#00ff41]/60'
            }`}
          >
            Analisis Post-Mortem
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setVideoModalOpen(true);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#ffb000] bg-[#ffb000]/15 px-2.5 py-1 text-xs font-bold text-[#ffb000] hover:bg-[#ffb000]/25 whitespace-nowrap"
          >
            <Film className="h-3.5 w-3.5" />
            <span>[ DOWNLOAD VIDEO ]</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00e5ff]/55 px-2.5 py-1 text-xs text-[#00e5ff] hover:bg-[#00e5ff]/15 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={onStartGhostMode}
            className="min-h-[36px] border border-[#00e5ff] bg-[#00e5ff]/10 px-2.5 py-1 text-xs font-semibold text-[#00e5ff] hover:bg-[#00e5ff]/20 whitespace-nowrap"
          >
            Ghost Mode
          </button>
          <button
            type="button"
            onClick={onRetryLevel}
            className="min-h-[36px] border border-[#00ff41]/60 px-2.5 py-1 text-xs text-[#00ff41] hover:bg-[#00ff41]/15 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      </header>

      {tab === 'PLAYER' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Timeline & Playback Control Bar */}
          <div className="border-b border-[#00ff41]/30 bg-[#030904] px-3 py-2.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={jumpToPrevEvent}
                  className="inline-flex min-h-[36px] items-center gap-1 border border-[#00ff41]/40 px-2.5 py-1 hover:bg-[#00ff41]/15"
                  title="Lompat ke kejadian sebelumnya"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Event</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (currentSec >= maxSec) setCurrentSec(0);
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00ff41] bg-[#00ff41]/15 px-3 py-1 font-bold text-[#00ff41] hover:bg-[#00ff41]/25"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{playing ? 'PAUSE' : 'PLAY'}</span>
                </button>
                <button
                  type="button"
                  onClick={jumpToNextEvent}
                  className="inline-flex min-h-[36px] items-center gap-1 border border-[#00ff41]/40 px-2.5 py-1 hover:bg-[#00ff41]/15"
                  title="Lompat ke kejadian berikutnya"
                >
                  <span className="hidden sm:inline">Event</span>
                  <SkipForward className="h-3.5 w-3.5" />
                </button>

                {/* Speed Controls */}
                <div className="ml-2 flex items-center gap-1">
                  {([0.5, 1, 2, 4] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`min-h-[34px] border px-2 text-[11px] tabular-nums ${
                        speed === sp
                          ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-[#00e5ff] font-bold'
                          : 'border-[#00ff41]/25 text-[#00ff41]/70'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Replay Countdown & Server Integrity Slider */}
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="text-[#00ff41]/70">Integrity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    readOnly
                    value={Math.round(integrityPct)}
                    aria-label="Server Integrity Slider"
                    className="w-24 accent-[#00e5ff]"
                  />
                  <span className={integrityPct < 40 ? 'text-[#ff0033] font-bold' : 'text-[#00e5ff] font-bold'}>
                    {integrityPct.toFixed(0)}%
                  </span>
                </div>
                <div className="text-[#ffb000]">
                  T+{formatClock(currentSec)} / {formatClock(maxSec)} · Sisa {formatClock(remainingTimerSec)}
                </div>
              </div>
            </div>

            {/* Seek Bar + Color-Coded Event Markers */}
            <div className="relative pt-1">
              <input
                type="range"
                min={0}
                max={maxSec}
                value={currentSec}
                onChange={(e) => {
                  setPlaying(false);
                  setCurrentSec(Number(e.target.value));
                }}
                aria-label="Timeline Replay"
                className="w-full accent-[#00ff41] cursor-pointer"
              />
              {/* Event Markers Track */}
              <div className="relative h-3 w-full">
                {sortedEvents.map((ev) => {
                  const pct = Math.min(100, Math.max(0, (ev.tSec / maxSec) * 100));
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setCurrentSec(Math.min(maxSec, Math.round(ev.tSec)));
                      }}
                      title={`[${formatClock(ev.tSec)}] ${ev.label}`}
                      style={{ left: `${pct}%` }}
                      className={`absolute top-0.5 h-2.5 w-2 -translate-x-1/2 cursor-pointer ${markerDotClass(ev.markerColor)}`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#00ff41]/70">
                <span>Legenda Timeline:</span>
                <span className="text-[#ff0033]">■ Serangan Musuh</span>
                <span className="text-[#00ff41]">■ Perintah Benar</span>
                <span className="text-[#ffb000]">■ Perintah Salah</span>
                <span className="text-[#ffe600]">■ Titik Kritis</span>
                <span className="text-white">■ Menang/Kalah</span>
              </div>
            </div>
          </div>

          {/* Replay Multi-Pane Display */}
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 p-2 lg:grid-cols-12">
            {/* Left: Topology & Event Log Jump List */}
            <div className="flex min-h-0 flex-col gap-2 overflow-y-auto lg:col-span-3">
              <TopologyPanel
                nodes={simState.nodes}
                activeUeCount={simState.metrics.activeUeCount}
                rogueUeCount={
                  simState.ues.filter((u) => u.isRogue && u.state !== 'DETACHED').length
                }
                xappCount={simState.xapps.filter((x) => x.state === 'RUNNING').length}
                onInspectNode={() => {}}
              />

              <section className="flex min-h-[160px] flex-1 flex-col border border-[#00ff41]/30 bg-black/85">
                <div className="border-b border-[#00ff41]/25 px-3 py-1.5 text-[11px] font-semibold text-[#00e5ff]">
                  [LOMPAT KE KEJADIAN] ({sortedEvents.length})
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1 text-[11px]">
                  {sortedEvents.map((ev) => {
                    const isNear = Math.round(ev.tSec) === currentSec;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setCurrentSec(Math.min(maxSec, Math.round(ev.tSec)));
                        }}
                        className={`flex w-full items-center gap-2 border px-2 py-1 text-left transition-colors ${
                          isNear
                            ? 'border-[#00e5ff] bg-[#00e5ff]/15'
                            : 'border-[#00ff41]/15 hover:bg-[#00ff41]/10'
                        }`}
                      >
                        <span className={`inline-block h-2 w-2 shrink-0 ${markerDotClass(ev.markerColor)}`} />
                        <span className="shrink-0 tabular-nums text-[#00ff41]/60">
                          {formatClock(ev.tSec)}
                        </span>
                        <span className="truncate">{ev.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Center: Reconstructed Terminal */}
            <section className="flex min-h-0 flex-col border border-[#00ff41]/55 bg-black/95 lg:col-span-6">
              <div className="flex items-center justify-between border-b border-[#00ff41]/30 bg-[#00ff41]/5 px-3 py-1.5 text-[11px]">
                <span className="font-bold text-[#00ff41]">
                  [TERMINAL REPLAY — DETERMINISTIC PLAYBACK]
                </span>
                <span className="text-[#00e5ff] tabular-nums">Seed: {replay.seed}</span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 text-xs sm:text-[13px] leading-relaxed">
                {frame.terminalEntries.map((item) => (
                  <div
                    key={item.id}
                    className={`whitespace-pre-wrap break-words font-mono ${
                      item.kind === 'command'
                        ? 'mt-1.5 text-[#00e5ff] font-semibold'
                        : item.tone === 'green'
                        ? 'text-[#00ff41]'
                        : item.tone === 'cyan'
                        ? 'text-[#00e5ff]'
                        : item.tone === 'amber'
                        ? 'text-[#ffb000]'
                        : item.tone === 'red'
                        ? 'text-[#ff0033]'
                        : item.tone === 'dim'
                        ? 'text-[#00ff41]/55'
                        : 'text-[#00ff41]/90'
                    }`}
                  >
                    {item.text}
                  </div>
                ))}
                {activeTypedCmd && (
                  <div className="mt-2 border border-[#00e5ff]/40 bg-[#00e5ff]/10 px-2 py-1 text-xs text-[#00e5ff]">
                    ▶ Mengetik ulang: root@oran:~# {activeTypedCmd.command}
                  </div>
                )}
              </div>
            </section>

            {/* Right: Live Replay Metrics & Active Incidents */}
            <div className="flex min-h-0 flex-col gap-2 overflow-y-auto lg:col-span-3">
              <MetricsPanel
                metrics={simState.metrics}
                activeDisruptions={simState.activeDisruptions}
                historyLatency={frame.latencyHistory}
                historyThroughput={frame.throughputHistory}
              />

              <section className="flex flex-1 flex-col border border-[#00ff41]/30 bg-black/85 p-3 text-xs">
                <div className="mb-2 border-b border-[#00ff41]/25 pb-1 text-[11px] font-semibold text-[#00e5ff]">
                  [STATUS INSIDEN SAAT t={formatClock(currentSec)}]
                </div>
                <div className="space-y-1.5">
                  {simState.scenario.incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className={`border px-2 py-1 text-[11px] ${
                        inc.resolved
                          ? 'border-[#00ff41]/40 text-[#00ff41]'
                          : 'border-[#ff0033]/55 text-[#ff0033]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="truncate">{inc.title}</span>
                        <span>[{inc.resolved ? 'SOLVED' : 'ACTIVE'}]</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </div>
      ) : (
        /* Post-Mortem Analysis View */
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="grid grid-cols-2 gap-3 border border-[#00ff41]/35 bg-black/90 p-4 text-xs sm:grid-cols-4 tabular-nums">
              <div>
                <div className="text-[#00ff41]/60">Akurasi Perintah</div>
                <div className="mt-1 text-lg font-bold text-[#00ff41]">
                  {replay.postMortem.accuracyPct}%
                </div>
                <div className="text-[11px] text-[#00ff41]/70">
                  {replay.postMortem.validCommands} benar · {replay.postMortem.invalidCommands} salah
                </div>
              </div>
              <div>
                <div className="text-[#00ff41]/60">Kecepatan Respon</div>
                <div className="mt-1 text-lg font-bold text-[#00e5ff]">
                  {replay.postMortem.avgResponseSec}s / cmd
                </div>
                <div className="text-[11px] text-[#00ff41]/70">{cmdSpeedPerMin} cmd/menit</div>
              </div>
              <div>
                <div className="text-[#00ff41]/60">Efisiensi Perintah</div>
                <div className="mt-1 text-lg font-bold text-[#ffb000]">
                  {replay.postMortem.efficiencyScore}/100
                </div>
                <div className="text-[11px] text-[#00ff41]/70">Durasi {Math.round(replay.durationSec)}s</div>
              </div>
              <div>
                <div className="text-[#00ff41]/60">Skor Akhir</div>
                <div className="mt-1 text-lg font-bold text-[#ffb000]">
                  {replay.postMortem.score}
                </div>
                <div className="text-[11px] text-[#ffb000]">
                  {'★'.repeat(replay.postMortem.stars)}{'☆'.repeat(3 - replay.postMortem.stars)}
                </div>
              </div>
            </div>

            {/* Fatal Mistake Highlight */}
            {replay.postMortem.fatalMistake && (
              <div className="border-2 border-[#ff0033] bg-[#ff0033]/5 p-4 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#ff0033]">
                  <AlertOctagon className="h-4 w-4" />
                  <span>HIGHLIGHT KESALAHAN FATAL (t={formatClock(replay.postMortem.fatalMistake.tSec)})</span>
                </div>
                <p className="mt-2 text-[#00ff41]/90">{replay.postMortem.fatalMistake.description}</p>
                <div className="mt-2 border border-[#00ff41]/35 bg-black px-3 py-2 text-[#00e5ff]">
                  Saran Perintah Seharusnya:{' '}
                  <span className="font-bold text-[#00ff41]">
                    {replay.postMortem.fatalMistake.suggestedCommand}
                  </span>
                </div>
              </div>
            )}

            {/* Turning Point & Missed Attacks */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div className="border border-[#ffb000]/45 bg-black/90 p-4">
                <div className="font-bold text-[#ffb000]">TITIK BALIK OPERASI</div>
                <p className="mt-2 leading-relaxed text-[#00ff41]/85">
                  {replay.postMortem.turningPointReason}
                </p>
              </div>
              <div className="border border-[#00ff41]/35 bg-black/90 p-4">
                <div className="font-bold text-[#00e5ff]">SERANGAN YANG TERLEWAT</div>
                {replay.postMortem.missedAttacks.length === 0 ? (
                  <p className="mt-2 text-[#00ff41]">Semua vektor serangan berhasil dinetralkan.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-[#ff0033]">
                    {replay.postMortem.missedAttacks.map((m, idx) => (
                      <li key={idx}>• {m}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Optional AI Coach (Gemini) */}
            <div className="border border-[#00e5ff]/55 bg-black/90 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-[#00e5ff]">
                  <Sparkles className="h-4 w-4" />
                  <span>AI COACH — EVALUASI TAKTIS (GEMINI)</span>
                </div>
                <button
                  type="button"
                  onClick={handleAskCoach}
                  disabled={coachLoading}
                  className="min-h-[38px] border border-[#00e5ff] bg-[#00e5ff]/15 px-3 py-1.5 text-xs font-semibold text-[#00e5ff] hover:bg-[#00e5ff]/25 disabled:opacity-50"
                >
                  {coachLoading ? 'Menganalisa Replay...' : 'Minta Analisis AI Coach'}
                </button>
              </div>

              <div className="mt-3 border border-[#00ff41]/25 bg-[#030904] p-3 leading-relaxed">
                {coachLoading && (
                  <div className="text-[#00e5ff]">AI Coach sedang membedah rekaman peristiwa dan urutan perintahmu...</div>
                )}
                {!coachLoading && coachError && (
                  <div className="text-[#ffb000]">[AI COACH TIDAK TERSEDIA] {coachError}</div>
                )}
                {!coachLoading && !coachError && coachText && (
                  <div className="whitespace-pre-wrap text-[#00ff41]">{coachText}</div>
                )}
                {!coachLoading && !coachError && !coachText && (
                  <div className="text-[#00ff41]/55">
                    Klik tombol di atas untuk mendapatkan evaluasi taktis & tips dari AI Coach berdasarkan replay ini.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <VideoExportModal
        open={videoModalOpen}
        replay={replay}
        onClose={() => setVideoModalOpen(false)}
      />
    </div>
  );
}
