import { ChangeEvent, useRef, useState } from 'react';
import {
  Terminal,
  Flame,
  Calendar,
  BookOpen,
  Tv,
  Volume2,
  VolumeX,
  ShieldAlert,
  Play,
  Download,
  Upload,
  Ghost,
  HardDrive,
  Film,
  Radio,
} from 'lucide-react';
import { ESCALATION_TIERS } from '../engine/escalation';
import { getTodaySeedString } from '../engine/prng';
import {
  COMMAND_UNLOCKS,
  getNextRankInfo,
  XAPP_CATALOG,
} from '../engine/progression';
import {
  exportReplayJson,
  loadBestReplays,
  loadBlackBoxReplays,
  loadLastReplay,
  parseImportedReplayJson,
  saveReplayRecord,
} from '../engine/replay';
import { GameMode, PlayerProgress, ReplayRecord } from '../types/oran';
import { OnlineLeaderboardPanel } from './OnlineLeaderboardPanel';

interface MainMenuProps {
  progress: PlayerProgress;
  onStartGame: (mode: GameMode, level?: number, ghostReplay?: ReplayRecord | null) => void;
  onOpenReplay: (replay: ReplayRecord) => void;
  onDownloadReplayVideo: (replay: ReplayRecord) => void;
  onOpenMultiplayer: () => void;
  onEditNickname: () => void;
  onAddFriendNickname: (nick: string) => void;
  onRemoveFriendNickname: (nick: string) => void;
  onToggleCrt: () => void;
  onToggleSound: () => void;
  onResetProgress: () => void;
}

type MenuTab = 'MODES' | 'UNLOCKS' | 'LEADERBOARD' | 'REPLAYS';

const SKIRMISH_PRESETS = [
  { label: 'Tier 1: Script Kiddie (Lv.1)', level: 1, color: '#00ff41' },
  { label: 'Boss Event (Lv.10 · 3 Fase)', level: 10, color: '#ff0033' },
  { label: 'Tier 2: Black Hat (Lv.11)', level: 11, color: '#00e5ff' },
  { label: 'Tier 3: APT Group (Lv.26)', level: 26, color: '#ffb000' },
  { label: 'Tier 4: Cyber Warfare (Lv.51)', level: 51, color: '#ff4d00' },
  { label: 'Tier 5: Apocalypse (Lv.101)', level: 101, color: '#ff0033' },
];

export function MainMenu({
  progress,
  onStartGame,
  onOpenReplay,
  onDownloadReplayVideo,
  onOpenMultiplayer,
  onEditNickname,
  onAddFriendNickname,
  onRemoveFriendNickname,
  onToggleCrt,
  onToggleSound,
  onResetProgress,
}: MainMenuProps) {
  const [tab, setTab] = useState<MenuTab>('MODES');
  const [selectedLevel, setSelectedLevel] = useState(progress.highestCampaignLevel);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const rankInfo = getNextRankInfo(progress.xp);
  const todaySeed = getTodaySeedString();
  const dailyDone = progress.dailyCompletedDates.includes(todaySeed);

  const lastReplay = loadLastReplay();
  const bestReplays = loadBestReplays();
  const blackBoxReplays = loadBlackBoxReplays();

  const handleExport = (rec: ReplayRecord) => {
    const json = exportReplayJson(rec);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oran-replay-lv${rec.level}-${rec.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedReplayJson(text);
      if (!parsed) {
        setImportStatus('Format JSON replay tidak valid.');
        return;
      }
      saveReplayRecord(parsed);
      setImportStatus(`Replay Lv.${parsed.level} (${parsed.seed}) berhasil diimpor!`);
      onOpenReplay(parsed);
    } catch {
      setImportStatus('Gagal membaca file replay JSON.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-between p-4 sm:p-6">
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#00ff41]/35 pb-3">
          <span className="text-base sm:text-lg font-bold tracking-wider text-[#00ff41] crt-glow-green whitespace-nowrap shrink-0">
            O-RAN SYSADMIN: INFINITE OPS
          </span>

          <nav className="flex flex-wrap items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => setTab('MODES')}
              className={`min-h-[36px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 ${
                tab === 'MODES'
                  ? 'border-[#00ff41] text-[#00ff41] font-semibold'
                  : 'border-transparent text-[#00ff41]/60 hover:text-[#00ff41]'
              }`}
            >
              Operasi
            </button>
            <button
              type="button"
              onClick={() => setTab('REPLAYS')}
              className={`min-h-[36px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 ${
                tab === 'REPLAYS'
                  ? 'border-[#ffb000] text-[#ffb000] font-semibold'
                  : 'border-transparent text-[#00ff41]/60 hover:text-[#00ff41]'
              }`}
            >
              Replay & Black Box
            </button>
            <button
              type="button"
              onClick={() => setTab('UNLOCKS')}
              className={`min-h-[36px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 ${
                tab === 'UNLOCKS'
                  ? 'border-[#00ff41] text-[#00ff41] font-semibold'
                  : 'border-transparent text-[#00ff41]/60 hover:text-[#00ff41]'
              }`}
            >
              Perintah & xApp
            </button>
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00e5ff]/70 bg-[#00e5ff]/10 px-2.5 py-1 text-[#00e5ff] font-semibold hover:bg-[#00e5ff]/20 whitespace-nowrap shrink-0"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Multiplayer</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('LEADERBOARD')}
              className={`min-h-[36px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 ${
                tab === 'LEADERBOARD'
                  ? 'border-[#00ff41] text-[#00ff41] font-semibold'
                  : 'border-transparent text-[#00ff41]/60 hover:text-[#00ff41]'
              }`}
            >
              Leaderboard Online
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label="Toggle suara"
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00ff41]/35 px-2.5 py-1 text-xs text-[#00ff41] hover:bg-[#00ff41]/15 whitespace-nowrap"
            >
              {progress.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 opacity-50" />}
              <span>{progress.soundEnabled ? 'SFX ON' : 'SFX OFF'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleCrt}
              aria-label="Toggle efek CRT"
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00ff41]/35 px-2.5 py-1 text-xs text-[#00ff41] hover:bg-[#00ff41]/15 whitespace-nowrap"
            >
              <Tv className="h-3.5 w-3.5" />
              <span>{progress.crtEnabled ? 'CRT ON' : 'CRT OFF'}</span>
            </button>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 border border-[#00ff41]/30 bg-black/85 p-4 text-xs sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-[#00ff41]/60">Operator / Pangkat</div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="text-sm font-bold text-[#00e5ff] crt-glow-cyan truncate">
                {progress.nickname || 'Guest'} · {rankInfo.current}
              </span>
              <button
                type="button"
                onClick={onEditNickname}
                className="border border-[#00e5ff]/40 px-1.5 py-0.5 text-[10px] text-[#00e5ff] hover:bg-[#00e5ff]/15"
              >
                Ubah
              </button>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#00ff41]/60">Total Pengalaman</div>
            <div className="mt-1 text-sm font-bold text-[#00ff41] tabular-nums">
              {progress.xp} XP
              {rankInfo.next ? (
                <span className="ml-1.5 text-[11px] font-normal text-[#00ff41]/60">
                  / {rankInfo.nextThreshold}
                </span>
              ) : null}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#00ff41]/60">Campaign Terbuka</div>
            <div className="mt-1 text-sm font-bold text-[#ffb000] tabular-nums">
              Level {progress.highestCampaignLevel}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#00ff41]/60">Kesulitan Adaptif</div>
            <div className="mt-1 text-sm font-bold text-[#00ff41] tabular-nums">
              {progress.adaptiveSkill.toFixed(2)}x · {progress.totalIncidentsSolved} Insiden
            </div>
          </div>
        </section>

        {tab === 'MODES' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="flex flex-col justify-between border border-[#00ff41]/55 bg-black/90 p-5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-[#00ff41]">
                    <Terminal className="h-4 w-4 text-[#00e5ff]" />
                    <span>Campaign: Infinite Ops</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#00ff41]/80">
                    Naik dari tier Script Kiddie hingga Apocalypse! Boss Event muncul tiap 10 level, dengan jeda napas tiap 5 level.
                  </p>

                  <div className="mt-4 flex items-center justify-between border border-[#00ff41]/25 px-3 py-2 text-xs">
                    <span className="text-[#00ff41]/75">Pilih Level:</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedLevel((l) => Math.max(1, l - 1))}
                        className="min-h-[32px] border border-[#00ff41]/40 px-2.5 text-xs hover:bg-[#00ff41]/15"
                      >
                        -
                      </button>
                      <span className="min-w-[3.5rem] text-center font-bold text-[#00e5ff] tabular-nums">
                        LV.{selectedLevel}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedLevel((l) => Math.min(progress.highestCampaignLevel, l + 1))
                        }
                        className="min-h-[32px] border border-[#00ff41]/40 px-2.5 text-xs hover:bg-[#00ff41]/15"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartGame('CAMPAIGN', selectedLevel)}
                  className="mt-5 min-h-[44px] w-full border border-[#00ff41] bg-[#00ff41]/15 px-4 py-2 text-xs font-bold tracking-wide text-[#00ff41] hover:bg-[#00ff41]/25"
                >
                  {selectedLevel <= 3 ? `Mulai Tutorial Lv.${selectedLevel}` : `Lanjut Level ${selectedLevel}`}
                </button>
              </div>

              <div className="flex flex-col justify-between border border-[#ffb000]/55 bg-black/90 p-5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-[#ffb000]">
                    <Flame className="h-4 w-4" />
                    <span>Endless Survival</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#00ff41]/80">
                    Semua perintah dan xApp pertahanan terbuka. Gelombang insiden baru muncul terus-menerus—jaga SLA & Server Integrity tetap aman!
                  </p>
                  <div className="mt-4 text-[11px] text-[#ffb000]/85">
                    Status Akses: Semua Perintah & xApp Aktif
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartGame('SURVIVAL', 1)}
                  className="mt-5 min-h-[44px] w-full border border-[#ffb000] bg-[#ffb000]/10 px-4 py-2 text-xs font-bold tracking-wide text-[#ffb000] hover:bg-[#ffb000]/20"
                >
                  Masuk Endless Survival
                </button>
              </div>

              <div className="flex flex-col justify-between border border-[#00e5ff]/55 bg-black/90 p-5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-[#00e5ff]">
                    <Calendar className="h-4 w-4" />
                    <span>Daily Challenge</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#00ff41]/80">
                    Skenario multi-insiden harian dengan seed deterministik tetap untuk hari ini. Uji efisiensi perintah dan raih bintang 3!
                  </p>
                  <div className="mt-4 text-[11px] text-[#00e5ff]/85 tabular-nums">
                    Seed Hari Ini: {todaySeed} · {dailyDone ? 'SELESAI' : 'BELUM DIMAINKAN'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartGame('DAILY', 1)}
                  className="mt-5 min-h-[44px] w-full border border-[#00e5ff] bg-[#00e5ff]/10 px-4 py-2 text-xs font-bold tracking-wide text-[#00e5ff] hover:bg-[#00e5ff]/20"
                >
                  {dailyDone ? 'Ulangi Daily Challenge' : 'Mainkan Daily Challenge'}
                </button>
              </div>
            </div>

            {/* Multiplayer Arena Banner Card */}
            <section className="flex flex-wrap items-center justify-between gap-4 border border-[#00e5ff]/60 bg-[#02090d] p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-[#00e5ff]">
                  <Radio className="h-4 w-4" />
                  <span>MULTIPLAYER DENGAN TEMAN (CO-OP / RACE / RED VS BLUE)</span>
                </div>
                <p className="mt-1 text-xs text-[#00ff41]/80">
                  Buat room dengan kode 5 karakter + QR code. Co-op 2-4 admin jaga 1 server, adu cepat Race, atau duel Hacker vs Admin!
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenMultiplayer}
                className="min-h-[44px] border border-[#00e5ff] bg-[#00e5ff]/20 px-5 py-2 text-xs font-bold text-[#00e5ff] hover:bg-[#00e5ff]/30 whitespace-nowrap"
              >
                Buka Lobby Multiplayer
              </button>
            </section>

            <section className="border border-[#ff0033]/40 bg-black/90 p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#ff0033]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>SIMULATOR ESKALASI SERANGAN (UJI LANGSUNG TIER & BOSS)</span>
                </div>
                <span className="text-[11px] text-[#00ff41]/65">
                  Semua perintah pertahanan tier terbuka otomatis
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {SKIRMISH_PRESETS.map((preset) => (
                  <button
                    key={preset.level}
                    type="button"
                    onClick={() => onStartGame('SKIRMISH', preset.level)}
                    style={{ borderColor: `${preset.color}88`, color: preset.color }}
                    className="min-h-[44px] border bg-black px-3 py-2 text-left text-xs font-semibold hover:bg-white/5 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#00ff41]/15 pt-3 text-[11px] sm:grid-cols-5">
                {ESCALATION_TIERS.map((t) => (
                  <div key={t.id} className="space-y-0.5">
                    <div className="font-semibold" style={{ color: t.accentHex }}>
                      {t.name} (Lv.{t.minLevel}{t.maxLevel ? `-${t.maxLevel}` : '+'})
                    </div>
                    <div className="text-[#00ff41]/65 leading-snug">{t.summary}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'REPLAYS' && (
          <div className="space-y-4">
            {/* Import & Last Replay */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="border border-[#00ff41]/40 bg-black/90 p-4 text-xs">
                <div className="mb-2 font-bold text-[#00e5ff]">REPLAY TERAKHIR & IMPOR JSON</div>
                {lastReplay ? (
                  <div className="space-y-2 border border-[#00ff41]/25 p-3">
                    <div className="flex items-center justify-between font-semibold">
                      <span>
                        LV.{lastReplay.level} ({lastReplay.tierName}) ·{' '}
                        <span className={lastReplay.victory ? 'text-[#00ff41]' : 'text-[#ff0033]'}>
                          {lastReplay.victory ? 'MISSION COMPLETE' : 'SERVER DOWN'}
                        </span>
                      </span>
                      <span className="text-[#ffb000] tabular-nums">Skor {lastReplay.score}</span>
                    </div>
                    <div className="text-[11px] text-[#00ff41]/65 tabular-nums">
                      Seed: {lastReplay.seed} · Durasi: {Math.round(lastReplay.durationSec)}s ·{' '}
                      {lastReplay.events.length} event
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenReplay(lastReplay)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#ffb000] bg-[#ffb000]/15 px-3 py-1 font-semibold text-[#ffb000] hover:bg-[#ffb000]/25"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Tonton Replay</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadReplayVideo(lastReplay)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#00ff41]/60 bg-[#00ff41]/10 px-3 py-1 font-semibold text-[#00ff41] hover:bg-[#00ff41]/20"
                      >
                        <Film className="h-3.5 w-3.5" />
                        <span>MP4 1080p</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport(lastReplay)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#00e5ff]/55 px-3 py-1 text-[#00e5ff] hover:bg-[#00e5ff]/15"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Export JSON</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-4 text-[#00ff41]/55">
                    Belum ada replay sesi terakhir. Mainkan satu level untuk merekam otomatis.
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#00ff41]/20 pt-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#00e5ff] bg-[#00e5ff]/10 px-3 py-1.5 text-xs font-semibold text-[#00e5ff] hover:bg-[#00e5ff]/20"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Impor Replay JSON</span>
                  </button>
                  {importStatus && <span className="text-[11px] text-[#ffb000]">{importStatus}</span>}
                </div>
              </div>

              {/* Black Box Recorder Archive */}
              <div className="border border-[#ff0033]/55 bg-black/90 p-4 text-xs">
                <div className="mb-2 flex items-center gap-2 font-bold text-[#ff0033]">
                  <HardDrive className="h-4 w-4" />
                  <span>BLACK BOX RECORDER (ARSIP KEKALAHAN PERMANEN)</span>
                </div>
                <p className="mb-2 text-[11px] text-[#00ff41]/70">
                  Rekaman kegagalan server tetap tersimpan di Black Box walau progres lokal di-reset total.
                </p>
                {blackBoxReplays.length === 0 ? (
                  <div className="py-4 text-[#00ff41]/55">
                    Black Box kosong — belum ada insiden kekalahan tercatat.
                  </div>
                ) : (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {blackBoxReplays.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2 border border-[#ff0033]/30 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#ff0033] truncate">
                            LV.{rec.level} ({rec.tierName}) · {rec.failReason ?? 'DEFEAT'}
                          </div>
                          <div className="text-[10px] text-[#00ff41]/60 tabular-nums">
                            {Math.round(rec.durationSec)}s · Seed: {rec.seed}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenReplay(rec)}
                            className="border border-[#ffb000]/65 px-2 py-1 text-[11px] text-[#ffb000] hover:bg-[#ffb000]/15"
                          >
                            Putar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExport(rec)}
                            className="border border-[#00e5ff]/50 px-2 py-1 text-[11px] text-[#00e5ff] hover:bg-[#00e5ff]/15"
                          >
                            JSON
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Top 10 Best Replays + Ghost Mode */}
            <div className="border border-[#00ff41]/35 bg-black/90 p-4 text-xs">
              <div className="mb-3 font-bold text-[#00ff41]">
                TOP 10 REPLAY TERBAIK & GHOST MODE
              </div>
              {bestReplays.length === 0 ? (
                <div className="py-6 text-center text-[#00ff41]/55">
                  Belum ada kemenangan tersimpan. Menangkan level untuk membuka pembanding Ghost Mode!
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-[#00ff41]/30 text-[#00e5ff]">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Level / Tier</th>
                        <th className="py-2 pr-3">Skor</th>
                        <th className="py-2 pr-3">Durasi</th>
                        <th className="py-2 pr-3">Akurasi</th>
                        <th className="py-2">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bestReplays.map((rec, idx) => (
                        <tr key={rec.id} className="border-b border-[#00ff41]/10">
                          <td className="py-1.5 pr-3">{idx + 1}</td>
                          <td className="py-1.5 pr-3">
                            LV.{rec.level} ({rec.tierName})
                          </td>
                          <td className="py-1.5 pr-3 font-semibold text-[#ffb000]">{rec.score}</td>
                          <td className="py-1.5 pr-3">{Math.round(rec.durationSec)}s</td>
                          <td className="py-1.5 pr-3">{rec.postMortem.accuracyPct}%</td>
                          <td className="py-1.5 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenReplay(rec)}
                              className="border border-[#ffb000]/60 px-2 py-1 text-[11px] text-[#ffb000] hover:bg-[#ffb000]/15"
                            >
                              Putar
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartGame(rec.mode, rec.level, rec)}
                              className="inline-flex items-center gap-1 border border-[#00e5ff]/60 px-2 py-1 text-[11px] text-[#00e5ff] hover:bg-[#00e5ff]/15"
                            >
                              <Ghost className="h-3 w-3" />
                              <span>Ghost</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExport(rec)}
                              className="border border-[#00ff41]/40 px-2 py-1 text-[11px] text-[#00ff41] hover:bg-[#00ff41]/15"
                            >
                              JSON
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'UNLOCKS' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="border border-[#00ff41]/35 bg-black/90 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[#00e5ff]">
                <BookOpen className="h-4 w-4" />
                <span>MATRIKS PERINTAH VIRTUAL SHELL</span>
              </div>
              <div className="space-y-1.5 text-xs">
                {COMMAND_UNLOCKS.map((c) => {
                  const unlocked = progress.highestCampaignLevel >= c.unlockLevel;
                  return (
                    <div
                      key={c.command}
                      className={`flex items-center justify-between border-b border-[#00ff41]/10 pb-1 ${
                        unlocked ? 'text-[#00ff41]' : 'text-[#00ff41]/45'
                      }`}
                    >
                      <span className="font-semibold">{c.command}</span>
                      <span className="truncate px-2 text-[11px]">{c.desc}</span>
                      <span className="shrink-0 tabular-nums text-[11px]">
                        {unlocked ? '[TERBUKA]' : `[LV.${c.unlockLevel}]`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border border-[#00ff41]/35 bg-black/90 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[#00e5ff]">
                <Terminal className="h-4 w-4" />
                <span>KATALOG NEAR-RT RIC xApp PERTAHANAN</span>
              </div>
              <div className="space-y-2 text-xs">
                {XAPP_CATALOG.map((x) => {
                  const unlocked = progress.highestCampaignLevel >= x.unlockLevel;
                  return (
                    <div
                      key={x.name}
                      className={`border p-2.5 ${
                        unlocked
                          ? 'border-[#00ff41]/35 text-[#00ff41]'
                          : 'border-[#00ff41]/15 text-[#00ff41]/45'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>{x.name}</span>
                        <span className="tabular-nums text-[11px]">
                          {unlocked ? '[TERBUKA]' : `[BUKA DI LV.${x.unlockLevel}]`}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] opacity-80">{x.description}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'LEADERBOARD' && (
          <OnlineLeaderboardPanel
            progress={progress}
            onAddFriendNickname={onAddFriendNickname}
            onRemoveFriendNickname={onRemoveFriendNickname}
            onWatchReplay={onOpenReplay}
            onResetLocalProgress={onResetProgress}
            onEditNickname={onEditNickname}
          />
        )}
      </div>

      <footer className="mt-6 border-t border-[#00ff41]/20 pt-3 text-[11px] text-[#00ff41]/55 flex flex-wrap items-center justify-between gap-2">
        <span>Simulasi 5G O-RAN lokal berjalan di browser · Progres tersimpan di localStorage</span>
        <span>Tip: Ketik `help` atau klik node di topologi saat bermain</span>
      </footer>
    </div>
  );
}
