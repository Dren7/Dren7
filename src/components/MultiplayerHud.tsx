import { FormEvent, useState } from 'react';
import { Bot, MessageSquare, Send, Swords, Users, Zap } from 'lucide-react';
import { HACKER_ATTACK_CATALOG, HackerAttackSpec } from '../engine/multiplayer';
import {
  MultiplayerRoom,
  RoomChatMessage,
  RoomPlayer,
  RoomRole,
} from '../types/oran';

interface MultiplayerHudProps {
  room: MultiplayerRoom;
  players: RoomPlayer[];
  myUid: string;
  myRole: RoomRole;
  hackerEnergy: number;
  chatMsgs: RoomChatMessage[];
  onTriggerHackerAttack: (spec: HackerAttackSpec) => void;
  onSendChat: (text: string) => void;
}

export function MultiplayerHud({
  room,
  players,
  myUid,
  myRole,
  hackerEnergy,
  chatMsgs,
  onTriggerHackerAttack,
  onSendChat,
}: MultiplayerHudProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');

  const handleChat = (e: FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim());
    setChatText('');
  };

  return (
    <div className="border-b border-[#00e5ff]/45 bg-[#02090c] px-3 py-1.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-bold text-[#00e5ff]">
            <Users className="h-3.5 w-3.5" />
            <span>
              MP [{room.roomCode}] {room.mode} ({myRole})
            </span>
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {players.map((p) => (
              <span
                key={p.uid}
                className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] tabular-nums ${
                  p.uid === myUid
                    ? 'border-[#00ff41]/70 bg-[#00ff41]/10 text-[#00ff41]'
                    : p.botControlled
                    ? 'border-[#ffb000]/65 bg-[#ffb000]/10 text-[#ffb000]'
                    : p.online
                    ? 'border-[#00e5ff]/50 text-[#00e5ff]'
                    : 'border-[#ff0033]/50 text-[#ff0033]'
                }`}
              >
                {p.botControlled && <Bot className="h-3 w-3" />}
                <span>{p.nickname}</span>
                <span className="opacity-75">[{p.role}]</span>
                {room.mode === 'RACE' && <span>{p.progressPct}%</span>}
                {p.botControlled && <span className="font-bold">BOT</span>}
              </span>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setChatOpen((o) => !o)}
          className="inline-flex min-h-[30px] items-center gap-1 border border-[#00e5ff]/50 px-2.5 py-0.5 text-[11px] text-[#00e5ff] hover:bg-[#00e5ff]/15"
        >
          <MessageSquare className="h-3 w-3" />
          <span>Chat ({chatMsgs.length})</span>
        </button>
      </div>

      {/* Red vs Blue Hacker Attack Deck */}
      {room.mode === 'RED_VS_BLUE' && myRole === 'HACKER' && (
        <div className="mt-2 border-t border-[#ff0033]/40 pt-2">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#ff0033]">
              <Swords className="h-3.5 w-3.5" />
              <span>RED TEAM ATTACK CONSOLE — LANCARKAN SERANGAN KE SERVER ADMIN</span>
            </span>
            <span className="inline-flex items-center gap-1 font-bold text-[#ffb000] tabular-nums">
              <Zap className="h-3.5 w-3.5" />
              <span>ENERGI HACKER: {Math.floor(hackerEnergy)} / 100</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HACKER_ATTACK_CATALOG.map((atk) => {
              const affordable = hackerEnergy >= atk.cost;
              return (
                <button
                  key={atk.id}
                  type="button"
                  disabled={!affordable}
                  onClick={() => onTriggerHackerAttack(atk)}
                  title={atk.description}
                  className={`min-h-[34px] border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    affordable
                      ? 'border-[#ff0033] bg-[#ff0033]/15 text-[#ff0033] hover:bg-[#ff0033]/30'
                      : 'border-[#ff0033]/25 text-[#ff0033]/40 cursor-not-allowed'
                  }`}
                >
                  {atk.label} ({atk.cost}E)
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible In-Match Terminal Chat */}
      {chatOpen && (
        <div className="mt-2 border-t border-[#00e5ff]/30 pt-2 space-y-1.5">
          <div className="max-h-24 overflow-y-auto space-y-0.5 text-[11px]">
            {chatMsgs.slice(-12).map((m) => (
              <div key={m.id}>
                <span className="font-bold text-[#00e5ff]">{m.nickname}: </span>
                <span className="text-[#00ff41]">{m.text}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleChat} className="flex gap-1.5">
            <input
              type="text"
              maxLength={160}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Kirim pesan taktis..."
              className="min-h-[32px] flex-1 border border-[#00e5ff]/45 bg-black px-2 py-0.5 text-xs text-[#00ff41] outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[32px] items-center border border-[#00e5ff] bg-[#00e5ff]/15 px-2.5 text-[#00e5ff]"
            >
              <Send className="h-3 w-3" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
