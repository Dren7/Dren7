import { FormEvent, useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Bot,
  Copy,
  Globe,
  Lock,
  MessageSquare,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Swords,
  Users,
  Zap,
} from 'lucide-react';
import {
  getFirebaseAuth,
  isFirebaseConfigured,
} from '../engine/firebaseClient';
import {
  createMultiplayerRoom,
  fetchPublicRooms,
  joinMultiplayerRoom,
  leaveMultiplayerRoom,
  loadActiveRoomCode,
  saveActiveRoomCode,
  sendRoomChatMessage,
  startMultiplayerMatch,
  subscribeRoom,
  subscribeRoomChat,
  subscribeRoomPlayers,
} from '../engine/multiplayer';
import {
  MultiplayerMode,
  MultiplayerRoom,
  PlayerProgress,
  RoomChatMessage,
  RoomPlayer,
} from '../types/oran';

interface MultiplayerLobbyProps {
  progress: PlayerProgress;
  initialRoomCode?: string | null;
  onBack: () => void;
  onRequireNickname: () => void;
  onStartMatch: (params: {
    room: MultiplayerRoom;
    players: RoomPlayer[];
    isOfflineBotMatch: boolean;
  }) => void;
}

export function MultiplayerLobby({
  progress,
  initialRoomCode,
  onBack,
  onRequireNickname,
  onStartMatch,
}: MultiplayerLobbyProps) {
  const [selectedMode, setSelectedMode] = useState<MultiplayerMode>('COOP');
  const [level, setLevel] = useState(Math.max(1, progress.highestCampaignLevel));
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState(initialRoomCode || '');
  const [publicRooms, setPublicRooms] = useState<MultiplayerRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const [activeRoom, setActiveRoom] = useState<MultiplayerRoom | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<RoomPlayer[]>([]);
  const [chatMsgs, setChatMsgs] = useState<RoomChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const firebaseOk = isFirebaseConfigured();
  const myUid = getFirebaseAuth()?.currentUser?.uid ?? '';
  const savedRoomCode = loadActiveRoomCode();
  const matchStartedRef = useState({ started: false })[0];

  const loadRooms = useCallback(async () => {
    if (!firebaseOk) return;
    setLoadingRooms(true);
    try {
      const list = await fetchPublicRooms();
      setPublicRooms(list);
    } catch {
      // ignore if not signed in yet
    } finally {
      setLoadingRooms(false);
    }
  }, [firebaseOk]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  // Generate QR code whenever activeRoom changes
  useEffect(() => {
    if (!activeRoom) {
      setQrDataUrl(null);
      return;
    }
    const shareUrl = `${window.location.origin}/?room=${activeRoom.roomCode}`;
    QRCode.toDataURL(shareUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#00ff41', light: '#000000' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [activeRoom]);

  // Realtime subscriptions when inside a room
  useEffect(() => {
    if (!activeRoom) return;
    const code = activeRoom.roomCode;
    const unsubRoom = subscribeRoom(code, (room) => {
      if (!room) {
        setStatusMsg('Room ditutup oleh host.');
        setActiveRoom(null);
        saveActiveRoomCode(null);
        return;
      }
      setActiveRoom(room);
    });
    const unsubPlayers = subscribeRoomPlayers(code, setRoomPlayers);
    const unsubChat = subscribeRoomChat(code, setChatMsgs);

    return () => {
      unsubRoom();
      unsubPlayers();
      unsubChat();
    };
  }, [activeRoom?.roomCode]);

  // Auto-enter match when room status flips to PLAYING
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'PLAYING' || matchStartedRef.started) return;
    matchStartedRef.started = true;
    onStartMatch({
      room: activeRoom,
      players: roomPlayers,
      isOfflineBotMatch: false,
    });
  }, [activeRoom, roomPlayers, onStartMatch, matchStartedRef]);

  const ensureNickname = (): boolean => {
    if (!progress.nickname || progress.nickname.trim().length < 2) {
      onRequireNickname();
      return false;
    }
    return true;
  };

  const handleCreateRoom = async () => {
    if (!ensureNickname()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const room = await createMultiplayerRoom({
        nickname: progress.nickname,
        mode: selectedMode,
        level,
        isPublic,
      });
      matchStartedRef.started = false;
      setActiveRoom(room);
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal membuat room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (code: string) => {
    if (!ensureNickname()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const room = await joinMultiplayerRoom(code, progress.nickname);
      matchStartedRef.started = false;
      setActiveRoom(room);
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal bergabung ke room.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartOfflineBotRoom = () => {
    const nick = progress.nickname || 'LocalAdmin';
    const localCode = 'BOT01';
    const localRoom: MultiplayerRoom = {
      roomCode: localCode,
      hostUid: 'local-user',
      hostNickname: nick,
      mode: selectedMode,
      status: 'PLAYING',
      level,
      seed: `BOT-${selectedMode}-${Date.now().toString(36).toUpperCase()}`,
      isPublic: false,
      maxPlayers: selectedMode === 'RED_VS_BLUE' ? 2 : 3,
      playerCount: selectedMode === 'RED_VS_BLUE' ? 2 : 3,
      winnerUid: '',
      winnerNickname: '',
      startedAtMs: Date.now(),
    };
    const botPlayers: RoomPlayer[] =
      selectedMode === 'COOP'
        ? [
            {
              uid: 'local-user',
              nickname: nick,
              role: 'CORE',
              online: true,
              botControlled: false,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
            {
              uid: 'bot-ran',
              nickname: 'AI-Sentinel-RAN',
              role: 'RAN',
              online: false,
              botControlled: true,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
            {
              uid: 'bot-ric',
              nickname: 'AI-Guardian-RIC',
              role: 'RIC',
              online: false,
              botControlled: true,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
          ]
        : selectedMode === 'RACE'
        ? [
            {
              uid: 'local-user',
              nickname: nick,
              role: 'RACER',
              online: true,
              botControlled: false,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
            {
              uid: 'bot-racer',
              nickname: 'ZeroDay-Bot',
              role: 'RACER',
              online: false,
              botControlled: true,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
          ]
        : [
            {
              uid: 'local-user',
              nickname: nick,
              role: 'ADMIN',
              online: true,
              botControlled: false,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
            {
              uid: 'bot-hacker',
              nickname: 'APT-Phantom-Bot',
              role: 'HACKER',
              online: false,
              botControlled: true,
              progressPct: 0,
              finishedSec: 0,
              score: 0,
              lastSeenMs: Date.now(),
            },
          ];

    onStartMatch({
      room: localRoom,
      players: botPlayers,
      isOfflineBotMatch: true,
    });
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !myUid || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    await sendRoomChatMessage(activeRoom.roomCode, myUid, progress.nickname || 'Admin', text);
  };

  if (activeRoom) {
    const isHost = activeRoom.hostUid === myUid;
    const shareUrl = `${window.location.origin}/?room=${activeRoom.roomCode}`;

    return (
      <div className="relative z-10 mx-auto max-w-5xl p-4 sm:p-6 text-xs text-[#00ff41]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff41]/35 pb-3">
          <button
            type="button"
            onClick={async () => {
              if (myUid) await leaveMultiplayerRoom(activeRoom.roomCode, myUid);
              setActiveRoom(null);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#ff0033]/60 px-3 py-1 text-[#ff0033] hover:bg-[#ff0033]/15"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Keluar Room</span>
          </button>

          <div className="font-bold text-[#00e5ff] text-sm">
            ROOM {activeRoom.roomCode} · {activeRoom.mode} · LV.{activeRoom.level}
          </div>

          <div className="text-[11px] text-[#ffb000]">
            Seed: {activeRoom.seed}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Room Code + QR + Controls */}
          <div className="border border-[#00ff41]/40 bg-black/90 p-4 space-y-3">
            <div className="flex items-center gap-2 font-bold text-[#00e5ff]">
              <QrCode className="h-4 w-4" />
              <span>UNDANG TEMAN (KODE & QR)</span>
            </div>

            <div className="border border-[#00ff41]/35 bg-[#030904] p-3 text-center">
              <div className="text-[11px] text-[#00ff41]/65">KODE ROOM</div>
              <div className="mt-1 text-2xl font-bold tracking-[0.25em] text-[#ffb000] select-all">
                {activeRoom.roomCode}
              </div>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR Code Room ${activeRoom.roomCode}`}
                  className="mx-auto mt-3 h-36 w-36 border border-[#00ff41]/40"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(shareUrl);
                  setStatusMsg(`Link room ${activeRoom.roomCode} disalin!`);
                }}
                className="mt-3 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 border border-[#00e5ff]/60 px-3 py-1 text-[#00e5ff] hover:bg-[#00e5ff]/15"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Salin Link Room</span>
              </button>
            </div>

            {isHost ? (
              <button
                type="button"
                onClick={() => void startMultiplayerMatch(activeRoom.roomCode, activeRoom.mode, activeRoom.level)}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 border border-[#00ff41] bg-[#00ff41]/20 px-4 py-2 font-bold text-[#00ff41] hover:bg-[#00ff41]/30"
              >
                <Play className="h-4 w-4" />
                <span>MULAI OPERASI ({roomPlayers.length}/{activeRoom.maxPlayers})</span>
              </button>
            ) : (
              <div className="border border-[#ffb000]/45 bg-[#ffb000]/10 p-3 text-center text-[#ffb000]">
                Menunggu Host ({activeRoom.hostNickname}) memulai operasi...
              </div>
            )}
            {statusMsg && <div className="text-[11px] text-[#00e5ff]">{statusMsg}</div>}
          </div>

          {/* Players & Roles */}
          <div className="border border-[#00ff41]/40 bg-black/90 p-4 space-y-3">
            <div className="flex items-center gap-2 font-bold text-[#00ff41]">
              <Users className="h-4 w-4" />
              <span>OPERATOR DI ROOM ({roomPlayers.length}/{activeRoom.maxPlayers})</span>
            </div>

            <div className="space-y-2">
              {roomPlayers.map((p) => (
                <div
                  key={p.uid}
                  className="flex items-center justify-between border border-[#00ff41]/25 bg-[#020803] px-3 py-2"
                >
                  <div>
                    <div className="font-bold text-[#00ff41]">
                      {p.nickname}{' '}
                      {p.uid === activeRoom.hostUid && (
                        <span className="text-[10px] text-[#ffb000]">[HOST]</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#00e5ff]">Peran: {p.role}</div>
                  </div>
                  <span
                    className={`text-[10px] font-bold ${
                      p.online ? 'text-[#00ff41]' : 'text-[#ff0033]'
                    }`}
                  >
                    {p.online ? '● ONLINE' : '○ OFFLINE'}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-[#00ff41]/20 pt-2 text-[11px] text-[#00ff41]/70 leading-relaxed">
              {activeRoom.mode === 'COOP' &&
                'Co-op Defense: 2-4 admin menjaga satu server bersama dengan pembagian peran Core/RAN/RIC/UE dan timer 10:00.'}
              {activeRoom.mode === 'RACE' &&
                'Race Mode: Semua operator mendapat seed & insiden identik. Yang tercepat menetralkan seluruh serangan menang.'}
              {activeRoom.mode === 'RED_VS_BLUE' &&
                'Red vs Blue: Hacker memicu serangan menggunakan energi; Admin bertahan & menetralkan insiden.'}
            </div>
          </div>

          {/* Terminal Chat */}
          <div className="flex flex-col border border-[#00ff41]/40 bg-black/90 p-4">
            <div className="flex items-center gap-2 border-b border-[#00ff41]/25 pb-2 font-bold text-[#00e5ff]">
              <MessageSquare className="h-4 w-4" />
              <span>TERMINAL CHAT ROOM</span>
            </div>
            <div className="my-2 h-60 flex-1 space-y-1.5 overflow-y-auto border border-[#00ff41]/20 bg-[#020703] p-2">
              {chatMsgs.length === 0 ? (
                <div className="text-[#00ff41]/45">Belum ada pesan. Koordinasikan peran tim di sini...</div>
              ) : (
                chatMsgs.map((m) => (
                  <div key={m.id} className="leading-snug">
                    <span className="font-bold text-[#00e5ff]">{m.nickname}: </span>
                    <span className="text-[#00ff41]">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleSendChat} className="flex gap-1.5">
              <input
                type="text"
                maxLength={160}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ketik pesan..."
                className="min-h-[38px] flex-1 border border-[#00ff41]/45 bg-black px-2.5 py-1 text-xs text-[#00ff41] outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[38px] items-center justify-center border border-[#00ff41] bg-[#00ff41]/15 px-3 text-[#00ff41] hover:bg-[#00ff41]/25"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-10 mx-auto max-w-6xl p-4 sm:p-6 text-xs text-[#00ff41]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#00ff41]/35 pb-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#00ff41]/45 px-3 py-1 hover:bg-[#00ff41]/15"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Menu</span>
        </button>

        <div className="flex items-center gap-2 text-sm font-bold text-[#00e5ff]">
          <Radio className="h-4 w-4" />
          <span>MULTIPLAYER NOC ARENA (CO-OP / RACE / RED VS BLUE)</span>
        </div>

        <div className="text-[11px] text-[#ffb000]">
          Operator: {progress.nickname || 'Belum diset'}
        </div>
      </header>

      {savedRoomCode && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-[#ffb000] bg-[#ffb000]/10 p-3">
          <span>
            Terdeteksi sesi room sebelumnya (<strong className="text-[#ffb000]">{savedRoomCode}</strong>). Terputus?
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleJoinRoom(savedRoomCode)}
              className="min-h-[36px] border border-[#ffb000] bg-[#ffb000]/20 px-3 py-1 font-bold text-[#ffb000] hover:bg-[#ffb000]/30"
            >
              Rejoin Room {savedRoomCode}
            </button>
            <button
              type="button"
              onClick={() => saveActiveRoomCode(null)}
              className="min-h-[36px] border border-[#00ff41]/35 px-2.5 py-1 text-[#00ff41]/70"
            >
              Abaikan
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="mt-4 border border-[#ff0033] bg-[#ff0033]/10 p-3 text-[#ff0033]">
          {statusMsg}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Create Room */}
        <div className="border border-[#00ff41]/45 bg-black/90 p-4 space-y-4 lg:col-span-5">
          <div className="font-bold text-[#00ff41] text-sm">BUAT ROOM BARU</div>

          <div className="grid grid-cols-1 gap-2">
            {(
              [
                ['COOP', 'Co-op Defense (2-4 Admin)', 'Jaga 1 server bersama (Core/RAN/RIC/UE) + timer 10:00.', Shield],
                ['RACE', 'Race Mode (Seed Identik)', 'Semua dapat insiden identik. Tercepat menang!', Zap],
                ['RED_VS_BLUE', 'Red vs Blue (Hacker vs Admin)', '1 Hacker serang dengan energi, 1 Admin bertahan.', Swords],
              ] as const
            ).map(([m, title, desc, Icon]) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMode(m)}
                className={`border p-3 text-left transition-colors ${
                  selectedMode === m
                    ? 'border-[#00e5ff] bg-[#00e5ff]/15 text-[#00e5ff]'
                    : 'border-[#00ff41]/25 text-[#00ff41]/80 hover:border-[#00ff41]/55'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <Icon className="h-4 w-4" />
                  <span>{title}</span>
                </div>
                <div className="mt-1 text-[11px] opacity-80">{desc}</div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between border border-[#00ff41]/25 px-3 py-2">
            <span>Tingkat Kesulitan (Level):</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLevel((l) => Math.max(1, l - 1))}
                className="min-h-[32px] border border-[#00ff41]/40 px-2.5"
              >
                -
              </button>
              <span className="min-w-[3rem] text-center font-bold text-[#ffb000] tabular-nums">
                LV.{level}
              </span>
              <button
                type="button"
                onClick={() => setLevel((l) => Math.min(120, l + 1))}
                className="min-h-[32px] border border-[#00ff41]/40 px-2.5"
              >
                +
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPublic((p) => !p)}
            className="flex min-h-[38px] w-full items-center justify-between border border-[#00ff41]/25 px-3 py-2 text-[11px]"
          >
            <span className="flex items-center gap-1.5">
              {isPublic ? <Globe className="h-3.5 w-3.5 text-[#00e5ff]" /> : <Lock className="h-3.5 w-3.5 text-[#ffb000]" />}
              <span>Visibilitas Room</span>
            </span>
            <span className="font-bold text-[#00e5ff]">
              {isPublic ? 'TERBUKA (PUBLIK)' : 'PRIVAT (KODE SAJA)'}
            </span>
          </button>

          <div className="space-y-2">
            <button
              type="button"
              disabled={busy || !firebaseOk}
              onClick={() => void handleCreateRoom()}
              className="min-h-[44px] w-full border border-[#00ff41] bg-[#00ff41]/20 px-4 py-2 font-bold text-[#00ff41] hover:bg-[#00ff41]/30 disabled:opacity-50"
            >
              {busy ? 'Membuat Room...' : 'Buat Room Online (+ Kode & QR)'}
            </button>

            <button
              type="button"
              onClick={handleStartOfflineBotRoom}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 border border-[#ffb000] bg-[#ffb000]/10 px-4 py-2 font-bold text-[#ffb000] hover:bg-[#ffb000]/20"
            >
              <Bot className="h-4 w-4" />
              <span>Latihan Dengan AI Bot (Offline Fallback)</span>
            </button>
          </div>
        </div>

        {/* Join by Code + Public Rooms */}
        <div className="space-y-4 lg:col-span-7">
          <div className="border border-[#00e5ff]/45 bg-black/90 p-4 space-y-3">
            <div className="font-bold text-[#00e5ff] text-sm">MASUK ROOM DENGAN KODE</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleJoinRoom(joinCode);
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="KODE 4-6 KARAKTER (mis. OR4N7)"
                className="min-h-[42px] flex-1 border border-[#00e5ff]/55 bg-[#02080a] px-3 py-2 text-sm font-bold tracking-widest text-[#00ff41] uppercase outline-none"
              />
              <button
                type="submit"
                disabled={busy || !firebaseOk}
                className="min-h-[42px] border border-[#00e5ff] bg-[#00e5ff]/20 px-5 py-2 font-bold text-[#00e5ff] hover:bg-[#00e5ff]/30 disabled:opacity-50"
              >
                Gabung Room
              </button>
            </form>
          </div>

          <div className="border border-[#00ff41]/35 bg-black/90 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-bold text-[#00ff41]">DAFTAR ROOM TERBUKA</span>
              <button
                type="button"
                onClick={() => void loadRooms()}
                disabled={loadingRooms || !firebaseOk}
                className="inline-flex min-h-[34px] items-center gap-1 border border-[#00ff41]/40 px-2.5 py-1 text-[11px] hover:bg-[#00ff41]/15"
              >
                <RefreshCw className={`h-3 w-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {!firebaseOk ? (
              <div className="py-6 text-center text-[#ffb000]">
                Firebase offline — gunakan tombol "Latihan Dengan AI Bot" di sebelah kiri.
              </div>
            ) : publicRooms.length === 0 ? (
              <div className="py-6 text-center text-[#00ff41]/55">
                Belum ada room publik aktif. Buat room baru dan bagikan QR code ke temanmu!
              </div>
            ) : (
              <div className="space-y-2">
                {publicRooms.map((r) => (
                  <div
                    key={r.roomCode}
                    className="flex flex-wrap items-center justify-between gap-2 border border-[#00ff41]/25 bg-[#020803] px-3 py-2"
                  >
                    <div>
                      <div className="font-bold text-[#00e5ff]">
                        [{r.roomCode}] {r.mode} · LV.{r.level}
                      </div>
                      <div className="text-[11px] text-[#00ff41]/70">
                        Host: {r.hostNickname} · {r.playerCount}/{r.maxPlayers} pemain · {r.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleJoinRoom(r.roomCode)}
                      className="min-h-[36px] border border-[#00ff41] bg-[#00ff41]/15 px-3 py-1 font-bold text-[#00ff41] hover:bg-[#00ff41]/25"
                    >
                      Masuk
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
