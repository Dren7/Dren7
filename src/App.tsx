import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ghost } from 'lucide-react';
import { BootSequence } from './components/BootSequence';
import { EscalationBanner } from './components/EscalationBanner';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary';
import { LogStreamPanel } from './components/LogStreamPanel';
import { MainMenu } from './components/MainMenu';
import { MatrixRain } from './components/MatrixRain';
import { MentorModal } from './components/MentorModal';
import { MetricsPanel } from './components/MetricsPanel';
import { MissionPanel } from './components/MissionPanel';
import { MultiplayerHud } from './components/MultiplayerHud';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { NicknameModal } from './components/NicknameModal';
import { OutcomeModal } from './components/OutcomeModal';
import { ReplayPlayer } from './components/ReplayPlayer';
import { linesToEntries, TerminalEntry, TerminalPane } from './components/TerminalPane';
import { TopHudBar } from './components/TopHudBar';
import { TopologyPanel } from './components/TopologyPanel';
import { VideoExportModal } from './components/VideoExportModal';
import {
  ensureSignedIn,
  getFirebaseAuth,
  isFirebaseConfigured,
  signInWithGoogle,
} from './engine/firebaseClient';
import { generateLevelScenario } from './engine/generator';
import {
  applyHackerAttackToSimState,
  claimMultiplayerOutcome,
  computeBotTakeoverCommand,
  HACKER_ATTACK_CATALOG,
  HackerAttackSpec,
  leaveMultiplayerRoom,
  pushRoomEvent,
  saveActiveRoomCode,
  sendRoomChatMessage,
  sendRoomPlayerHeartbeat,
  setPlayerBotTakeover,
  subscribeRoom,
  subscribeRoomChat,
  subscribeRoomEvents,
  subscribeRoomPlayers,
} from './engine/multiplayer';
import {
  submitOnlineLeaderboardEntry,
  syncPlayerProfileToCloud,
} from './engine/onlineLeaderboard';
import { getTodaySeedString } from './engine/prng';
import {
  addLeaderboardEntry,
  COMMAND_UNLOCKS,
  getDefaultProgress,
  getRankFromXp,
  getUnlockedCommands,
  getUnlockedXApps,
  loadProgress,
  saveProgress,
  XAPP_CATALOG,
} from './engine/progression';
import {
  analyzeReplayPostMortem,
  clearNonBlackBoxReplays,
  getBestReplayForLevel,
  reconstructReplayTimeline,
  saveReplayRecord,
} from './engine/replay';
import {
  appendLog,
  createSimulationState,
  tickSimulation,
} from './engine/simulator';
import { soundFx } from './engine/sound';
import { executeTerminalCommand } from './terminal/commands';
import { getAutocomplete } from './terminal/parser';
import {
  ComponentId,
  GameMode,
  GameScreen,
  LevelOutcome,
  MultiplayerRoom,
  PlayerProgress,
  ReplayEvent,
  ReplayRecord,
  RoomChatMessage,
  RoomPlayer,
  RoomRole,
  SimulationState,
} from './types/oran';

type MobilePane = 'TERM' | 'TOPO' | 'METRICS' | 'LOGS' | 'MISSION';

interface ActiveMpSession {
  room: MultiplayerRoom;
  players: RoomPlayer[];
  isOfflineBotMatch: boolean;
  myUid: string;
  myRole: RoomRole;
}

function calculateScore(state: SimulationState): number {
  const base =
    state.scenario.mode === 'SURVIVAL'
      ? Math.round(state.survivalWavesCleared * 450 + state.elapsedSec * 4)
      : 1000 + state.scenario.level * 250 + (state.scenario.isBoss ? 1200 : 0);
  const speedBonus =
    state.scenario.mode === 'SURVIVAL'
      ? 0
      : Math.max(0, Math.round((state.scenario.timeLimitSec - state.elapsedSec) * 4));
  const efficiencyBonus = Math.max(0, 350 - state.commandsExecuted * 12);
  const slaBonus = Math.round((state.metrics.slaHealth + state.metrics.serverIntegrity) * 3);
  const penalty = state.invalidCommands * 55 + state.hintsUsed * 120;
  return Math.max(100, base + speedBonus + efficiencyBonus + slaBonus - penalty);
}

function calculateStars(state: SimulationState): number {
  if (state.isFailed) return 0;
  if (
    state.metrics.slaHealth >= 70 &&
    state.metrics.serverIntegrity >= 65 &&
    state.hintsUsed === 0 &&
    state.invalidCommands <= 2
  ) {
    return 3;
  }
  if (state.metrics.slaHealth >= 40 && state.hintsUsed <= 1) {
    return 2;
  }
  return 1;
}

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('BOOT');
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [simState, setSimState] = useState<SimulationState | null>(null);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([]);
  const [terminalInput, setTerminalInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [mobilePane, setMobilePane] = useState<MobilePane>('TERM');
  const [outcome, setOutcome] = useState<LevelOutcome | null>(null);
  const [escalationWarningOpen, setEscalationWarningOpen] = useState(false);

  const [historyLatency, setHistoryLatency] = useState<number[]>([]);
  const [historyThroughput, setHistoryThroughput] = useState<number[]>([]);

  const [mentorOpen, setMentorOpen] = useState(false);
  const [mentorQuestion, setMentorQuestion] = useState<string | undefined>(undefined);
  const [aiNarrative, setAiNarrative] = useState<{ headline?: string; dispatchBrief?: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [glitchActive, setGlitchActive] = useState(false);

  // Replay, Video Export & Ghost Mode state
  const replayEventsRef = useRef<ReplayEvent[]>([]);
  const activeSkillRef = useRef<number>(1.0);
  const criticalLoggedRef = useRef(false);
  const [activeReplayToWatch, setActiveReplayToWatch] = useState<ReplayRecord | null>(null);
  const [lastSessionReplay, setLastSessionReplay] = useState<ReplayRecord | null>(null);
  const [ghostReplay, setGhostReplay] = useState<ReplayRecord | null>(null);
  const [videoReplayToExport, setVideoReplayToExport] = useState<ReplayRecord | null>(null);

  // Online Nickname & Multiplayer state
  const [nicknameModalOpen, setNicknameModalOpen] = useState(false);
  const [multiplayerLobbyOpen, setMultiplayerLobbyOpen] = useState(false);
  const [urlRoomCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('room');
    return code ? code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : null;
  });
  const [mpSession, setMpSession] = useState<ActiveMpSession | null>(null);
  const [mpChatMsgs, setMpChatMsgs] = useState<RoomChatMessage[]>([]);
  const [hackerEnergy, setHackerEnergy] = useState(65);
  const processedMpEventIdsRef = useRef<Set<string>>(new Set());
  const simStateRef = useRef<SimulationState | null>(null);
  simStateRef.current = simState;

  const lastGlitchRef = useRef(0);
  const outcomeRecordedRef = useRef(false);

  useEffect(() => {
    soundFx.setEnabled(progress.soundEnabled);
    saveProgress(progress);
  }, [progress]);

  // Quietly attempt anonymous auth on boot if Firebase is configured
  useEffect(() => {
    if (isFirebaseConfigured()) {
      void ensureSignedIn().then(() => {
        if (progress.nickname) {
          void syncPlayerProfileToCloud(progress).catch(() => {});
        }
      });
    }
  }, []);

  // Prompt nickname on first menu visit if empty
  useEffect(() => {
    if (screen === 'MENU' && !progress.nickname) {
      setNicknameModalOpen(true);
    }
    if (screen === 'MENU' && urlRoomCode && progress.nickname) {
      setMultiplayerLobbyOpen(true);
    }
  }, [screen, progress.nickname, urlRoomCode]);

  const ghostFrames = useMemo(() => {
    if (!ghostReplay) return null;
    return reconstructReplayTimeline(ghostReplay);
  }, [ghostReplay]);

  const unlockedCommands = useMemo(() => {
    if (mpSession) return getUnlockedCommands(999, 'SKIRMISH', 999);
    if (!simState) return getUnlockedCommands(progress.highestCampaignLevel, 'CAMPAIGN');
    return getUnlockedCommands(
      progress.highestCampaignLevel,
      simState.scenario.mode,
      simState.scenario.level
    );
  }, [mpSession, progress.highestCampaignLevel, simState]);

  const unlockedXApps = useMemo(() => {
    if (mpSession) return getUnlockedXApps(999, 'SKIRMISH', 999);
    if (!simState) return getUnlockedXApps(progress.highestCampaignLevel, 'CAMPAIGN');
    return getUnlockedXApps(
      progress.highestCampaignLevel,
      simState.scenario.mode,
      simState.scenario.level
    );
  }, [mpSession, progress.highestCampaignLevel, simState]);

  const triggerGlitch = useCallback(() => {
    setGlitchActive(true);
    soundFx.incidentAlert();
    window.setTimeout(() => setGlitchActive(false), 600);
  }, []);

  const pushReplayEvent = useCallback((ev: Omit<ReplayEvent, 'id'>) => {
    replayEventsRef.current.push({
      ...ev,
      id: `ev-${Date.now()}-${replayEventsRef.current.length}`,
    });
  }, []);

  const fetchOptionalAiNarrative = useCallback(async (state: SimulationState) => {
    setAiNarrative(null);
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/narrative', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: state.scenario.level,
          mode: state.scenario.mode,
          seed: state.scenario.seed,
          difficulty: state.scenario.difficultyFactor,
          incidents: state.scenario.incidents.map((i) => ({
            type: i.type,
            targetNode: i.targetNode,
            summary: i.description,
          })),
        }),
      });
      if (!res.ok) {
        setAiLoading(false);
        return;
      }
      const data = (await res.json()) as {
        headline?: string;
        dispatchBrief?: string;
        extraLogs?: string[];
      };
      if (data.headline || data.dispatchBrief) {
        setAiNarrative({ headline: data.headline, dispatchBrief: data.dispatchBrief });
      }
      if (Array.isArray(data.extraLogs) && data.extraLogs.length > 0) {
        setSimState((prev) => {
          if (!prev) return prev;
          const copy = { ...prev, logs: [...prev.logs] };
          data.extraLogs!.forEach((msg) => {
            appendLog(copy, 'ric_mgr', 'WARN', msg);
          });
          return copy;
        });
      }
    } catch {
      // Optional AI enrichment skipped if unavailable
    } finally {
      setAiLoading(false);
    }
  }, []);

  const startLevel = useCallback(
    (mode: GameMode, level = 1, activeGhost: ReplayRecord | null = null) => {
      setMpSession(null);
      setMultiplayerLobbyOpen(false);
      const effectiveSkill = activeGhost ? activeGhost.adaptiveSkill : progress.adaptiveSkill;
      activeSkillRef.current = effectiveSkill;
      const scenario = generateLevelScenario(
        level,
        mode,
        effectiveSkill,
        activeGhost?.seed
      );
      const initial = createSimulationState(scenario);
      outcomeRecordedRef.current = false;
      criticalLoggedRef.current = false;
      setOutcome(null);
      setActiveReplayToWatch(null);
      setLastSessionReplay(null);
      setGhostReplay(activeGhost);
      setSimState(initial);
      setHistoryLatency([initial.metrics.latencyMs]);
      setHistoryThroughput([initial.metrics.throughputMbps]);
      setTerminalInput('');
      setMobilePane('TERM');
      setHistoryCursor(-1);
      lastGlitchRef.current = initial.glitchTrigger;

      replayEventsRef.current = scenario.incidents.map((inc, idx) => ({
        id: `init-${idx}`,
        tSec: 0,
        type: 'ENEMY_ATTACK',
        markerColor: 'red',
        label: `Serangan Awal: ${inc.title} (${inc.targetNode})`,
        integrityAfter: 100,
        slaAfter: 100,
      }));

      soundFx.setIntensity(scenario.isBoss ? 1.35 : Math.min(1.4, 1 + (level - 1) * 0.005));

      const isNewTier = !progress.seenTierWarnings.includes(scenario.tier.id);
      if ((isNewTier || scenario.isBoss) && !activeGhost) {
        setEscalationWarningOpen(true);
        if (isNewTier) {
          setProgress((p) => ({
            ...p,
            seenTierWarnings: Array.from(new Set([...p.seenTierWarnings, scenario.tier.id])),
          }));
        }
      } else {
        setEscalationWarningOpen(false);
      }

      const bannerLines: TerminalEntry[] = [
        {
          id: 'b-1',
          kind: 'banner',
          text: `+---[ ${scenario.title} | TIER: ${scenario.tier.name.toUpperCase()} | SEED: ${scenario.seed} ]---+`,
          tone: scenario.isBoss ? 'red' : 'cyan',
        },
        {
          id: 'b-2',
          kind: 'banner',
          text: scenario.briefing,
          tone: 'normal',
        },
        ...(activeGhost
          ? [
              {
                id: 'b-ghost',
                kind: 'banner' as const,
                text: `[GHOST MODE AKTIF] Melawan rekor terbaikmu (Skor ${activeGhost.score}, Durasi ${Math.round(activeGhost.durationSec)}s).`,
                tone: 'cyan' as const,
              },
            ]
          : []),
        {
          id: 'b-3',
          kind: 'banner',
          text: `Ketik 'status' atau 'help' untuk memulai diagnosa.`,
          tone: 'dim',
        },
      ];
      setTerminalEntries(bannerLines);
      setScreen('PLAYING');
      soundFx.unlockAndPlay();
      triggerGlitch();
      void fetchOptionalAiNarrative(initial);
    },
    [fetchOptionalAiNarrative, progress.adaptiveSkill, progress.seenTierWarnings, triggerGlitch]
  );

  const handleStartMultiplayerMatch = useCallback(
    ({
      room,
      players,
      isOfflineBotMatch,
    }: {
      room: MultiplayerRoom;
      players: RoomPlayer[];
      isOfflineBotMatch: boolean;
    }) => {
      const myUid = isOfflineBotMatch
        ? 'local-user'
        : getFirebaseAuth()?.currentUser?.uid ?? 'local-user';
      const me = players.find((p) => p.uid === myUid);
      const myRole: RoomRole = me?.role ?? (room.mode === 'RACE' ? 'RACER' : 'CORE');

      activeSkillRef.current = 1.0;
      const scenario = generateLevelScenario(room.level, 'SKIRMISH', 1.0, room.seed);
      scenario.timeLimitSec = room.mode === 'RED_VS_BLUE' ? 240 : 600;

      const initial = createSimulationState(scenario);
      processedMpEventIdsRef.current = new Set();
      outcomeRecordedRef.current = false;
      criticalLoggedRef.current = false;
      setOutcome(null);
      setActiveReplayToWatch(null);
      setLastSessionReplay(null);
      setGhostReplay(null);
      setEscalationWarningOpen(false);
      setMultiplayerLobbyOpen(false);
      setHackerEnergy(65);
      setMpChatMsgs([]);
      setMpSession({
        room,
        players,
        isOfflineBotMatch,
        myUid,
        myRole,
      });

      setSimState(initial);
      setHistoryLatency([initial.metrics.latencyMs]);
      setHistoryThroughput([initial.metrics.throughputMbps]);
      setTerminalInput('');
      setMobilePane('TERM');
      setHistoryCursor(-1);
      lastGlitchRef.current = initial.glitchTrigger;

      replayEventsRef.current = scenario.incidents.map((inc, idx) => ({
        id: `mp-init-${idx}`,
        tSec: 0,
        type: 'ENEMY_ATTACK',
        markerColor: 'red',
        label: `Insiden Awal (${room.mode}): ${inc.title}`,
        integrityAfter: 100,
        slaAfter: 100,
      }));

      setTerminalEntries([
        {
          id: 'mp-b1',
          kind: 'banner',
          text: `+---[ MULTIPLAYER ${room.mode} | ROOM ${room.roomCode} | PERAN: ${myRole} | SEED: ${room.seed} ]---+`,
          tone: 'cyan',
        },
        {
          id: 'mp-b2',
          kind: 'banner',
          text:
            myRole === 'HACKER'
              ? 'Kamu adalah RED TEAM HACKER! Gunakan panel serangan di atas HUD untuk menumbangkan server Admin.'
              : room.mode === 'COOP'
              ? 'Co-op Defense aktif: perintah tim disinkronkan realtime ke satu server bersama.'
              : room.mode === 'RACE'
              ? 'Race Mode aktif: adu cepat menyelesaikan insiden dengan seed identik!'
              : 'Red vs Blue Defense: bertahan hingga waktu habis dan netralkan serangan Hacker!',
          tone: myRole === 'HACKER' ? 'red' : 'normal',
        },
      ]);

      setScreen('PLAYING');
      soundFx.unlockAndPlay();
      triggerGlitch();
    },
    [triggerGlitch]
  );

  // Simulation 1Hz tick
  useEffect(() => {
    if (
      screen !== 'PLAYING' ||
      !simState ||
      simState.isCompleted ||
      simState.isFailed ||
      escalationWarningOpen ||
      activeReplayToWatch
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setSimState((prev) => {
        if (!prev || prev.isCompleted || prev.isFailed) return prev;
        let updated = tickSimulation(prev, 1);

        // In Red vs Blue, surviving until timer expires grants Admin victory!
        if (
          mpSession?.room.mode === 'RED_VS_BLUE' &&
          updated.isFailed &&
          updated.failReason === 'TIMEOUT'
        ) {
          updated = {
            ...updated,
            isFailed: false,
            isCompleted: true,
            failReason: undefined,
          };
        }

        setHistoryLatency((h) => [...h.slice(-15), updated.metrics.latencyMs]);
        setHistoryThroughput((h) => [...h.slice(-15), updated.metrics.throughputMbps]);

        if (
          !criticalLoggedRef.current &&
          (updated.metrics.slaHealth < 40 || updated.metrics.serverIntegrity < 40)
        ) {
          criticalLoggedRef.current = true;
          pushReplayEvent({
            tSec: updated.elapsedSec,
            type: 'CRITICAL_POINT',
            markerColor: 'yellow',
            label: `Titik Kritis: SLA ${updated.metrics.slaHealth.toFixed(0)}% / Integrity ${updated.metrics.serverIntegrity.toFixed(0)}%`,
            slaAfter: updated.metrics.slaHealth,
            integrityAfter: updated.metrics.serverIntegrity,
          });
        }
        return updated;
      });

      if (mpSession?.myRole === 'HACKER') {
        setHackerEnergy((e) => Math.min(100, e + 7));
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [screen, simState, escalationWarningOpen, activeReplayToWatch, pushReplayEvent, mpSession]);

  // Online Multiplayer Realtime Subscriptions (room, players, events, chat)
  useEffect(() => {
    if (!mpSession || mpSession.isOfflineBotMatch || screen !== 'PLAYING') return;
    const code = mpSession.room.roomCode;

    const unsubRoom = subscribeRoom(code, (room) => {
      if (!room) return;
      setMpSession((prev) => (prev ? { ...prev, room } : prev));
      if (
        room.status === 'FINISHED' &&
        room.mode === 'RACE' &&
        room.winnerUid &&
        room.winnerUid !== mpSession.myUid
      ) {
        setSimState((prev) => {
          if (!prev || prev.isCompleted || prev.isFailed) return prev;
          return {
            ...prev,
            isFailed: true,
            failReason: 'TIMEOUT',
          };
        });
      }
    });

    const unsubPlayers = subscribeRoomPlayers(code, (players) => {
      setMpSession((prev) => (prev ? { ...prev, players } : prev));
    });

    const unsubChat = subscribeRoomChat(code, setMpChatMsgs);

    const unsubEvents = subscribeRoomEvents(code, (events) => {
      for (const ev of events) {
        if (processedMpEventIdsRef.current.has(ev.id)) continue;
        processedMpEventIdsRef.current.add(ev.id);

        if (ev.eventType === 'HACKER_ATTACK') {
          setSimState((prev) => {
            if (!prev || prev.isCompleted || prev.isFailed) return prev;
            return applyHackerAttackToSimState(prev, ev.attackType, ev.targetNode, ev.id);
          });
          pushReplayEvent({
            tSec: ev.tSec,
            type: 'ENEMY_ATTACK',
            markerColor: 'red',
            label: `[RED TEAM ${ev.nickname}] ${ev.attackType} -> ${ev.targetNode}`,
          });
          setTerminalEntries((prev) =>
            [
              ...prev,
              {
                id: `mp-atk-${ev.id}`,
                kind: 'banner' as const,
                text: `[ALERT RED TEAM] ${ev.nickname} meluncurkan ${ev.attackType} ke ${ev.targetNode}!`,
                tone: 'red' as const,
              },
            ].slice(-160)
          );
          triggerGlitch();
          continue;
        }

        if (
          (ev.eventType === 'COMMAND' || ev.eventType === 'BOT_ACTION') &&
          (mpSession.room.mode === 'COOP' || mpSession.room.mode === 'RED_VS_BLUE')
        ) {
          const curr = simStateRef.current;
          if (!curr || curr.isCompleted || curr.isFailed) continue;
          const res = executeTerminalCommand(
            ev.command,
            curr,
            getUnlockedCommands(999, 'SKIRMISH', 999),
            getUnlockedXApps(999, 'SKIRMISH', 999),
            []
          );
          setSimState(res.nextState);
          pushReplayEvent({
            tSec: res.nextState.elapsedSec,
            type: 'COMMAND',
            markerColor: res.ok ? 'green' : 'amber',
            label: `[${ev.nickname}] ${ev.command}`,
            command: ev.command,
            commandOk: res.ok,
            resolvedIncidents: res.resolvedIncidents,
            integrityAfter: res.nextState.metrics.serverIntegrity,
            slaAfter: res.nextState.metrics.slaHealth,
          });
          setTerminalEntries((prev) =>
            [
              ...prev,
              {
                id: `mp-cmd-${ev.id}`,
                kind: 'command' as const,
                text: `[${ev.nickname}${ev.eventType === 'BOT_ACTION' ? ' · BOT' : ''}]# ${ev.command}`,
                tone: ev.eventType === 'BOT_ACTION' ? ('amber' as const) : ('cyan' as const),
              },
              ...linesToEntries(res.lines),
            ].slice(-160)
          );
        }
      }
    });

    return () => {
      unsubRoom();
      unsubPlayers();
      unsubChat();
      unsubEvents();
    };
  }, [mpSession?.room.roomCode, mpSession?.isOfflineBotMatch, screen, pushReplayEvent, triggerGlitch]);

  // Multiplayer Heartbeat + Disconnect AI Bot Takeover (or Offline Bot Practice loop)
  useEffect(() => {
    if (!mpSession || screen !== 'PLAYING') return;

    const timer = window.setInterval(() => {
      const curr = simStateRef.current;
      if (!curr || curr.isCompleted || curr.isFailed) return;

      const totalInc = Math.max(1, curr.scenario.incidents.length);
      const solvedInc = curr.scenario.incidents.filter((i) => i.resolved).length;
      const progressPct = Math.round((solvedInc / totalInc) * 100);
      const estScore = calculateScore(curr);

      if (mpSession.isOfflineBotMatch) {
        // Offline Bot Simulation for Co-op, Race, and Red vs Blue
        if (mpSession.room.mode === 'COOP') {
          const botCmd = computeBotTakeoverCommand(curr, 'RAN');
          if (botCmd) {
            const res = executeTerminalCommand(
              botCmd,
              curr,
              getUnlockedCommands(999, 'SKIRMISH', 999),
              getUnlockedXApps(999, 'SKIRMISH', 999),
              []
            );
            setSimState(res.nextState);
            pushReplayEvent({
              tSec: res.nextState.elapsedSec,
              type: 'COMMAND',
              markerColor: res.ok ? 'green' : 'amber',
              label: `[AI-Bot] ${botCmd}`,
              command: botCmd,
              commandOk: res.ok,
            });
            setTerminalEntries((prev) =>
              [
                ...prev,
                {
                  id: `bot-c-${Date.now()}`,
                  kind: 'command' as const,
                  text: `[AI-Sentinel · BOT]# ${botCmd}`,
                  tone: 'amber' as const,
                },
                ...linesToEntries(res.lines),
              ].slice(-160)
            );
          }
        } else if (mpSession.room.mode === 'RACE') {
          setMpSession((prev) => {
            if (!prev) return prev;
            const updatedPlayers = prev.players.map((p) => {
              if (!p.botControlled) return { ...p, progressPct };
              const nextBotPct = Math.min(100, p.progressPct + 9);
              return { ...p, progressPct: nextBotPct };
            });
            const botWinner = updatedPlayers.find((p) => p.botControlled && p.progressPct >= 100);
            if (botWinner && !curr.isCompleted && !curr.isFailed) {
              setSimState((s) => (s ? { ...s, isFailed: true, failReason: 'TIMEOUT' } : s));
            }
            return { ...prev, players: updatedPlayers };
          });
        } else if (mpSession.room.mode === 'RED_VS_BLUE') {
          // Bot Hacker launches attack periodically
          if (Math.floor(curr.elapsedSec) % 12 === 0 || curr.elapsedSec < 12) {
            const atk =
              HACKER_ATTACK_CATALOG[
                Math.floor(curr.elapsedSec) % HACKER_ATTACK_CATALOG.length
              ];
            const evId = `bot-atk-${Date.now()}`;
            setSimState((s) =>
              s ? applyHackerAttackToSimState(s, atk.id, atk.defaultTarget, evId) : s
            );
            pushReplayEvent({
              tSec: curr.elapsedSec,
              type: 'ENEMY_ATTACK',
              markerColor: 'red',
              label: `[AI-Hacker] ${atk.label}`,
            });
            triggerGlitch();
          }
        }
        return;
      }

      // Online Heartbeat
      void sendRoomPlayerHeartbeat(mpSession.room.roomCode, mpSession.myUid, {
        progressPct,
        score: estScore,
      });

      // Host checks stale teammates/opponents -> Bot Takeover
      if (mpSession.room.hostUid === mpSession.myUid) {
        const now = Date.now();
        for (const p of mpSession.players) {
          if (p.uid === mpSession.myUid) continue;
          const stale = now - p.lastSeenMs > 14000;
          if (stale) {
            if (!p.botControlled) {
              void setPlayerBotTakeover(mpSession.room.roomCode, p.uid, true);
            }
            if (mpSession.room.mode === 'COOP' || p.role === 'ADMIN') {
              const botCmd = computeBotTakeoverCommand(curr, p.role);
              if (botCmd) {
                void pushRoomEvent(mpSession.room.roomCode, {
                  uid: p.uid,
                  nickname: p.nickname,
                  tSec: curr.elapsedSec,
                  eventType: 'BOT_ACTION',
                  command: botCmd,
                  attackType: '',
                  targetNode: '',
                });
              }
            } else if (mpSession.room.mode === 'RED_VS_BLUE' && p.role === 'HACKER') {
              const atk =
                HACKER_ATTACK_CATALOG[
                  Math.floor(curr.elapsedSec) % HACKER_ATTACK_CATALOG.length
                ];
              void pushRoomEvent(mpSession.room.roomCode, {
                uid: p.uid,
                nickname: `${p.nickname} (BOT)`,
                tSec: curr.elapsedSec,
                eventType: 'HACKER_ATTACK',
                command: '',
                attackType: atk.id,
                targetNode: atk.defaultTarget,
              });
            }
          }
        }
      }
    }, 6000);

    return () => window.clearInterval(timer);
  }, [mpSession, screen, pushReplayEvent, triggerGlitch]);

  // Glitch & record enemy wave/chaos events
  useEffect(() => {
    if (!simState) return;
    if (simState.glitchTrigger > lastGlitchRef.current) {
      lastGlitchRef.current = simState.glitchTrigger;
      triggerGlitch();
      if (simState.elapsedSec > 0 && !mpSession) {
        pushReplayEvent({
          tSec: simState.elapsedSec,
          type: 'ENEMY_ATTACK',
          markerColor: 'red',
          label:
            simState.activeDisruptions[0] ||
            `Serangan Musuh / Gelombang Baru (Integrity ${simState.metrics.serverIntegrity.toFixed(0)}%)`,
          integrityAfter: simState.metrics.serverIntegrity,
          slaAfter: simState.metrics.slaHealth,
        });
      }
    }
  }, [simState, triggerGlitch, pushReplayEvent, mpSession]);

  // Finalize outcome + save deterministic ReplayRecord + upload Online Leaderboard
  useEffect(() => {
    if (!simState || outcomeRecordedRef.current) return;
    if (!simState.isCompleted && !simState.isFailed) return;

    outcomeRecordedRef.current = true;

    // For Red vs Blue Hacker role, invert victory relative to server survival!
    const rawVictory = simState.isCompleted;
    const victory =
      mpSession?.myRole === 'HACKER' ? simState.isFailed : rawVictory;

    if (mpSession && !mpSession.isOfflineBotMatch && victory) {
      void claimMultiplayerOutcome(
        mpSession.room.roomCode,
        mpSession.myUid,
        progress.nickname || 'Admin'
      );
      saveActiveRoomCode(null);
    }

    const score = rawVictory
      ? calculateScore(simState)
      : simState.scenario.mode === 'SURVIVAL'
      ? Math.max(100, Math.round(simState.survivalWavesCleared * 400 + simState.elapsedSec * 3))
      : mpSession?.myRole === 'HACKER' && victory
      ? Math.max(800, Math.round(1800 + (simState.scenario.timeLimitSec - simState.elapsedSec) * 5))
      : 0;
    const stars = victory ? calculateStars(simState) || 2 : 0;
    const xpEarned = victory
      ? 120 + simState.scenario.level * 45 + stars * 40 + (simState.scenario.isBoss ? 250 : 0)
      : simState.scenario.mode === 'SURVIVAL'
      ? 60 + simState.survivalWavesCleared * 50
      : 25;

    pushReplayEvent({
      tSec: simState.elapsedSec,
      type: 'OUTCOME',
      markerColor: 'white',
      label: rawVictory ? 'MISSION COMPLETE' : `SERVER DOWN: DATA LOST (${simState.failReason ?? 'DEFEAT'})`,
      outcome: rawVictory ? 'VICTORY' : 'DEFEAT',
      integrityAfter: simState.metrics.serverIntegrity,
      slaAfter: simState.metrics.slaHealth,
    });

    const eventsSnapshot = [...replayEventsRef.current];
    const postMortem = analyzeReplayPostMortem(simState, eventsSnapshot, score, stars);
    const replayRecord: ReplayRecord = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      version: 1,
      createdAtIso: new Date().toISOString(),
      mode: simState.scenario.mode,
      level: simState.scenario.level,
      seed: simState.scenario.seed,
      adaptiveSkill: activeSkillRef.current,
      tierName: simState.scenario.tier.name,
      isBoss: simState.scenario.isBoss,
      victory: rawVictory,
      failReason: simState.failReason,
      durationSec: Math.max(1, simState.elapsedSec),
      timeLimitSec: simState.scenario.timeLimitSec,
      score,
      stars,
      events: eventsSnapshot,
      postMortem,
    };

    saveReplayRecord(replayRecord);
    setLastSessionReplay(replayRecord);

    const rankBefore = getRankFromXp(progress.xp);
    const newXp = progress.xp + xpEarned;
    const rankAfter = getRankFromXp(newXp);

    const prevHighest = progress.highestCampaignLevel;
    const nextHighest =
      victory && !mpSession && simState.scenario.mode === 'CAMPAIGN'
        ? Math.max(prevHighest, simState.scenario.level + 1)
        : prevHighest;

    const newlyUnlockedCommands =
      nextHighest > prevHighest
        ? COMMAND_UNLOCKS.filter((c) => c.unlockLevel === nextHighest).map((c) => c.command)
        : [];
    const newlyUnlockedXApps =
      nextHighest > prevHighest
        ? XAPP_CATALOG.filter((x) => x.unlockLevel === nextHighest).map((x) => x.name)
        : [];

    const nextAdaptive =
      !mpSession && victory
        ? Math.min(1.55, Number((progress.adaptiveSkill + (stars === 3 ? 0.06 : 0.02)).toFixed(2)))
        : !mpSession
        ? Math.max(0.75, Number((progress.adaptiveSkill - 0.07).toFixed(2)))
        : progress.adaptiveSkill;

    let updatedProgress: PlayerProgress = {
      ...progress,
      xp: newXp,
      highestCampaignLevel: nextHighest,
      totalIncidentsSolved:
        progress.totalIncidentsSolved +
        simState.scenario.incidents.filter((i) => i.resolved).length,
      adaptiveSkill: nextAdaptive,
      unlockedXApps: Array.from(new Set([...progress.unlockedXApps, ...newlyUnlockedXApps])),
      dailyCompletedDates:
        victory && !mpSession && simState.scenario.mode === 'DAILY'
          ? Array.from(new Set([...progress.dailyCompletedDates, getTodaySeedString()]))
          : progress.dailyCompletedDates,
    };

    if (score > 0 && !mpSession) {
      updatedProgress = addLeaderboardEntry(updatedProgress, {
        mode: simState.scenario.mode,
        levelReached: simState.scenario.level,
        score,
        stars,
        rank: rankAfter,
        seed: simState.scenario.seed,
      });
    }

    setProgress(updatedProgress);

    // Submit verified score + replay to online Firebase leaderboard asynchronously
    if (!mpSession && score > 0 && updatedProgress.nickname) {
      void submitOnlineLeaderboardEntry(replayRecord, updatedProgress, rankAfter).catch(() => {});
      void syncPlayerProfileToCloud(updatedProgress).catch(() => {});
    }

    if (victory) {
      soundFx.levelClear();
    } else {
      soundFx.commandErr();
    }

    setOutcome({
      victory,
      failReason: simState.failReason,
      level: simState.scenario.level,
      mode: simState.scenario.mode,
      tierName: simState.scenario.tier.name,
      isBoss: simState.scenario.isBoss,
      score,
      stars,
      xpEarned,
      elapsedSec: simState.elapsedSec,
      commandsExecuted: simState.commandsExecuted,
      invalidCommands: simState.invalidCommands,
      hintsUsed: simState.hintsUsed,
      slaRemaining: simState.metrics.slaHealth,
      integrityRemaining: simState.metrics.serverIntegrity,
      rankBefore,
      rankAfter,
      newlyUnlockedCommands,
      newlyUnlockedXApps,
    });
  }, [progress, simState, pushReplayEvent, mpSession]);

  const executeImmediateCommand = useCallback(
    (trimmed: string) => {
      if (!simState || simState.isCompleted || simState.isFailed) return;

      // Red-vs-Blue Hacker may only run passive recon commands in terminal
      if (mpSession?.myRole === 'HACKER') {
        const verb = trimmed.split(/\s+/)[0].toLowerCase();
        if (!['status', 'logs', 'ping', 'scenario', 'help', 'clear', 'ue'].includes(verb)) {
          setTerminalEntries((prev) =>
            [
              ...prev,
              {
                id: `hk-deny-${Date.now()}`,
                kind: 'output' as const,
                text: `[RED TEAM] Peran HACKER tidak diizinkan menjalankan perintah pemulihan '${verb}'. Gunakan panel serangan!`,
                tone: 'red' as const,
              },
            ].slice(-160)
          );
          soundFx.commandErr();
          return;
        }
      }

      const result = executeTerminalCommand(
        trimmed,
        simState,
        unlockedCommands,
        unlockedXApps,
        cmdHistory
      );

      setSimState(result.nextState);

      if (
        mpSession &&
        !mpSession.isOfflineBotMatch &&
        (mpSession.room.mode === 'COOP' || mpSession.room.mode === 'RED_VS_BLUE') &&
        mpSession.myRole !== 'HACKER'
      ) {
        const deterministicEvId = `cmd_${Date.now()}_${mpSession.myUid.slice(0, 6)}_${Math.random().toString(36).slice(2, 5)}`;
        processedMpEventIdsRef.current.add(deterministicEvId);
        void pushRoomEvent(mpSession.room.roomCode, {
          id: deterministicEvId,
          uid: mpSession.myUid,
          nickname: progress.nickname || 'Admin',
          tSec: result.nextState.elapsedSec,
          eventType: 'COMMAND',
          command: trimmed,
          attackType: '',
          targetNode: '',
        }).catch(() => {});
      }

      pushReplayEvent({
        tSec: result.nextState.elapsedSec,
        type: 'COMMAND',
        markerColor: result.ok ? 'green' : 'amber',
        label: `${result.ok ? 'OK' : 'ERR'}: ${trimmed}`,
        command: trimmed,
        commandOk: result.ok,
        resolvedIncidents: result.resolvedIncidents,
        integrityAfter: result.nextState.metrics.serverIntegrity,
        slaAfter: result.nextState.metrics.slaHealth,
      });

      if (result.chainedTriggered.length > 0) {
        pushReplayEvent({
          tSec: result.nextState.elapsedSec,
          type: 'CHAINED_SPAWN',
          markerColor: 'red',
          label: `Serangan Berantai: ${result.chainedTriggered.join(', ')}`,
          integrityAfter: result.nextState.metrics.serverIntegrity,
          slaAfter: result.nextState.metrics.slaHealth,
        });
      }

      if (result.ok) {
        soundFx.commandOk();
      } else {
        soundFx.commandErr();
      }

      if (result.clearTerminal) {
        setTerminalEntries([]);
        return;
      }

      const cmdEntry: TerminalEntry = {
        id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: 'command',
        text: `root@oran:~# ${trimmed}`,
        tone: 'cyan',
      };

      setTerminalEntries((prev) =>
        [...prev, cmdEntry, ...linesToEntries(result.lines)].slice(-160)
      );

      if (result.openMentorWithQuestion) {
        setMentorQuestion(result.openMentorWithQuestion);
        setMentorOpen(true);
      }
    },
    [cmdHistory, mpSession, progress.nickname, pushReplayEvent, simState, unlockedCommands, unlockedXApps]
  );

  const handleRunCommand = useCallback(
    (rawCmd: string) => {
      if (!simState || simState.isCompleted || simState.isFailed) return;
      const trimmed = rawCmd.trim();
      if (!trimmed) return;

      setCmdHistory((prev) => [...prev.slice(-40), trimmed]);
      setHistoryCursor(-1);
      setTerminalInput('');

      if (simState.terminalLagMs > 0) {
        const lag = simState.terminalLagMs;
        window.setTimeout(() => {
          executeImmediateCommand(trimmed);
        }, lag);
      } else {
        executeImmediateCommand(trimmed);
      }
    },
    [executeImmediateCommand, simState]
  );

  const handleTriggerHackerAttack = useCallback(
    (spec: HackerAttackSpec) => {
      if (!mpSession || mpSession.myRole !== 'HACKER' || !simState) return;
      if (hackerEnergy < spec.cost) return;

      setHackerEnergy((e) => Math.max(0, e - spec.cost));
      const evId = `atk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

      if (mpSession.isOfflineBotMatch) {
        setSimState((prev) =>
          prev ? applyHackerAttackToSimState(prev, spec.id, spec.defaultTarget, evId) : prev
        );
        pushReplayEvent({
          tSec: simState.elapsedSec,
          type: 'ENEMY_ATTACK',
          markerColor: 'red',
          label: `[RED TEAM] ${spec.label} -> ${spec.defaultTarget}`,
        });
      } else {
        void pushRoomEvent(mpSession.room.roomCode, {
          id: evId,
          uid: mpSession.myUid,
          nickname: progress.nickname || 'Hacker',
          tSec: simState.elapsedSec,
          eventType: 'HACKER_ATTACK',
          command: '',
          attackType: spec.id,
          targetNode: spec.defaultTarget,
        }).catch(() => {});
      }
    },
    [hackerEnergy, mpSession, progress.nickname, pushReplayEvent, simState]
  );

  const handleTabComplete = useCallback((): string[] => {
    if (!simState) return [];
    const res = getAutocomplete(terminalInput, simState, unlockedCommands, unlockedXApps);
    setTerminalInput(res.completed);
    return res.candidates;
  }, [simState, terminalInput, unlockedCommands, unlockedXApps]);

  const handleHistoryPrev = useCallback(() => {
    if (cmdHistory.length === 0) return;
    const nextIdx =
      historyCursor === -1 ? cmdHistory.length - 1 : Math.max(0, historyCursor - 1);
    setHistoryCursor(nextIdx);
    setTerminalInput(cmdHistory[nextIdx]);
  }, [cmdHistory, historyCursor]);

  const handleHistoryNext = useCallback(() => {
    if (cmdHistory.length === 0 || historyCursor === -1) return;
    if (historyCursor >= cmdHistory.length - 1) {
      setHistoryCursor(-1);
      setTerminalInput('');
    } else {
      const nextIdx = historyCursor + 1;
      setHistoryCursor(nextIdx);
      setTerminalInput(cmdHistory[nextIdx]);
    }
  }, [cmdHistory, historyCursor]);

  const handleInspectNode = useCallback(
    (nodeId: ComponentId) => {
      setMobilePane('TERM');
      handleRunCommand(`logs ${nodeId}`);
    },
    [handleRunCommand]
  );

  const liveScoreEstimate = useMemo(() => {
    if (!simState) return 0;
    return calculateScore(simState);
  }, [simState]);

  const currentRank = getRankFromXp(progress.xp);
  const activeTier = simState?.scenario.tier;

  // Ghost live comparison snapshot at simState.elapsedSec
  const ghostStatusNow = useMemo(() => {
    if (!ghostReplay || !ghostFrames || !simState) return null;
    const t = Math.min(ghostFrames.length - 1, Math.floor(simState.elapsedSec));
    const gf = ghostFrames[t];
    const lastGhostCmd = [...ghostReplay.events]
      .reverse()
      .find((e) => e.type === 'COMMAND' && e.tSec <= simState.elapsedSec);
    return {
      sla: gf.state.metrics.slaHealth,
      integrity: gf.state.metrics.serverIntegrity,
      solved: gf.state.scenario.incidents.filter((i) => i.resolved).length,
      lastCmd: lastGhostCmd?.command,
      lastCmdSec: lastGhostCmd ? Math.round(lastGhostCmd.tSec) : null,
      finished: t >= ghostFrames.length - 1,
    };
  }, [ghostFrames, ghostReplay, simState]);

  const bestForCurrentOutcome = useMemo(() => {
    if (!outcome) return null;
    return getBestReplayForLevel(outcome.level, outcome.mode);
  }, [outcome]);

  const exitToMenu = useCallback(() => {
    soundFx.setIntensity(1.0);
    if (mpSession && !mpSession.isOfflineBotMatch) {
      void leaveMultiplayerRoom(mpSession.room.roomCode, mpSession.myUid);
    }
    setMpSession(null);
    setSimState(null);
    setOutcome(null);
    setGhostReplay(null);
    setEscalationWarningOpen(false);
    setMultiplayerLobbyOpen(false);
    setScreen('MENU');
  }, [mpSession]);

  return (
    <FirebaseErrorBoundary>
      <div
        className={`relative min-h-screen w-full bg-black text-[#00ff41] ${
          progress.crtEnabled ? 'crt-vignette crt-flicker' : ''
        } ${glitchActive ? 'incident-glitch' : ''}`}
      >
        <MatrixRain
          enabled={true}
          color={activeTier?.matrixColor ?? '#00ff41'}
          opacity={activeTier?.matrixOpacity ?? 0.07}
          speedMs={activeTier?.matrixSpeedMs ?? 75}
        />

        {activeTier && activeTier.redOverlayOpacity > 0 && (
          <div
            aria-hidden="true"
            style={{ opacity: activeTier.redOverlayOpacity }}
            className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#ff0033]/50 via-transparent to-[#ff0033]/40 transition-opacity duration-700"
          />
        )}

        {progress.crtEnabled && (
          <div
            aria-hidden="true"
            className="crt-scanlines pointer-events-none fixed inset-0 z-40 opacity-35"
          />
        )}

        {activeReplayToWatch ? (
          <ReplayPlayer
            replay={activeReplayToWatch}
            onClose={() => setActiveReplayToWatch(null)}
            onRetryLevel={() => {
              const target = activeReplayToWatch;
              setActiveReplayToWatch(null);
              startLevel(target.mode, target.level, null);
            }}
            onStartGhostMode={() => {
              const target = activeReplayToWatch;
              setActiveReplayToWatch(null);
              startLevel(target.mode, target.level, target);
            }}
          />
        ) : (
          <>
            {screen === 'BOOT' && (
              <BootSequence
                onComplete={() => {
                  soundFx.unlockAndPlay();
                  setScreen('MENU');
                }}
              />
            )}

            {screen === 'MENU' && multiplayerLobbyOpen && (
              <MultiplayerLobby
                progress={progress}
                initialRoomCode={urlRoomCode}
                onBack={() => setMultiplayerLobbyOpen(false)}
                onRequireNickname={() => setNicknameModalOpen(true)}
                onStartMatch={handleStartMultiplayerMatch}
              />
            )}

            {screen === 'MENU' && !multiplayerLobbyOpen && (
              <MainMenu
                progress={progress}
                onStartGame={(mode, lvl, ghost) => startLevel(mode, lvl, ghost ?? null)}
                onOpenReplay={(rep) => setActiveReplayToWatch(rep)}
                onDownloadReplayVideo={(rep) => setVideoReplayToExport(rep)}
                onOpenMultiplayer={() => {
                  if (!progress.nickname) {
                    setNicknameModalOpen(true);
                  }
                  setMultiplayerLobbyOpen(true);
                }}
                onEditNickname={() => setNicknameModalOpen(true)}
                onAddFriendNickname={(nick) => {
                  setProgress((p) => {
                    const updated = {
                      ...p,
                      friendNicknames: Array.from(new Set([...p.friendNicknames, nick])).slice(0, 30),
                    };
                    void syncPlayerProfileToCloud(updated).catch(() => {});
                    return updated;
                  });
                }}
                onRemoveFriendNickname={(nick) => {
                  setProgress((p) => {
                    const updated = {
                      ...p,
                      friendNicknames: p.friendNicknames.filter((n) => n !== nick),
                    };
                    void syncPlayerProfileToCloud(updated).catch(() => {});
                    return updated;
                  });
                }}
                onToggleCrt={() => setProgress((p) => ({ ...p, crtEnabled: !p.crtEnabled }))}
                onToggleSound={() =>
                  setProgress((p) => {
                    const nextSound = !p.soundEnabled;
                    if (nextSound) soundFx.unlockAndPlay();
                    return { ...p, soundEnabled: nextSound };
                  })
                }
                onResetProgress={() => {
                  clearNonBlackBoxReplays();
                  setProgress((p) => ({ ...getDefaultProgress(), nickname: p.nickname }));
                }}
              />
            )}

            {screen === 'PLAYING' && simState && (
              <div className="relative z-10 flex h-screen flex-col overflow-hidden">
                <TopHudBar
                  mode={simState.scenario.mode}
                  level={simState.scenario.level}
                  tier={simState.scenario.tier}
                  isBoss={simState.scenario.isBoss}
                  bossPhaseCurrent={simState.bossPhaseCurrent}
                  bossPhasesTotal={simState.scenario.bossPhasesTotal}
                  isBreather={simState.scenario.isBreather}
                  slaHealth={simState.metrics.slaHealth}
                  serverIntegrity={simState.metrics.serverIntegrity}
                  elapsedSec={simState.elapsedSec}
                  timeLimitSec={simState.scenario.timeLimitSec}
                  estimatedScore={liveScoreEstimate}
                  rank={currentRank}
                  crtEnabled={progress.crtEnabled}
                  soundEnabled={progress.soundEnabled}
                  onToggleCrt={() => setProgress((p) => ({ ...p, crtEnabled: !p.crtEnabled }))}
                  onToggleSound={() =>
                    setProgress((p) => {
                      const nextSound = !p.soundEnabled;
                      if (nextSound) soundFx.unlockAndPlay();
                      return { ...p, soundEnabled: nextSound };
                    })
                  }
                  onOpenMentor={() => {
                    setMentorQuestion(undefined);
                    setMentorOpen(true);
                  }}
                  onExitToMenu={exitToMenu}
                />

                {mpSession && (
                  <MultiplayerHud
                    room={mpSession.room}
                    players={mpSession.players}
                    myUid={mpSession.myUid}
                    myRole={mpSession.myRole}
                    hackerEnergy={hackerEnergy}
                    chatMsgs={mpChatMsgs}
                    onTriggerHackerAttack={handleTriggerHackerAttack}
                    onSendChat={(text) => {
                      if (mpSession.isOfflineBotMatch) {
                        setMpChatMsgs((prev) => [
                          ...prev,
                          {
                            id: `lchat-${Date.now()}`,
                            uid: mpSession.myUid,
                            nickname: progress.nickname || 'Admin',
                            text,
                            createdAtMs: Date.now(),
                          },
                        ]);
                      } else {
                        void sendRoomChatMessage(
                          mpSession.room.roomCode,
                          mpSession.myUid,
                          progress.nickname || 'Admin',
                          text
                        ).catch(() => {});
                      }
                    }}
                  />
                )}

                {/* Live Ghost Mode Comparison Strip */}
                {ghostStatusNow && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00e5ff]/45 bg-[#00e5ff]/10 px-3 py-1 text-[11px] text-[#00e5ff] tabular-nums">
                    <div className="flex items-center gap-2 font-semibold">
                      <Ghost className="h-3.5 w-3.5" />
                      <span>GHOST MODE:</span>
                      <span>
                        {ghostStatusNow.lastCmd
                          ? `t=${ghostStatusNow.lastCmdSec}s "${ghostStatusNow.lastCmd}"`
                          : 'Menunggu aksi...'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span>
                        Ghost SLA {ghostStatusNow.sla.toFixed(0)}% · INT {ghostStatusNow.integrity.toFixed(0)}%
                      </span>
                      <span
                        className={
                          simState.metrics.slaHealth >= ghostStatusNow.sla
                            ? 'text-[#00ff41] font-bold'
                            : 'text-[#ffb000] font-bold'
                        }
                      >
                        {ghostStatusNow.finished
                          ? 'GHOST SUDAH SELESAI!'
                          : simState.metrics.slaHealth >= ghostStatusNow.sla
                          ? 'KAMU UNGGUL'
                          : 'TERTINGGAL'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1 overflow-x-auto border-b border-[#00ff41]/25 bg-black px-2 py-1.5 text-xs lg:hidden">
                  {(
                    [
                      ['TERM', '0:terminal'],
                      ['MISSION', '1:misi'],
                      ['TOPO', '2:topologi'],
                      ['METRICS', '3:metrik'],
                      ['LOGS', '4:logs'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMobilePane(key)}
                      className={`min-h-[36px] border px-2.5 py-1 whitespace-nowrap shrink-0 ${
                        mobilePane === key
                          ? 'border-[#00ff41] bg-[#00ff41]/15 text-[#00ff41] font-semibold'
                          : 'border-[#00ff41]/25 text-[#00ff41]/60'
                      }`}
                    >
                      [{label}]
                    </button>
                  ))}
                </div>

                <main className="grid min-h-0 flex-1 grid-cols-1 gap-2 p-2 lg:grid-cols-12">
                  <div
                    className={`min-h-0 flex-col gap-2 overflow-y-auto lg:col-span-3 lg:flex ${
                      mobilePane === 'MISSION' || mobilePane === 'TOPO' ? 'flex' : 'hidden'
                    }`}
                  >
                    <div className={mobilePane === 'TOPO' ? 'hidden lg:block' : 'block'}>
                      <MissionPanel
                        scenario={simState.scenario}
                        bossPhaseCurrent={simState.bossPhaseCurrent}
                        aiNarrative={aiNarrative}
                        aiLoading={aiLoading}
                        onOpenMentor={() => {
                          setMentorQuestion(undefined);
                          setMentorOpen(true);
                        }}
                      />
                    </div>
                    <div className={mobilePane === 'MISSION' ? 'hidden lg:block' : 'block'}>
                      <TopologyPanel
                        nodes={simState.nodes}
                        activeUeCount={simState.metrics.activeUeCount}
                        rogueUeCount={
                          simState.ues.filter((u) => u.isRogue && u.state !== 'DETACHED').length
                        }
                        xappCount={simState.xapps.filter((x) => x.state === 'RUNNING').length}
                        onInspectNode={handleInspectNode}
                      />
                    </div>
                  </div>

                  <div
                    className={`min-h-0 flex-col lg:col-span-6 lg:flex ${
                      mobilePane === 'TERM' ? 'flex' : 'hidden'
                    }`}
                  >
                    <TerminalPane
                      entries={terminalEntries}
                      input={terminalInput}
                      onInputChange={setTerminalInput}
                      onSubmitCommand={handleRunCommand}
                      onTabComplete={handleTabComplete}
                      onHistoryPrev={handleHistoryPrev}
                      onHistoryNext={handleHistoryNext}
                      unlockedCommands={unlockedCommands}
                      lockedQuickCommands={simState.lockedQuickCommands}
                      terminalLagMs={simState.terminalLagMs}
                      onKeySound={() => soundFx.keyClick()}
                    />
                  </div>

                  <div
                    className={`min-h-0 flex-col gap-2 overflow-hidden lg:col-span-3 lg:flex ${
                      mobilePane === 'METRICS' || mobilePane === 'LOGS' ? 'flex' : 'hidden'
                    }`}
                  >
                    <div className={mobilePane === 'LOGS' ? 'hidden lg:block' : 'block'}>
                      <MetricsPanel
                        metrics={simState.metrics}
                        activeDisruptions={simState.activeDisruptions}
                        historyLatency={historyLatency}
                        historyThroughput={historyThroughput}
                      />
                    </div>
                    <div
                      className={`min-h-0 flex-1 flex-col ${
                        mobilePane === 'METRICS' ? 'hidden lg:flex' : 'flex'
                      }`}
                    >
                      <LogStreamPanel logs={simState.logs} />
                    </div>
                  </div>
                </main>

                <EscalationBanner
                  open={escalationWarningOpen}
                  tier={simState.scenario.tier}
                  level={simState.scenario.level}
                  isBoss={simState.scenario.isBoss}
                  bossPhasesTotal={simState.scenario.bossPhasesTotal}
                  onAcknowledge={() => setEscalationWarningOpen(false)}
                />

                <MentorModal
                  open={mentorOpen}
                  initialQuestion={mentorQuestion}
                  simState={simState}
                  unlockedCommands={unlockedCommands}
                  onClose={() => setMentorOpen(false)}
                />

                <OutcomeModal
                  outcome={outcome}
                  hasReplay={lastSessionReplay !== null}
                  hasGhostForLevel={!mpSession && bestForCurrentOutcome !== null}
                  onWatchReplay={() => {
                    if (lastSessionReplay) {
                      setActiveReplayToWatch(lastSessionReplay);
                    }
                  }}
                  onDownloadVideo={() => {
                    if (lastSessionReplay) {
                      setVideoReplayToExport(lastSessionReplay);
                    }
                  }}
                  onStartGhostRetry={() => {
                    if (bestForCurrentOutcome) {
                      startLevel(simState.scenario.mode, simState.scenario.level, bestForCurrentOutcome);
                    }
                  }}
                  onNextLevel={() => startLevel(simState.scenario.mode, simState.scenario.level + 1, null)}
                  onRetry={() => {
                    if (mpSession) {
                      handleStartMultiplayerMatch({
                        room: mpSession.room,
                        players: mpSession.players,
                        isOfflineBotMatch: mpSession.isOfflineBotMatch,
                      });
                    } else {
                      startLevel(simState.scenario.mode, simState.scenario.level, null);
                    }
                  }}
                  onBackToMenu={exitToMenu}
                />
              </div>
            )}
          </>
        )}

        <NicknameModal
          open={nicknameModalOpen}
          initialNickname={progress.nickname}
          canClose={Boolean(progress.nickname)}
          onClose={() => setNicknameModalOpen(false)}
          onSaveNickname={async (nickname, withGoogle) => {
            if (withGoogle && isFirebaseConfigured()) {
              try {
                await signInWithGoogle();
              } catch {
                // Keep nickname even if popup closed
              }
            } else if (isFirebaseConfigured()) {
              await ensureSignedIn();
            }
            const nextProgress = { ...progress, nickname };
            setProgress(nextProgress);
            setNicknameModalOpen(false);
            if (isFirebaseConfigured()) {
              void syncPlayerProfileToCloud(nextProgress).catch(() => {});
            }
          }}
        />

        <VideoExportModal
          open={videoReplayToExport !== null}
          replay={videoReplayToExport}
          onClose={() => setVideoReplayToExport(null)}
        />
      </div>
    </FirebaseErrorBoundary>
  );
}
