import { EscalationTierId, TierSpec } from '../types/oran';

export const ESCALATION_TIERS: TierSpec[] = [
  {
    id: 'SCRIPT_KIDDIE',
    name: 'Script Kiddie',
    minLevel: 1,
    maxLevel: 10,
    baseTimerSec: 600,
    summary: '1 vektor serangan, petunjuk jelas di syslog. Cocok untuk menguasai diagnosa dasar.',
    accentHex: '#00ff41',
    matrixColor: '#00ff41',
    matrixOpacity: 0.07,
    matrixSpeedMs: 75,
    redOverlayOpacity: 0,
  },
  {
    id: 'BLACK_HAT',
    name: 'Black Hat',
    minLevel: 11,
    maxLevel: 25,
    baseTimerSec: 540,
    summary: '2 musuh serentak, serangan berantai, log mulai disamarkan. Gunakan `forensics` & `honeypot-trap`.',
    accentHex: '#00e5ff',
    matrixColor: '#00e5ff',
    matrixOpacity: 0.1,
    matrixSpeedMs: 62,
    redOverlayOpacity: 0.04,
  },
  {
    id: 'APT_GROUP',
    name: 'APT Group',
    minLevel: 26,
    maxLevel: 50,
    baseTimerSec: 480,
    summary: '3+ vektor terkoordinasi, log honeypot palsu, lag & gangguan terminal. Gunakan `integrity` & `apt-blocker`.',
    accentHex: '#ffb000',
    matrixColor: '#ffb000',
    matrixOpacity: 0.13,
    matrixSpeedMs: 50,
    redOverlayOpacity: 0.08,
  },
  {
    id: 'CYBER_WARFARE',
    name: 'Cyber Warfare',
    minLevel: 51,
    maxLevel: 100,
    baseTimerSec: 360,
    summary: 'Serangan multi-lapisan, penghapusan log, & backdoor persisten saat restart. Gunakan `backdoor`, `logrestore`, `zero-trust-guard`.',
    accentHex: '#ff4d00',
    matrixColor: '#ff4d00',
    matrixOpacity: 0.16,
    matrixSpeedMs: 40,
    redOverlayOpacity: 0.14,
  },
  {
    id: 'APOCALYPSE',
    name: 'Apocalypse',
    minLevel: 101,
    maxLevel: null,
    baseTimerSec: 240,
    summary: 'Kekacauan total: musuh adaptif belajar dari taktikmu, integritas runtuh cepat. Gunakan `counterstrike` & `ai-sentinel`.',
    accentHex: '#ff0033',
    matrixColor: '#ff0033',
    matrixOpacity: 0.2,
    matrixSpeedMs: 30,
    redOverlayOpacity: 0.22,
  },
];

export function getEscalationTier(level: number): TierSpec {
  for (let i = ESCALATION_TIERS.length - 1; i >= 0; i--) {
    if (level >= ESCALATION_TIERS[i].minLevel) {
      return ESCALATION_TIERS[i];
    }
  }
  return ESCALATION_TIERS[0];
}

export interface EscalationParams {
  tier: TierSpec;
  isBoss: boolean;
  bossPhasesTotal: number;
  isBreather: boolean;
  concurrentEnemies: number;
  chainedEnemies: number;
  timeLimitSec: number;
  attackSpeedMultiplier: number;
  slaDrainPerSec: number;
  integrityDrainPerSec: number;
  hasObfuscatedLogs: boolean;
  hasDecoyLogs: boolean;
  hasLogWiping: boolean;
  hasBackdoorRespawn: boolean;
  hasAdaptiveEnemy: boolean;
  chaosIntervalSec: number;
}

export function getEscalationParams(
  level: number,
  adaptiveSkill: number
): EscalationParams {
  const tier = getEscalationTier(level);
  const isBoss = level >= 10 && level % 10 === 0;
  // Breather level every 5 levels (5, 15, 25, 35...) when not a boss level
  const isBreather = level >= 5 && level % 5 === 0 && !isBoss;

  // Soft exponential growth curve: gentle early, fierce late
  const expScale = 1 + 0.045 * Math.pow(Math.max(0, level - 1), 1.12);
  const breatherDiscount = isBreather ? 0.65 : 1.0;
  const attackSpeedMultiplier = Number(
    (expScale * Math.max(0.8, Math.min(1.45, adaptiveSkill)) * breatherDiscount).toFixed(2)
  );

  let concurrentEnemies = 1;
  let chainedEnemies = 0;

  if (tier.id === 'SCRIPT_KIDDIE') {
    concurrentEnemies = level >= 4 ? 2 : 1;
    chainedEnemies = 0;
  } else if (tier.id === 'BLACK_HAT') {
    concurrentEnemies = 2;
    chainedEnemies = isBreather ? 0 : 1;
  } else if (tier.id === 'APT_GROUP') {
    concurrentEnemies = isBreather ? 2 : 3;
    chainedEnemies = isBreather ? 0 : 2;
  } else if (tier.id === 'CYBER_WARFARE') {
    concurrentEnemies = isBreather ? 2 : 3;
    chainedEnemies = isBreather ? 1 : 3;
  } else {
    concurrentEnemies = isBreather ? 3 : 4;
    chainedEnemies = isBreather ? 1 : 4;
  }

  let bossPhasesTotal = 1;
  if (isBoss) {
    bossPhasesTotal = Math.min(5, 3 + Math.floor(level / 35));
    concurrentEnemies = Math.min(3, Math.max(2, Math.floor(bossPhasesTotal / 2)));
    chainedEnemies = bossPhasesTotal - 1;
  }

  // Tier-aligned countdown timers (10:00 -> 8:00 -> 6:00 -> 4:00)
  const rawTimer = isBreather ? Math.round(tier.baseTimerSec * 1.15) : tier.baseTimerSec;
  const timeLimitSec = Math.max(180, Math.round(rawTimer / Math.max(0.9, Math.min(1.15, adaptiveSkill))));

  const slaDrainPerSec = Number(
    (0.18 + Math.min(1.1, 0.022 * Math.pow(level, 1.05))) *
      (isBreather ? 0.6 : 1) *
      Math.max(0.8, Math.min(1.3, adaptiveSkill))
  );

  const integrityDrainPerSec = Number(
    (tier.id === 'SCRIPT_KIDDIE'
      ? 0.08
      : tier.id === 'BLACK_HAT'
      ? 0.22
      : tier.id === 'APT_GROUP'
      ? 0.38
      : tier.id === 'CYBER_WARFARE'
      ? 0.56
      : 0.78) * (isBreather ? 0.55 : 1)
  );

  const chaosIntervalSec =
    tier.id === 'SCRIPT_KIDDIE' || isBreather
      ? 9999
      : tier.id === 'BLACK_HAT'
      ? 34
      : tier.id === 'APT_GROUP'
      ? 24
      : tier.id === 'CYBER_WARFARE'
      ? 18
      : 13;

  return {
    tier,
    isBoss,
    bossPhasesTotal,
    isBreather,
    concurrentEnemies,
    chainedEnemies,
    timeLimitSec,
    attackSpeedMultiplier,
    slaDrainPerSec,
    integrityDrainPerSec,
    hasObfuscatedLogs: level >= 11 && !isBreather,
    hasDecoyLogs: level >= 26 && !isBreather,
    hasLogWiping: level >= 51 && !isBreather,
    hasBackdoorRespawn: level >= 51 && !isBreather,
    hasAdaptiveEnemy: level >= 101 && !isBreather,
    chaosIntervalSec,
  };
}

export function getTierBadgeLabel(id: EscalationTierId): string {
  switch (id) {
    case 'SCRIPT_KIDDIE':
      return 'TIER 1 · SCRIPT KIDDIE';
    case 'BLACK_HAT':
      return 'TIER 2 · BLACK HAT';
    case 'APT_GROUP':
      return 'TIER 3 · APT GROUP';
    case 'CYBER_WARFARE':
      return 'TIER 4 · CYBER WARFARE';
    case 'APOCALYPSE':
      return 'TIER 5 · APOCALYPSE';
  }
}
