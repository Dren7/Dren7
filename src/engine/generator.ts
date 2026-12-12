import {
  ComponentId,
  GameMode,
  IncidentGoal,
  IncidentType,
  LevelScenario,
} from '../types/oran';
import { getHandcraftedCampaignLevel } from '../levels/tutorial';
import { getEscalationParams } from './escalation';
import { getTodaySeedString, SeededRNG } from './prng';

const ALL_INCIDENT_TYPES: IncidentType[] = [
  'AMF_CRASH',
  'GNB_DOWN',
  'UE_FLOOD',
  'RF_INTERFERENCE',
  'SUBSCRIBER_MISCONFIG',
  'E2_DISCONNECT',
  'XAPP_ERROR',
  'UPF_OVERLOAD',
  'YAML_CORRUPT',
  'DDOS_ATTACK',
];

export function createIncidentByType(
  type: IncidentType,
  rng: SeededRNG,
  indexTag: string,
  options?: {
    hasBackdoorRespawn?: boolean;
    phase?: number;
    isChainedFollowup?: boolean;
  }
): IncidentGoal {
  const withBackdoor = (inc: IncidentGoal): IncidentGoal => {
    if (options?.hasBackdoorRespawn && inc.requiresRestartOf && inc.requiresRestartOf.length > 0) {
      return {
        ...inc,
        requiresBackdoorPurge: inc.requiresRestartOf[0],
        hints: [
          ...inc.hints,
          `[TIER 4] Node ${inc.requiresRestartOf[0]} terinfeksi backdoor! Jalankan 'backdoor purge ${inc.requiresRestartOf[0]}' (atau pasang xApp 'zero-trust-guard') SEBELUM restart.`,
        ],
      };
    }
    return inc;
  };

  let built: IncidentGoal;

  switch (type) {
    case 'AMF_CRASH': {
      const needsHeartbeatFix = rng.next() > 0.35;
      built = {
        id: `INC-${indexTag}-AMF`,
        type: 'AMF_CRASH',
        targetNode: 'amf',
        title: 'AMF Core Process Crash',
        description: needsHeartbeatFix
          ? 'AMF crash berulang akibat nilai SCTP heartbeat terlalu agresif.'
          : 'AMF mengalami OOM killer dan berhenti melayani pesan NGAP.',
        symptoms: ['Node amf berstatus DOWN', 'Registrasi UE gagal menyeluruh'],
        hints: needsHeartbeatFix
          ? [
              'Cek `logs amf` untuk melihat batas heartbeat SCTP yang memicu crash.',
              'Jalankan `config set amf.sctp_heartbeat 5000` untuk menstabilkan timer.',
              'Akhiri dengan `restart amf`.',
            ]
          : [
              'Cek `status` dan `logs amf` untuk memastikan proses amf-core mati.',
              'Tidak ada config korup—proses mati karena lonjakan sesi.',
              'Jalankan `restart amf`.',
            ],
        resolved: false,
        expectedConfigFixes: needsHeartbeatFix
          ? [{ key: 'amf.sctp_heartbeat', validValues: ['5000'] }]
          : undefined,
        requiresRestartOf: ['amf'],
      };
      break;
    }

    case 'GNB_DOWN': {
      const target: ComponentId = rng.pick(['gnb_01', 'gnb_02']);
      const portDrift = rng.next() > 0.4;
      built = {
        id: `INC-${indexTag}-GNB`,
        type: 'GNB_DOWN',
        targetNode: target,
        title: `${target.toUpperCase()} Link Failure`,
        description: portDrift
          ? `Node ${target} terputus dari CU-CP karena port F1-C berubah.`
          : `Node ${target} mengalami hang pada baseband scheduler.`,
        symptoms: [`${target} berstatus DOWN`, `Ping ke ${target} RTO`],
        hints: portDrift
          ? [
              `Periksa \`logs ${target}\` dan \`config show ${target}\`.`,
              `Port F1-C yang benar adalah 38472: \`config set ${target}.f1_port 38472\`.`,
              `Jalankan \`restart ${target}\`.`,
            ]
          : [
              `Cek \`logs ${target}\` dan \`ping ${target}\`.`,
              `Baseband unit mengalami deadlock.`,
              `Jalankan \`restart ${target}\`.`,
            ],
        resolved: false,
        expectedConfigFixes: portDrift
          ? [{ key: `${target}.f1_port`, validValues: ['38472'] }]
          : undefined,
        requiresRestartOf: [target],
      };
      break;
    }

    case 'UE_FLOOD': {
      const count = rng.int(2, 3);
      const rogueIds = Array.from({ length: count }, (_, idx) => `UE-9${rng.int(10, 89)}${idx}`);
      const target: ComponentId = rng.pick(['gnb_01', 'gnb_02']);
      built = {
        id: `INC-${indexTag}-FLOOD`,
        type: 'UE_FLOOD',
        targetNode: target,
        title: 'Rogue UE RACH Storm',
        description: `${count} UE nakal membanjiri RACH di ${target}, menguras kapasitas PRB.`,
        symptoms: [`PRB Utilization ${target} > 92%`, 'Lonjakan latency akses radio'],
        hints: [
          `Cek \`logs ${target}\` atau \`grep RACH\` untuk melihat pelaku banjir sinyal.`,
          'Jalankan `ue list` dan cari UE dengan state FLOOD serta RACH/s ribuan.',
          `Detach semua rogue UE: ${rogueIds.map((id) => `ue detach ${id}`).join(', ')}.`,
        ],
        resolved: false,
        rogueUeIds: rogueIds,
      };
      break;
    }

    case 'RF_INTERFERENCE': {
      const cleanPci = String(rng.pick([108, 216, 324]));
      built = {
        id: `INC-${indexTag}-RF`,
        type: 'RF_INTERFERENCE',
        targetNode: 'ru_01',
        title: 'Fronthaul RF Interference',
        description: `Terjadi tabrakan PCI dan interferensi uplink di ru_01. PCI bersih tersedia: ${cleanPci}.`,
        symptoms: ['ru_01 DEGRADED, SINR drop & BLER tinggi', 'Packet loss meningkat'],
        hints: [
          'Periksa `logs ru_01` untuk mengetahui nilai PCI bebas interferensi.',
          `Set PCI baru \`config set ru_01.pci ${cleanPci}\` dan aktifkan \`ric control interference_mitigation on\`.`,
          'Pastikan xApp `interference-guard` terpasang (`xapp install interference-guard`).',
        ],
        resolved: false,
        expectedConfigFixes: [{ key: 'ru_01.pci', validValues: [cleanPci] }],
        expectedRicControls: [{ param: 'interference_mitigation', validValues: ['on'] }],
        requiredXApp: 'interference-guard',
      };
      break;
    }

    case 'SUBSCRIBER_MISCONFIG': {
      const imsi = `5101000${rng.int(100, 999)}`;
      const expectedSlice = rng.pick(['eMBB-1', 'URLLC-2', 'mMTC-3']);
      const expectedDnn = expectedSlice === 'URLLC-2' ? 'ims' : expectedSlice === 'mMTC-3' ? 'iot' : 'internet';
      built = {
        id: `INC-${indexTag}-SUB`,
        type: 'SUBSCRIBER_MISCONFIG',
        targetNode: 'smf',
        title: 'Subscriber Profile Corrupted',
        description: `IMSI ${imsi} gagal membuat PDU Session karena profil slice di database korup.`,
        symptoms: ['SMF mencatat error PDU Session Reject berulang'],
        hints: [
          'Cek `logs smf` untuk melihat IMSI, slice, dan DNN yang diminta.',
          'Jalankan `subscriber list` untuk memverifikasi entri yang MISCONFIGURED.',
          `Perbaiki dengan \`subscriber add ${imsi} ${expectedSlice} ${expectedDnn}\`.`,
        ],
        resolved: false,
        expectedSubscriberFix: { imsi, slice: expectedSlice, dnn: expectedDnn },
      };
      break;
    }

    case 'E2_DISCONNECT': {
      built = {
        id: `INC-${indexTag}-E2`,
        type: 'E2_DISCONNECT',
        targetNode: 'e2_node',
        title: 'E2AP Interface Timeout',
        description: 'Koneksi E2 antara Near-RT RIC dan e2_node terputus akibat mismatch port & timer.',
        symptoms: ['e2_node DOWN', 'near_rt_ric kehilangan telemetry KPM'],
        hints: [
          'Cek `logs near_rt_ric` dan `logs e2_node`.',
          'Set `config set e2_node.e2_port 36421` dan `ric control e2_reconnect true`.',
          'Lalu jalankan `restart e2_node`.',
        ],
        resolved: false,
        expectedConfigFixes: [{ key: 'e2_node.e2_port', validValues: ['36421'] }],
        expectedRicControls: [{ param: 'e2_reconnect', validValues: ['true'] }],
        requiresRestartOf: ['e2_node'],
      };
      break;
    }

    case 'XAPP_ERROR': {
      const faulty = rng.pick(['legacy-scheduler', 'rogue-telemetry']);
      const replacement = rng.pick(['qos-optimizer', 'traffic-steer']);
      built = {
        id: `INC-${indexTag}-XAPP`,
        type: 'XAPP_ERROR',
        targetNode: 'near_rt_ric',
        title: `Faulty xApp Crash Loop (${faulty})`,
        description: `xApp '${faulty}' memicu memory leak di Near-RT RIC dan perlu diganti dengan '${replacement}'.`,
        symptoms: ['near_rt_ric CPU > 90%', 'Log RIC dipenuhi segfault xApp'],
        hints: [
          'Cek `logs near_rt_ric` dan `xapp list` untuk melihat xApp yang CRASHED.',
          `Hapus modul rusak dengan \`xapp remove ${faulty}\`.`,
          `Pasang modul pengganti dengan \`xapp install ${replacement}\`.`,
        ],
        resolved: false,
        forbiddenXApp: faulty,
        requiredXApp: replacement,
      };
      break;
    }

    case 'UPF_OVERLOAD': {
      built = {
        id: `INC-${indexTag}-UPF`,
        type: 'UPF_OVERLOAD',
        targetNode: 'upf',
        title: 'UPF GTP-U Buffer Overflow',
        description: 'User Plane Function kehabisan worker GTP-U sehingga paket data pengguna terbuang.',
        symptoms: ['upf CRIT (CPU 97%)', 'Throughput anjlok & packet loss tinggi'],
        hints: [
          'Periksa `logs upf` untuk melihat kebutuhan worker dan throttle.',
          'Set `config set upf.gtp_workers 8` dan `ric control slice_throttle 75`.',
          'Terapkan perubahan dengan `restart upf`.',
        ],
        resolved: false,
        expectedConfigFixes: [{ key: 'upf.gtp_workers', validValues: ['8', '12', '16'] }],
        expectedRicControls: [{ param: 'slice_throttle', validValues: [75, 70, 65, 60] }],
        requiresRestartOf: ['upf'],
      };
      break;
    }

    case 'YAML_CORRUPT': {
      const variant = rng.pick([
        {
          node: 'smf' as ComponentId,
          key: 'smf.n4_subnet',
          valid: ['10.45.0.0/16'],
          label: 'SMF N4 Subnet Invalid',
        },
        {
          node: 'cu_cp' as ComponentId,
          key: 'cu_cp.cipher_algo',
          valid: ['NEA2', 'NEA1'],
          label: 'CU-CP Cipher Suite Invalid',
        },
        {
          node: 'amf' as ComponentId,
          key: 'amf.plmn_id',
          valid: ['510-10', '51010'],
          label: 'AMF PLMN YAML Corrupt',
        },
      ]);
      built = {
        id: `INC-${indexTag}-YAML`,
        type: 'YAML_CORRUPT',
        targetNode: variant.node,
        title: variant.label,
        description: `Konfigurasi YAML ${variant.node} korup pada kunci ${variant.key}.`,
        symptoms: [`${variant.node} berstatus CRIT`, 'Validasi config gagal saat startup'],
        hints: [
          `Cek \`logs ${variant.node}\` dan \`config show ${variant.node}\`.`,
          `Set nilai valid: \`config set ${variant.key} ${variant.valid[0]}\`.`,
          `Jalankan \`restart ${variant.node}\`.`,
        ],
        resolved: false,
        expectedConfigFixes: [{ key: variant.key, validValues: variant.valid }],
        requiresRestartOf: [variant.node],
      };
      break;
    }

    case 'DDOS_ATTACK': {
      const botIds = [`UE-99${rng.int(10, 49)}`, `UE-99${rng.int(50, 99)}`];
      built = {
        id: `INC-${indexTag}-DDOS`,
        type: 'DDOS_ATTACK',
        targetNode: 'upf',
        title: 'Botnet GTP-U DDoS Attack',
        description: 'Serangan DDoS terkoordinasi dari bot UE membanjiri UPF & Core.',
        symptoms: ['upf & amf CRIT', 'Packet loss > 35% & trafik anomali masif'],
        hints: [
          'Cek `logs upf` dan `ue list` untuk mendeteksi UE berstatus DDOS_BOT.',
          `Putuskan bot UE: ${botIds.map((id) => `ue detach ${id}`).join(', ')}.`,
          'Aktifkan proteksi: `xapp install ddos-shield` atau `ric control firewall_strict on`.',
        ],
        resolved: false,
        rogueUeIds: botIds,
        expectedRicControls: [{ param: 'firewall_strict', validValues: ['on'] }],
        requiredXApp: 'ddos-shield',
      };
      break;
    }
  }

  return withBackdoor({
    ...built,
    phase: options?.phase,
    isChainedFollowup: options?.isChainedFollowup,
  });
}

export function generateLevelScenario(
  level: number,
  mode: GameMode,
  adaptiveSkill: number,
  customSeed?: string
): LevelScenario {
  if (mode === 'CAMPAIGN' && level <= 5) {
    const handcrafted = getHandcraftedCampaignLevel(level, adaptiveSkill);
    if (handcrafted) return handcrafted;
  }

  const esc = getEscalationParams(level, adaptiveSkill);

  const seed =
    customSeed ||
    (mode === 'DAILY'
      ? getTodaySeedString()
      : mode === 'SURVIVAL'
      ? `SURV-${Date.now()}`
      : mode === 'SKIRMISH'
      ? `SKIRM-L${level}-${Date.now().toString(36).slice(-4)}`
      : `CMP-L${level}-${Math.floor(adaptiveSkill * 100)}`);

  const rng = new SeededRNG(seed);
  const difficultyFactor = Number(
    (esc.attackSpeedMultiplier * (esc.isBoss ? 1.2 : 1.0)).toFixed(2)
  );

  // Pick non-colliding initial incidents
  const shuffledTypes = rng.shuffle(ALL_INCIDENT_TYPES);
  const chosenInitial: IncidentGoal[] = [];
  const usedTargets = new Set<ComponentId>();

  const initialTargetCount =
    mode === 'DAILY' ? 3 : mode === 'SURVIVAL' ? 2 : esc.concurrentEnemies;

  for (const t of shuffledTypes) {
    if (chosenInitial.length >= initialTargetCount) break;
    const probe = createIncidentByType(
      t,
      new SeededRNG(`${seed}-init-${t}`),
      `${level}.${chosenInitial.length + 1}`,
      { hasBackdoorRespawn: esc.hasBackdoorRespawn, phase: 1 }
    );
    if (!usedTargets.has(probe.targetNode) || chosenInitial.length === initialTargetCount - 1) {
      usedTargets.add(probe.targetNode);
      chosenInitial.push(probe);
    }
  }

  // Build chained followup queue (for Black Hat+ and multi-phase Bosses)
  const chainedQueue: IncidentGoal[] = [];
  const chainCount = mode === 'SURVIVAL' ? 0 : esc.chainedEnemies;
  if (chainCount > 0) {
    const chainShuffled = rng.shuffle(ALL_INCIDENT_TYPES);
    for (let i = 0; i < chainCount; i++) {
      const t = chainShuffled[i % chainShuffled.length];
      chainedQueue.push(
        createIncidentByType(t, rng, `${level}.C${i + 1}`, {
          hasBackdoorRespawn: esc.hasBackdoorRespawn,
          phase: i + 2,
          isChainedFollowup: true,
        })
      );
    }
  }

  const timeLimitSec = mode === 'SURVIVAL' ? 9999 : esc.timeLimitSec;

  const titleTag = esc.isBoss
    ? `[BOSS EVENT · ${esc.bossPhasesTotal} FASE]`
    : esc.isBreather
    ? `[JEDA NAPAS]`
    : `[${esc.tier.name.toUpperCase()}]`;

  const titlePrefix =
    mode === 'DAILY'
      ? `Daily Crisis (${getTodaySeedString()})`
      : mode === 'SURVIVAL'
      ? 'Endless Ops Survival'
      : `Lv.${level} ${titleTag}`;

  let briefing = `Ancaman Tier ${esc.tier.name}: ${chosenInitial.length} vektor aktif`;
  if (chainedQueue.length > 0) {
    briefing += ` + ${chainedQueue.length} gelombang serangan berantai terdeteksi.`;
  } else {
    briefing += '.';
  }
  if (esc.isBoss) {
    briefing = `BOSS ALERT! Serangan terkoordinasi ${esc.bossPhasesTotal} fase menyerang seluruh O-RAN. Menetralkan musuh akan memicu fase lanjutan!`;
  } else if (esc.isBreather) {
    briefing = `Jeda Napas (Level Pemulihan): Intensitas musuh lebih rendah tanpa gangguan terminal acak. Manfaatkan untuk memulihkan momentum.`;
  } else if (mode === 'SURVIVAL') {
    briefing = 'Mode Endless Survival aktif. Gelombang insiden terus datang—pertahankan SLA dan Server Integrity di atas 0%!';
  }

  return {
    level,
    mode,
    seed,
    title: `${titlePrefix}: ${chosenInitial[0].title}`,
    briefing,
    timeLimitSec,
    slaDrainPerSec: esc.slaDrainPerSec,
    integrityDrainPerSec: esc.integrityDrainPerSec,
    difficultyFactor,
    attackSpeedMultiplier: esc.attackSpeedMultiplier,
    tier: esc.tier,
    isBoss: esc.isBoss,
    bossPhasesTotal: esc.bossPhasesTotal,
    isBreather: esc.isBreather,
    isTutorial: false,
    incidents: chosenInitial,
    chainedQueue,
  };
}
