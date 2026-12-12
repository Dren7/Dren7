import {
  GameMode,
  LeaderboardEntry,
  PlayerProgress,
  RankTitle,
} from '../types/oran';

const STORAGE_KEY = 'oran_sysadmin_infinite_ops_v1';

export const COMMAND_UNLOCKS: Array<{ command: string; unlockLevel: number; desc: string }> = [
  { command: 'help', unlockLevel: 1, desc: 'Tampilkan daftar perintah aktif' },
  { command: 'status', unlockLevel: 1, desc: 'Ringkasan kesehatan node & metrik' },
  { command: 'logs', unlockLevel: 1, desc: 'Baca syslog komponen O-RAN' },
  { command: 'restart', unlockLevel: 1, desc: 'Restart NF / node jaringan' },
  { command: 'ping', unlockLevel: 1, desc: 'Uji konektivitas ke node' },
  { command: 'grep', unlockLevel: 1, desc: 'Cari kata kunci di log' },
  { command: 'scenario', unlockLevel: 1, desc: 'Info insiden & status misi' },
  { command: 'hint', unlockLevel: 1, desc: 'Petunjuk bertahap (-skor)' },
  { command: 'mentor', unlockLevel: 1, desc: 'Konsultasi Mentor AI (Gemini)' },
  { command: 'config', unlockLevel: 2, desc: 'Inspeksi & ubah konfigurasi YAML' },
  { command: 'ue', unlockLevel: 3, desc: 'Daftar & detach perangkat UE' },
  { command: 'subscriber', unlockLevel: 4, desc: 'Kelola database IMSI & slice' },
  { command: 'trace', unlockLevel: 4, desc: 'Traceroute jalur 5G N2/N3/F1' },
  { command: 'ric', unlockLevel: 5, desc: 'Kontrol parameter Near-RT RIC E2SM' },
  { command: 'xapp', unlockLevel: 5, desc: 'Kelola xApp di Near-RT RIC' },
  { command: 'forensics', unlockLevel: 11, desc: '[Tier 2] Dekode log samar & cek log decoy' },
  { command: 'integrity', unlockLevel: 26, desc: '[Tier 3] Cek & pulihkan Server Integrity' },
  { command: 'backdoor', unlockLevel: 51, desc: '[Tier 4] Scan & purge backdoor persisten' },
  { command: 'logrestore', unlockLevel: 51, desc: '[Tier 4] Pulihkan syslog yang dihapus musuh' },
  { command: 'counterstrike', unlockLevel: 101, desc: '[Tier 5] Acak pola lawan musuh adaptif' },
];

export const XAPP_CATALOG: Array<{
  name: string;
  unlockLevel: number;
  description: string;
  cpuImpact: number;
}> = [
  {
    name: 'kpimon-xapp',
    unlockLevel: 5,
    description: 'Telemetry KPI monitor & E2SM-KPM collector',
    cpuImpact: 6,
  },
  {
    name: 'interference-guard',
    unlockLevel: 5,
    description: 'Mitigasi interferensi PRB & PCI collision',
    cpuImpact: 9,
  },
  {
    name: 'qos-optimizer',
    unlockLevel: 6,
    description: 'Penyeimbang beban N3 GTP-U & slice QoS',
    cpuImpact: 8,
  },
  {
    name: 'ddos-shield',
    unlockLevel: 7,
    description: 'Mitigasi trafik anomali & RACH/SYN flood',
    cpuImpact: 11,
  },
  {
    name: 'traffic-steer',
    unlockLevel: 8,
    description: 'Handover otomatis antar gNB & load balancing',
    cpuImpact: 7,
  },
  {
    name: 'honeypot-trap',
    unlockLevel: 11,
    description: '[Tier 2] Tandai log decoy & perlambat serangan berantai',
    cpuImpact: 6,
  },
  {
    name: 'apt-blocker',
    unlockLevel: 26,
    description: '[Tier 3] Redam lag terminal, scramble, & kunci tombol',
    cpuImpact: 8,
  },
  {
    name: 'zero-trust-guard',
    unlockLevel: 51,
    description: '[Tier 4] Cegah respawn backdoor & proteksi Server Integrity',
    cpuImpact: 9,
  },
  {
    name: 'ai-sentinel',
    unlockLevel: 101,
    description: '[Tier 5] Pertahanan otonom anti-Apocalypse & anti-adaptif',
    cpuImpact: 10,
  },
];

export function getRankFromXp(xp: number): RankTitle {
  if (xp >= 4500) return 'Root God';
  if (xp >= 2000) return 'Network Architect';
  if (xp >= 650) return 'Sysadmin';
  return 'Junior Admin';
}

export function getNextRankInfo(xp: number): { current: RankTitle; next: RankTitle | null; nextThreshold: number } {
  if (xp >= 4500) return { current: 'Root God', next: null, nextThreshold: 4500 };
  if (xp >= 2000) return { current: 'Network Architect', next: 'Root God', nextThreshold: 4500 };
  if (xp >= 650) return { current: 'Sysadmin', next: 'Network Architect', nextThreshold: 2000 };
  return { current: 'Junior Admin', next: 'Sysadmin', nextThreshold: 650 };
}

export function getUnlockedCommands(
  highestCampaignLevel: number,
  mode: GameMode,
  currentLevel = 1
): string[] {
  const effectiveLevel =
    mode === 'CAMPAIGN' ? Math.max(highestCampaignLevel, currentLevel) : 999;
  return COMMAND_UNLOCKS.filter((c) => c.unlockLevel <= effectiveLevel).map((c) => c.command);
}

export function getUnlockedXApps(
  highestCampaignLevel: number,
  mode: GameMode,
  currentLevel = 1
): string[] {
  const effectiveLevel =
    mode === 'CAMPAIGN' ? Math.max(highestCampaignLevel, currentLevel) : 999;
  return XAPP_CATALOG.filter((x) => x.unlockLevel <= effectiveLevel).map((x) => x.name);
}

export function getDefaultProgress(): PlayerProgress {
  return {
    nickname: '',
    friendNicknames: [],
    xp: 0,
    highestCampaignLevel: 1,
    totalIncidentsSolved: 0,
    adaptiveSkill: 1.0,
    crtEnabled: true,
    soundEnabled: true,
    unlockedXApps: ['kpimon-xapp', 'interference-guard'],
    dailyCompletedDates: [],
    seenTierWarnings: ['SCRIPT_KIDDIE'],
    leaderboard: [],
  };
}

export function loadProgress(): PlayerProgress {
  if (typeof window === 'undefined') return getDefaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      ...getDefaultProgress(),
      ...parsed,
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname : '',
      friendNicknames: Array.isArray(parsed.friendNicknames) ? parsed.friendNicknames : [],
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard : [],
      dailyCompletedDates: Array.isArray(parsed.dailyCompletedDates) ? parsed.dailyCompletedDates : [],
      unlockedXApps: Array.isArray(parsed.unlockedXApps) ? parsed.unlockedXApps : ['kpimon-xapp', 'interference-guard'],
      seenTierWarnings: Array.isArray(parsed.seenTierWarnings)
        ? parsed.seenTierWarnings
        : ['SCRIPT_KIDDIE'],
    };
  } catch {
    return getDefaultProgress();
  }
}

export function saveProgress(progress: PlayerProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function addLeaderboardEntry(
  progress: PlayerProgress,
  entry: Omit<LeaderboardEntry, 'id' | 'dateIso'>
): PlayerProgress {
  const fullEntry: LeaderboardEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dateIso: new Date().toISOString(),
  };
  const updated = [...progress.leaderboard, fullEntry]
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);
  return {
    ...progress,
    leaderboard: updated,
  };
}
