import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Play,
  RefreshCw,
  ShieldAlert,
  Trophy,
  UserPlus,
  Users,
  Calendar,
  Clock,
} from 'lucide-react';
import {
  isAnonymousAuthDisabled,
  isFirebaseConfigured,
  signInWithGoogle,
} from '../engine/firebaseClient';
import {
  fetchOnlineLeaderboard,
  LeaderboardFilter,
  onlineEntryToReplayRecord,
  sanitizeNickname,
} from '../engine/onlineLeaderboard';
import { getTodaySeedString } from '../engine/prng';
import {
  OnlineLeaderboardEntry,
  PlayerProgress,
  ReplayRecord,
} from '../types/oran';

interface OnlineLeaderboardPanelProps {
  progress: PlayerProgress;
  onAddFriendNickname: (nick: string) => void;
  onRemoveFriendNickname: (nick: string) => void;
  onWatchReplay: (replay: ReplayRecord) => void;
  onResetLocalProgress: () => void;
  onEditNickname: () => void;
}

export function OnlineLeaderboardPanel({
  progress,
  onAddFriendNickname,
  onRemoveFriendNickname,
  onWatchReplay,
  onResetLocalProgress,
  onEditNickname,
}: OnlineLeaderboardPanelProps) {
  const [filter, setFilter] = useState<LeaderboardFilter>('GLOBAL');
  const [entries, setEntries] = useState<OnlineLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [friendInput, setFriendInput] = useState('');

  const firebaseOk = isFirebaseConfigured();

  const refresh = useCallback(async () => {
    if (!firebaseOk) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchOnlineLeaderboard(
        filter,
        progress.friendNicknames,
        progress.nickname
      );
      setEntries(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat leaderboard online.';
      setErrorMsg(
        msg.includes('Missing or insufficient permissions')
          ? 'Login Google atau aktifkan Anonymous Auth di Firebase Console untuk melihat papan peringkat online.'
          : msg
      );
    } finally {
      setLoading(false);
    }
  }, [firebaseOk, filter, progress.friendNicknames, progress.nickname]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleAddFriend = (e: FormEvent) => {
    e.preventDefault();
    const clean = sanitizeNickname(friendInput);
    if (clean.length < 2) return;
    onAddFriendNickname(clean);
    setFriendInput('');
  };

  const handleGoogleConnect = async () => {
    try {
      await signInWithGoogle();
      void refresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In dibatalkan.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="border border-[#00ff41]/35 bg-black/90 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff41]/25 pb-3">
          <div className="flex items-center gap-2 font-bold text-[#ffb000]">
            <Trophy className="h-4 w-4" />
            <span>PAPAN PERINGKAT ONLINE & REPLAY VERIFIKASI</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onEditNickname}
              className="min-h-[34px] border border-[#00e5ff]/55 px-2.5 py-1 text-[11px] text-[#00e5ff] hover:bg-[#00e5ff]/15"
            >
              Operator: {progress.nickname || 'Guest'} (Ubah)
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading || !firebaseOk}
              className="inline-flex min-h-[34px] items-center gap-1 border border-[#00ff41]/45 px-2.5 py-1 text-[11px] text-[#00ff41] hover:bg-[#00ff41]/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={onResetLocalProgress}
              className="min-h-[34px] border border-[#ff0033]/50 px-2.5 py-1 text-[11px] text-[#ff0033] hover:bg-[#ff0033]/15"
            >
              Reset Progres Lokal
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {(
            [
              ['GLOBAL', 'Global', Globe],
              ['FRIENDS', 'Teman', Users],
              ['WEEKLY', 'Mingguan', Clock],
              ['DAILY', `Daily (${getTodaySeedString()})`, Calendar],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 border px-3 py-1 text-xs font-semibold ${
                filter === id
                  ? 'border-[#00e5ff] bg-[#00e5ff]/15 text-[#00e5ff]'
                  : 'border-[#00ff41]/25 text-[#00ff41]/70 hover:text-[#00ff41]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Friends Filter Management */}
        {filter === 'FRIENDS' && (
          <div className="mt-3 border border-[#00e5ff]/30 bg-[#02080a] p-3 space-y-2">
            <form onSubmit={handleAddFriend} className="flex flex-wrap gap-2">
              <input
                type="text"
                maxLength={24}
                value={friendInput}
                onChange={(e) => setFriendInput(e.target.value)}
                placeholder="Tambah nickname teman..."
                className="min-h-[36px] flex-1 border border-[#00e5ff]/45 bg-black px-2.5 py-1 text-xs text-[#00ff41] outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#00e5ff] bg-[#00e5ff]/15 px-3 py-1 font-semibold text-[#00e5ff] hover:bg-[#00e5ff]/25"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Tambah Teman</span>
              </button>
            </form>
            {progress.friendNicknames.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {progress.friendNicknames.map((fn) => (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => onRemoveFriendNickname(fn)}
                    title="Klik untuk hapus dari daftar teman"
                    className="border border-[#00ff41]/35 px-2 py-0.5 text-[11px] text-[#00ff41] hover:border-[#ff0033] hover:text-[#ff0033]"
                  >
                    {fn} ×
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Auth / Offline Banner */}
        {(!firebaseOk || isAnonymousAuthDisabled() || errorMsg) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#ffb000]/50 bg-[#ffb000]/10 p-3 text-[#ffb000]">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                {errorMsg ||
                  (isAnonymousAuthDisabled()
                    ? 'Anonymous Auth belum aktif di Firebase Console. Gunakan Login Google untuk sinkronisasi online.'
                    : 'Mode Offline: Firebase belum tersambung, menampilkan skor lokal.')}
              </span>
            </div>
            {firebaseOk && (
              <button
                type="button"
                onClick={() => void handleGoogleConnect()}
                className="min-h-[36px] border border-[#00e5ff] bg-[#00e5ff]/15 px-3 py-1 font-bold text-[#00e5ff] hover:bg-[#00e5ff]/25"
              >
                Login Google
              </button>
            )}
          </div>
        )}

        {/* Online Table */}
        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <div className="py-8 text-center text-[#00e5ff]">Mengambil papan peringkat & memverifikasi seed replay...</div>
          ) : entries.length > 0 ? (
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[#00ff41]/30 text-[#00e5ff]">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Operator</th>
                  <th className="py-2 pr-3">Lv Tertinggi</th>
                  <th className="py-2 pr-3">XP / Rank</th>
                  <th className="py-2 pr-3">Skor</th>
                  <th className="py-2 pr-3">Respon</th>
                  <th className="py-2">Replay</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((row, idx) => (
                  <tr key={row.id} className="border-b border-[#00ff41]/10">
                    <td className="py-2 pr-3">{idx + 1}</td>
                    <td className="py-2 pr-3 font-semibold text-[#00ff41]">
                      <div className="flex items-center gap-1.5">
                        <span>{row.nickname}</span>
                        {row.verifiedReplay && (
                          <span title="Replay terverifikasi deterministik">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#00e5ff]" />
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#00ff41]/55">{row.mode} · {row.seed}</div>
                    </td>
                    <td className="py-2 pr-3">LV.{row.level}</td>
                    <td className="py-2 pr-3">
                      <div>{row.xp} XP</div>
                      <div className="text-[10px] text-[#00e5ff]">{row.rank}</div>
                    </td>
                    <td className="py-2 pr-3 font-bold text-[#ffb000]">{row.score}</td>
                    <td className="py-2 pr-3">{row.avgResponseSec}s/cmd</td>
                    <td className="py-2">
                      <button
                        type="button"
                        onClick={() => onWatchReplay(onlineEntryToReplayRecord(row))}
                        className="inline-flex min-h-[32px] items-center gap-1 border border-[#ffb000]/65 px-2.5 py-1 text-[11px] font-semibold text-[#ffb000] hover:bg-[#ffb000]/15"
                      >
                        <Play className="h-3 w-3" />
                        <span>Tonton Replay</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="py-6 text-center text-[#00ff41]/60">
              {firebaseOk
                ? 'Belum ada skor online di kategori ini. Selesaikan level untuk mencatat rekormu!'
                : 'Tidak ada data online.'}
            </div>
          )}
        </div>
      </div>

      {/* Local Offline Fallback Table */}
      <div className="border border-[#00ff41]/25 bg-black/85 p-4 text-xs">
        <div className="mb-2 font-bold text-[#00ff41]">RIWAYAT SKOR LOKAL (FALLBACK OFFLINE)</div>
        {progress.leaderboard.length === 0 ? (
          <div className="py-4 text-[#00ff41]/55">
            Belum ada catatan operasi lokal.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[#00ff41]/25 text-[#00e5ff]">
                  <th className="py-1.5 pr-3">#</th>
                  <th className="py-1.5 pr-3">Mode</th>
                  <th className="py-1.5 pr-3">Level</th>
                  <th className="py-1.5 pr-3">Skor</th>
                  <th className="py-1.5 pr-3">Bintang</th>
                  <th className="py-1.5">Seed</th>
                </tr>
              </thead>
              <tbody>
                {progress.leaderboard.slice(0, 10).map((row, idx) => (
                  <tr key={row.id} className="border-b border-[#00ff41]/10">
                    <td className="py-1.5 pr-3">{idx + 1}</td>
                    <td className="py-1.5 pr-3 text-[#00e5ff]">{row.mode}</td>
                    <td className="py-1.5 pr-3">LV.{row.levelReached}</td>
                    <td className="py-1.5 pr-3 font-semibold text-[#ffb000]">{row.score}</td>
                    <td className="py-1.5 pr-3 text-[#ffb000]">
                      {'★'.repeat(row.stars)}{'☆'.repeat(3 - row.stars)}
                    </td>
                    <td className="py-1.5 text-[#00ff41]/60">{row.seed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
