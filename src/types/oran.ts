export type GameMode = 'CAMPAIGN' | 'SURVIVAL' | 'DAILY' | 'SKIRMISH';

export type GameScreen = 'BOOT' | 'MENU' | 'PLAYING' | 'LEVEL_COMPLETE' | 'GAME_OVER';

export type EscalationTierId =
  | 'SCRIPT_KIDDIE'
  | 'BLACK_HAT'
  | 'APT_GROUP'
  | 'CYBER_WARFARE'
  | 'APOCALYPSE';

export interface TierSpec {
  id: EscalationTierId;
  name: string;
  minLevel: number;
  maxLevel: number | null;
  baseTimerSec: number;
  summary: string;
  accentHex: string;
  matrixColor: string;
  matrixOpacity: number;
  matrixSpeedMs: number;
  redOverlayOpacity: number;
}

export type ComponentId =
  | 'amf'
  | 'smf'
  | 'upf'
  | 'near_rt_ric'
  | 'e2_node'
  | 'gnb_01'
  | 'gnb_02'
  | 'cu_cp'
  | 'du_01'
  | 'ru_01';

export type NodeHealth = 'UP' | 'DEGRADED' | 'CRIT' | 'DOWN' | 'RESTARTING';

export type IncidentType =
  | 'AMF_CRASH'
  | 'GNB_DOWN'
  | 'UE_FLOOD'
  | 'RF_INTERFERENCE'
  | 'SUBSCRIBER_MISCONFIG'
  | 'E2_DISCONNECT'
  | 'XAPP_ERROR'
  | 'UPF_OVERLOAD'
  | 'YAML_CORRUPT'
  | 'DDOS_ATTACK';

export type LogSeverity = 'INFO' | 'WARN' | 'ERR' | 'CRIT';

export interface LogEntry {
  id: string;
  timestamp: string;
  component: ComponentId | 'kernel' | 'ric_mgr';
  severity: LogSeverity;
  message: string;
  isDecoy?: boolean;
  sourceIp?: string;
  obfuscatedMessage?: string;
}

export interface NodeState {
  id: ComponentId;
  label: string;
  layer: 'CORE' | 'RIC' | 'RAN';
  ip: string;
  port: number;
  health: NodeHealth;
  cpu: number;
  memory: number;
  latencyMs: number;
  packetLoss: number;
  uptimeSec: number;
  restartedCount: number;
  dirtyConfig: boolean;
  hasBackdoor: boolean;
  logsWiped: boolean;
}

export interface UEClient {
  id: string;
  imsi: string;
  cellId: 'gnb_01' | 'gnb_02';
  sinrDb: number;
  rachRate: number;
  throughputMbps: number;
  slice: string;
  state: 'CONNECTED' | 'FLOOD' | 'AUTH_FAIL' | 'DDOS_BOT' | 'DETACHED';
  isRogue: boolean;
}

export interface SubscriberRecord {
  imsi: string;
  msisdn: string;
  slice: string;
  dnn: string;
  status: 'ACTIVE' | 'MISCONFIGURED' | 'SUSPENDED';
}

export interface XAppModule {
  name: string;
  version: string;
  state: 'RUNNING' | 'CRASHED' | 'STOPPED';
  cpuImpact: number;
  description: string;
}

export interface RicControlParams {
  interference_mitigation: 'on' | 'off';
  rach_backoff: number;
  tx_power_offset: number;
  e2_reconnect: 'true' | 'false';
  slice_throttle: number;
  firewall_strict: 'on' | 'off';
}

export interface ConfigEntry {
  key: string;
  component: ComponentId;
  value: string;
  validHint: string;
  isCorrupt?: boolean;
}

export interface IncidentGoal {
  id: string;
  type: IncidentType;
  targetNode: ComponentId;
  title: string;
  description: string;
  symptoms: string[];
  hints: string[];
  resolved: boolean;
  phase?: number;
  isChainedFollowup?: boolean;
  requiresBackdoorPurge?: ComponentId;
  expectedConfigFixes?: Array<{ key: string; validValues: string[] }>;
  requiresRestartOf?: ComponentId[];
  rogueUeIds?: string[];
  expectedSubscriberFix?: { imsi: string; slice: string; dnn?: string };
  requiredXApp?: string;
  forbiddenXApp?: string;
  expectedRicControls?: Array<{ param: keyof RicControlParams; validValues: Array<string | number> }>;
}

export interface NetworkMetrics {
  latencyMs: number;
  throughputMbps: number;
  packetLossPct: number;
  prbUtilPct: number;
  activeUeCount: number;
  peakCpuPct: number;
  slaHealth: number;
  serverIntegrity: number;
}

export interface LevelScenario {
  level: number;
  mode: GameMode;
  seed: string;
  title: string;
  briefing: string;
  timeLimitSec: number;
  slaDrainPerSec: number;
  integrityDrainPerSec: number;
  difficultyFactor: number;
  attackSpeedMultiplier: number;
  tier: TierSpec;
  isBoss: boolean;
  bossPhasesTotal: number;
  isBreather: boolean;
  isTutorial: boolean;
  tutorialGuide?: string[];
  incidents: IncidentGoal[];
  chainedQueue: IncidentGoal[];
}

export interface SimulationState {
  scenario: LevelScenario;
  nodes: Record<ComponentId, NodeState>;
  ues: UEClient[];
  subscribers: SubscriberRecord[];
  xapps: XAppModule[];
  configs: Record<string, ConfigEntry>;
  ricParams: RicControlParams;
  logs: LogEntry[];
  metrics: NetworkMetrics;
  elapsedSec: number;
  commandsExecuted: number;
  invalidCommands: number;
  hintsUsed: number;
  survivalWavesCleared: number;
  nextWaveAtSec: number;
  nextChaosAtSec: number;
  terminalLagMs: number;
  scrambleUntilSec: number;
  lockedQuickCommands: Record<string, number>;
  activeDisruptions: string[];
  bossPhaseCurrent: number;
  tacticCounts: Record<string, number>;
  adaptiveCounterActive: boolean;
  adaptiveCounterTargetCmd?: string;
  glitchTrigger: number;
  isCompleted: boolean;
  isFailed: boolean;
  failReason?: 'SLA_BREACH' | 'TIMEOUT' | 'INTEGRITY_ZERO';
}

export type RankTitle =
  | 'Junior Admin'
  | 'Sysadmin'
  | 'Network Architect'
  | 'Root God';

export interface LeaderboardEntry {
  id: string;
  mode: GameMode;
  levelReached: number;
  score: number;
  stars: number;
  rank: RankTitle;
  seed: string;
  dateIso: string;
}

export interface PlayerProgress {
  nickname: string;
  friendNicknames: string[];
  xp: number;
  highestCampaignLevel: number;
  totalIncidentsSolved: number;
  adaptiveSkill: number;
  crtEnabled: boolean;
  soundEnabled: boolean;
  unlockedXApps: string[];
  dailyCompletedDates: string[];
  seenTierWarnings: EscalationTierId[];
  leaderboard: LeaderboardEntry[];
}

export interface LevelOutcome {
  victory: boolean;
  failReason?: 'SLA_BREACH' | 'TIMEOUT' | 'INTEGRITY_ZERO';
  level: number;
  mode: GameMode;
  tierName: string;
  isBoss: boolean;
  score: number;
  stars: number;
  xpEarned: number;
  elapsedSec: number;
  commandsExecuted: number;
  invalidCommands: number;
  hintsUsed: number;
  slaRemaining: number;
  integrityRemaining: number;
  rankBefore: RankTitle;
  rankAfter: RankTitle;
  newlyUnlockedCommands: string[];
  newlyUnlockedXApps: string[];
}

export type ReplayEventType =
  | 'COMMAND'
  | 'ENEMY_ATTACK'
  | 'CHAINED_SPAWN'
  | 'CRITICAL_POINT'
  | 'OUTCOME';

export type ReplayMarkerColor = 'red' | 'green' | 'amber' | 'yellow' | 'white';

export interface ReplayEvent {
  id: string;
  tSec: number;
  type: ReplayEventType;
  markerColor: ReplayMarkerColor;
  label: string;
  command?: string;
  commandOk?: boolean;
  resolvedIncidents?: string[];
  integrityAfter?: number;
  slaAfter?: number;
  outcome?: 'VICTORY' | 'DEFEAT';
}

export interface PostMortemAnalysis {
  avgResponseSec: number;
  totalCommands: number;
  validCommands: number;
  invalidCommands: number;
  accuracyPct: number;
  efficiencyScore: number;
  missedAttacks: string[];
  turningPointSec: number | null;
  turningPointReason: string;
  fatalMistake: {
    tSec: number;
    description: string;
    suggestedCommand: string;
  } | null;
  score: number;
  stars: number;
}

export interface ReplayRecord {
  id: string;
  version: number;
  createdAtIso: string;
  mode: GameMode;
  level: number;
  seed: string;
  adaptiveSkill: number;
  tierName: string;
  isBoss: boolean;
  victory: boolean;
  failReason?: 'SLA_BREACH' | 'TIMEOUT' | 'INTEGRITY_ZERO';
  durationSec: number;
  timeLimitSec: number;
  score: number;
  stars: number;
  events: ReplayEvent[];
  postMortem: PostMortemAnalysis;
}

export interface OnlineLeaderboardEntry {
  id: string;
  uid: string;
  nickname: string;
  mode: GameMode;
  level: number;
  xp: number;
  rank: RankTitle;
  score: number;
  stars: number;
  avgResponseSec: number;
  durationSec: number;
  adaptiveSkill: number;
  tierName: string;
  isBoss: boolean;
  victory: boolean;
  seed: string;
  dailyDate: string;
  events: ReplayEvent[];
  postMortem: PostMortemAnalysis;
  createdAtMs: number;
  verifiedReplay?: boolean;
}

export type MultiplayerMode = 'COOP' | 'RACE' | 'RED_VS_BLUE';

export type RoomRole = 'CORE' | 'RAN' | 'RIC' | 'UE' | 'ADMIN' | 'HACKER' | 'RACER';

export interface MultiplayerRoom {
  roomCode: string;
  hostUid: string;
  hostNickname: string;
  mode: MultiplayerMode;
  status: 'LOBBY' | 'PLAYING' | 'FINISHED';
  level: number;
  seed: string;
  isPublic: boolean;
  maxPlayers: number;
  playerCount: number;
  winnerUid: string;
  winnerNickname: string;
  startedAtMs: number;
}

export interface RoomPlayer {
  uid: string;
  nickname: string;
  role: RoomRole;
  online: boolean;
  botControlled: boolean;
  progressPct: number;
  finishedSec: number;
  score: number;
  lastSeenMs: number;
}

export interface RoomEvent {
  id: string;
  uid: string;
  nickname: string;
  tSec: number;
  eventType: 'COMMAND' | 'HACKER_ATTACK' | 'BOT_ACTION';
  command: string;
  attackType: string;
  targetNode: string;
}

export interface RoomChatMessage {
  id: string;
  uid: string;
  nickname: string;
  text: string;
  createdAtMs: number;
}


