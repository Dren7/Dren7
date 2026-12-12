import { generateLevelScenario } from './generator';
import { getUnlockedCommands, getUnlockedXApps } from './progression';
import { createSimulationState, tickSimulation } from './simulator';
import { executeTerminalCommand } from '../terminal/commands';
import { TerminalEntry } from '../components/TerminalPane';
import {
  GameMode,
  PostMortemAnalysis,
  ReplayEvent,
  ReplayRecord,
  SimulationState,
} from '../types/oran';

const LAST_REPLAY_KEY = 'oran_replays_last_v1';
const BEST_REPLAYS_KEY = 'oran_replays_best_v1';
const BLACKBOX_REPLAYS_KEY = 'oran_replays_blackbox_v1';

export interface ReplayFrame {
  tSec: number;
  state: SimulationState;
  terminalEntries: TerminalEntry[];
  latencyHistory: number[];
  throughputHistory: number[];
  integrityHistory: number[];
}

export function loadLastReplay(): ReplayRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_REPLAY_KEY);
    return raw ? (JSON.parse(raw) as ReplayRecord) : null;
  } catch {
    return null;
  }
}

export function loadBestReplays(): ReplayRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BEST_REPLAYS_KEY);
    const parsed = raw ? (JSON.parse(raw) as ReplayRecord[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadBlackBoxReplays(): ReplayRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BLACKBOX_REPLAYS_KEY);
    const parsed = raw ? (JSON.parse(raw) as ReplayRecord[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getBestReplayForLevel(level: number, mode: GameMode): ReplayRecord | null {
  const all = loadBestReplays();
  const matching = all
    .filter((r) => r.level === level && (r.mode === mode || (mode === 'CAMPAIGN' && r.mode === 'SKIRMISH')))
    .sort((a, b) => b.score - a.score);
  return matching[0] ?? null;
}

export function saveReplayRecord(record: ReplayRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_REPLAY_KEY, JSON.stringify(record));

    if (record.victory) {
      const best = loadBestReplays();
      const merged = [record, ...best.filter((r) => r.id !== record.id)]
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
      window.localStorage.setItem(BEST_REPLAYS_KEY, JSON.stringify(merged));
    } else {
      // Black Box Recorder: defeat replays preserved permanently even across save resets
      const blackbox = loadBlackBoxReplays();
      const mergedDefeats = [record, ...blackbox.filter((r) => r.id !== record.id)].slice(0, 20);
      window.localStorage.setItem(BLACKBOX_REPLAYS_KEY, JSON.stringify(mergedDefeats));
    }
  } catch {
    // Ignore localStorage quota issues
  }
}

export function clearNonBlackBoxReplays(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LAST_REPLAY_KEY);
    window.localStorage.removeItem(BEST_REPLAYS_KEY);
    // Intentionally keep BLACKBOX_REPLAYS_KEY untouched!
  } catch {
    // Ignore
  }
}

export function exportReplayJson(record: ReplayRecord): string {
  return JSON.stringify(record, null, 2);
}

export function parseImportedReplayJson(rawText: string): ReplayRecord | null {
  try {
    const obj = JSON.parse(rawText) as Partial<ReplayRecord>;
    if (
      !obj ||
      typeof obj.seed !== 'string' ||
      typeof obj.level !== 'number' ||
      !Array.isArray(obj.events)
    ) {
      return null;
    }
    return obj as ReplayRecord;
  } catch {
    return null;
  }
}

export function analyzeReplayPostMortem(
  finalState: SimulationState,
  events: ReplayEvent[],
  score: number,
  stars: number
): PostMortemAnalysis {
  const cmdEvents = events.filter((e) => e.type === 'COMMAND');
  const validCommands = cmdEvents.filter((e) => e.commandOk).length;
  const invalidCommands = cmdEvents.filter((e) => e.commandOk === false).length;
  const totalCommands = cmdEvents.length;
  const accuracyPct =
    totalCommands > 0 ? Math.round((validCommands / totalCommands) * 100) : 0;

  let avgResponseSec = 0;
  if (cmdEvents.length > 0) {
    let sumDeltas = cmdEvents[0].tSec;
    for (let i = 1; i < cmdEvents.length; i++) {
      sumDeltas += Math.max(0.5, cmdEvents[i].tSec - cmdEvents[i - 1].tSec);
    }
    avgResponseSec = Number((sumDeltas / cmdEvents.length).toFixed(1));
  }

  const efficiencyScore = Math.max(
    0,
    Math.min(100, Math.round(accuracyPct * 0.65 + Math.max(0, 35 - finalState.hintsUsed * 12 - invalidCommands * 5)))
  );

  const missedAttacks = finalState.scenario.incidents
    .filter((i) => !i.resolved)
    .map((i) => `${i.title} (${i.targetNode})`);

  const criticalEv = events.find(
    (e) =>
      e.type === 'CRITICAL_POINT' ||
      (typeof e.integrityAfter === 'number' && e.integrityAfter < 45) ||
      (typeof e.slaAfter === 'number' && e.slaAfter < 45)
  );

  let turningPointReason = 'Eksekusi stabil sepanjang misi.';
  if (!finalState.isCompleted) {
    if (finalState.failReason === 'INTEGRITY_ZERO') {
      turningPointReason = 'Server Integrity terkuras hingga 0% akibat rootkit/serangan integritas tanpa pemulihan.';
    } else if (finalState.failReason === 'TIMEOUT') {
      turningPointReason = 'Batas waktu respons habis sebelum semua vektor teratasi.';
    } else {
      turningPointReason = 'SLA jaringan jatuh ke 0% akibat insiden aktif menumpuk terlalu lama.';
    }
  } else if (criticalEv) {
    turningPointReason = `Kondisi sempat kritis pada t=${Math.round(criticalEv.tSec)}s (${criticalEv.label}), namun berhasil dipulihkan.`;
  }

  // Detect highest-impact Fatal Mistake with concrete suggested command
  let fatalMistake: PostMortemAnalysis['fatalMistake'] = null;
  const firstUnresolved = finalState.scenario.incidents.find((i) => !i.resolved);

  if (firstUnresolved) {
    let suggested = `logs ${firstUnresolved.targetNode}`;
    if (firstUnresolved.requiresBackdoorPurge && finalState.nodes[firstUnresolved.requiresBackdoorPurge]?.hasBackdoor) {
      suggested = `backdoor purge ${firstUnresolved.requiresBackdoorPurge}`;
    } else if (finalState.nodes[firstUnresolved.targetNode]?.logsWiped) {
      suggested = `logrestore ${firstUnresolved.targetNode}`;
    } else if (firstUnresolved.rogueUeIds && firstUnresolved.rogueUeIds.length > 0) {
      suggested = `ue detach ${firstUnresolved.rogueUeIds[0]}`;
    } else if (firstUnresolved.expectedConfigFixes && firstUnresolved.expectedConfigFixes.length > 0) {
      const fix = firstUnresolved.expectedConfigFixes[0];
      suggested = `config set ${fix.key} ${fix.validValues[0]}`;
    } else if (firstUnresolved.expectedSubscriberFix) {
      const s = firstUnresolved.expectedSubscriberFix;
      suggested = `subscriber add ${s.imsi} ${s.slice} ${s.dnn ?? 'internet'}`;
    } else if (firstUnresolved.requiredXApp) {
      suggested = `xapp install ${firstUnresolved.requiredXApp}`;
    } else if (firstUnresolved.requiresRestartOf && firstUnresolved.requiresRestartOf.length > 0) {
      suggested = `restart ${firstUnresolved.requiresRestartOf[0]}`;
    }

    const mistakeTime = criticalEv?.tSec ?? Math.max(0, Math.round(finalState.elapsedSec * 0.65));
    fatalMistake = {
      tSec: Math.round(mistakeTime),
      description: `Insiden '${firstUnresolved.title}' di ${firstUnresolved.targetNode} gagal diselesaikan tepat waktu.`,
      suggestedCommand: suggested,
    };
  } else if (invalidCommands > 0) {
    const firstBadCmd = cmdEvents.find((e) => e.commandOk === false);
    if (firstBadCmd) {
      fatalMistake = {
        tSec: Math.round(firstBadCmd.tSec),
        description: `Perintah gagal dieksekusi: '${firstBadCmd.command}' membuang waktu & mengurangi skor.`,
        suggestedCommand: 'help',
      };
    }
  }

  return {
    avgResponseSec,
    totalCommands,
    validCommands,
    invalidCommands,
    accuracyPct,
    efficiencyScore,
    missedAttacks,
    turningPointSec: criticalEv ? Math.round(criticalEv.tSec) : null,
    turningPointReason,
    fatalMistake,
    score,
    stars,
  };
}

export function reconstructReplayTimeline(record: ReplayRecord): ReplayFrame[] {
  const scenario = generateLevelScenario(
    record.level,
    record.mode,
    record.adaptiveSkill,
    record.seed
  );

  let currentState = createSimulationState(scenario);
  const unlockedCommands = getUnlockedCommands(record.level, record.mode, record.level);
  const unlockedXApps = getUnlockedXApps(record.level, record.mode, record.level);
  const cmdHistory: string[] = [];

  let entries: TerminalEntry[] = [
    {
      id: 'rep-b1',
      kind: 'banner',
      text: `+---[ REPLAY: ${scenario.title} | SEED: ${scenario.seed} ]---+`,
      tone: 'cyan',
    },
    {
      id: 'rep-b2',
      kind: 'banner',
      text: scenario.briefing,
      tone: 'normal',
    },
  ];

  const latHist: number[] = [currentState.metrics.latencyMs];
  const tpHist: number[] = [currentState.metrics.throughputMbps];
  const intHist: number[] = [currentState.metrics.serverIntegrity];

  const totalSec = Math.max(1, Math.ceil(record.durationSec));
  const cmdEvents = record.events
    .filter((e) => e.type === 'COMMAND' && e.command)
    .sort((a, b) => a.tSec - b.tSec);

  let cmdIdx = 0;
  const frames: ReplayFrame[] = [
    {
      tSec: 0,
      state: currentState,
      terminalEntries: [...entries],
      latencyHistory: [...latHist],
      throughputHistory: [...tpHist],
      integrityHistory: [...intHist],
    },
  ];

  for (let sec = 1; sec <= totalSec; sec++) {
    // Advance 1s tick
    currentState = tickSimulation(currentState, 1);

    // Apply all commands recorded within (sec - 1, sec]
    while (cmdIdx < cmdEvents.length && Math.ceil(cmdEvents[cmdIdx].tSec) <= sec) {
      const ev = cmdEvents[cmdIdx];
      cmdIdx++;
      const cmdStr = ev.command!;
      cmdHistory.push(cmdStr);

      const res = executeTerminalCommand(
        cmdStr,
        currentState,
        unlockedCommands,
        unlockedXApps,
        cmdHistory
      );
      currentState = res.nextState;

      if (res.clearTerminal) {
        entries = [];
      } else {
        entries = [
          ...entries,
          {
            id: `rep-c-${sec}-${cmdIdx}`,
            kind: 'command' as const,
            text: `root@oran:~# ${cmdStr}`,
            tone: 'cyan' as const,
          },
          ...res.lines.map((l, idx) => ({
            id: `rep-o-${sec}-${cmdIdx}-${idx}`,
            kind: 'output' as const,
            text: l.text,
            tone: l.tone,
          })),
        ].slice(-120);
      }
    }

    latHist.push(currentState.metrics.latencyMs);
    tpHist.push(currentState.metrics.throughputMbps);
    intHist.push(currentState.metrics.serverIntegrity);

    frames.push({
      tSec: sec,
      state: currentState,
      terminalEntries: [...entries],
      latencyHistory: latHist.slice(-16),
      throughputHistory: tpHist.slice(-16),
      integrityHistory: intHist.slice(-16),
    });
  }

  return frames;
}
