import {
  ComponentId,
  ConfigEntry,
  IncidentGoal,
  LevelScenario,
  LogEntry,
  LogSeverity,
  NodeHealth,
  NodeState,
  RicControlParams,
  SimulationState,
  SubscriberRecord,
  UEClient,
  XAppModule,
} from '../types/oran';
import { getEscalationParams } from './escalation';
import { createIncidentByType } from './generator';
import { SeededRNG } from './prng';
import { XAPP_CATALOG } from './progression';

export const COMPONENT_IDS: ComponentId[] = [
  'amf',
  'smf',
  'upf',
  'near_rt_ric',
  'e2_node',
  'cu_cp',
  'du_01',
  'ru_01',
  'gnb_01',
  'gnb_02',
];

function nowTimestamp(offsetSec = 0): string {
  const d = new Date(Date.now() + offsetSec * 1000);
  return d.toTimeString().slice(0, 8);
}

function obfuscateText(text: string): string {
  // Lightly disguise keywords with hex/redact hints so forensics reveals full text
  return text
    .replace(/expected:/gi, 'exp~0x:')
    .replace(/510-10/g, '51*-**')
    .replace(/38472/g, '384**')
    .replace(/36421/g, '364**')
    .replace(/5000/g, '5***');
}

function makeLog(
  component: LogEntry['component'],
  severity: LogSeverity,
  message: string,
  offsetSec = 0,
  opts?: { isDecoy?: boolean; sourceIp?: string; obfuscate?: boolean }
): LogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: nowTimestamp(offsetSec),
    component,
    severity,
    message,
    isDecoy: opts?.isDecoy ?? false,
    sourceIp: opts?.sourceIp ?? '10.10.0.1',
    obfuscatedMessage: opts?.obfuscate ? obfuscateText(message) : undefined,
  };
}

function buildInitialNodes(): Record<ComponentId, NodeState> {
  const base = (
    id: ComponentId,
    label: string,
    layer: NodeState['layer'],
    ip: string,
    port: number,
    cpu: number,
    memory: number,
    latencyMs: number
  ): NodeState => ({
    id,
    label,
    layer,
    ip,
    port,
    health: 'UP',
    cpu,
    memory,
    latencyMs,
    packetLoss: 0.04,
    uptimeSec: 18000,
    restartedCount: 0,
    dirtyConfig: false,
    hasBackdoor: false,
    logsWiped: false,
  });

  return {
    amf: base('amf', 'AMF Core', 'CORE', '10.10.1.10', 38412, 24, 42, 6),
    smf: base('smf', 'SMF Core', 'CORE', '10.10.1.11', 8805, 21, 38, 7),
    upf: base('upf', 'UPF Gateway', 'CORE', '10.10.1.20', 2152, 31, 48, 5),
    near_rt_ric: base('near_rt_ric', 'Near-RT RIC', 'RIC', '10.20.2.5', 36421, 28, 51, 9),
    e2_node: base('e2_node', 'E2 Term Node', 'RIC', '10.20.2.12', 36421, 18, 34, 8),
    cu_cp: base('cu_cp', 'O-CU-CP', 'RAN', '10.30.3.10', 38472, 22, 36, 4),
    du_01: base('du_01', 'O-DU-01', 'RAN', '10.30.3.21', 38472, 35, 44, 3),
    ru_01: base('ru_01', 'O-RU-01', 'RAN', '10.30.3.31', 319, 29, 28, 2),
    gnb_01: base('gnb_01', 'gNB Cell-01', 'RAN', '10.30.4.101', 38472, 37, 46, 4),
    gnb_02: base('gnb_02', 'gNB Cell-02', 'RAN', '10.30.4.102', 38472, 33, 43, 5),
  };
}

function buildInitialConfigs(): Record<string, ConfigEntry> {
  const entries: ConfigEntry[] = [
    { key: 'amf.plmn_id', component: 'amf', value: '510-10', validHint: '510-10' },
    { key: 'amf.sctp_heartbeat', component: 'amf', value: '5000', validHint: '5000 (ms)' },
    { key: 'amf.max_sessions', component: 'amf', value: '4096', validHint: '4096' },
    { key: 'smf.n4_subnet', component: 'smf', value: '10.45.0.0/16', validHint: '10.45.0.0/16' },
    { key: 'smf.default_dnn', component: 'smf', value: 'internet', validHint: 'internet' },
    { key: 'upf.gtp_workers', component: 'upf', value: '8', validHint: '8..16' },
    { key: 'upf.n3_mtu', component: 'upf', value: '1500', validHint: '1500' },
    { key: 'near_rt_ric.e2_port', component: 'near_rt_ric', value: '36421', validHint: '36421' },
    { key: 'e2_node.e2_port', component: 'e2_node', value: '36421', validHint: '36421' },
    { key: 'cu_cp.cipher_algo', component: 'cu_cp', value: 'NEA2', validHint: 'NEA2' },
    { key: 'du_01.prach_config', component: 'du_01', value: 'idx_16', validHint: 'idx_16' },
    { key: 'ru_01.pci', component: 'ru_01', value: '108', validHint: '108 / 216 / 324' },
    { key: 'gnb_01.f1_port', component: 'gnb_01', value: '38472', validHint: '38472' },
    { key: 'gnb_02.f1_port', component: 'gnb_02', value: '38472', validHint: '38472' },
  ];
  const map: Record<string, ConfigEntry> = {};
  for (const e of entries) map[e.key] = e;
  return map;
}

function buildInitialSubscribers(): SubscriberRecord[] {
  return [
    { imsi: '5101000001', msisdn: '+62811000001', slice: 'eMBB-1', dnn: 'internet', status: 'ACTIVE' },
    { imsi: '5101000002', msisdn: '+62811000002', slice: 'URLLC-2', dnn: 'ims', status: 'ACTIVE' },
    { imsi: '5101000003', msisdn: '+62811000003', slice: 'mMTC-3', dnn: 'iot', status: 'ACTIVE' },
    { imsi: '5101000004', msisdn: '+62811000004', slice: 'eMBB-1', dnn: 'internet', status: 'ACTIVE' },
  ];
}

function buildInitialUEs(level: number, rng: SeededRNG): UEClient[] {
  const count = Math.min(48, 8 + Math.floor(level * 1.3));
  const list: UEClient[] = [];
  for (let i = 0; i < count; i++) {
    const num = 1001 + i;
    list.push({
      id: `UE-${num}`,
      imsi: `5101000${String(100 + i).padStart(3, '0')}`,
      cellId: i % 2 === 0 ? 'gnb_01' : 'gnb_02',
      sinrDb: rng.int(14, 28),
      rachRate: rng.int(1, 4),
      throughputMbps: rng.int(45, 180),
      slice: i % 5 === 0 ? 'URLLC-2' : 'eMBB-1',
      state: 'CONNECTED',
      isRogue: false,
    });
  }
  return list;
}

function buildInitialXApps(): XAppModule[] {
  return [
    {
      name: 'kpimon-xapp',
      version: '2.1.0',
      state: 'RUNNING',
      cpuImpact: 6,
      description: XAPP_CATALOG[0].description,
    },
  ];
}

export function applyIncidentToState(
  state: SimulationState,
  incident: IncidentGoal
): void {
  const { nodes, configs, ues, subscribers, xapps, logs, scenario } = state;
  const shouldObfuscate = scenario.level >= 11 && !scenario.isBreather;

  if (incident.requiresBackdoorPurge) {
    nodes[incident.requiresBackdoorPurge].hasBackdoor = true;
    logs.unshift(
      makeLog(
        incident.requiresBackdoorPurge,
        'WARN',
        `PERSISTENT ROOTKIT/BACKDOOR terdeteksi di ${incident.requiresBackdoorPurge}. Gunakan 'backdoor purge ${incident.requiresBackdoorPurge}' sebelum restart!`,
        -1
      )
    );
  }

  switch (incident.type) {
    case 'AMF_CRASH': {
      nodes.amf.health = 'DOWN';
      nodes.amf.cpu = 0;
      nodes.amf.latencyMs = 999;
      nodes.amf.packetLoss = 100;
      if (incident.expectedConfigFixes?.some((f) => f.key === 'amf.sctp_heartbeat')) {
        configs['amf.sctp_heartbeat'].value = '100';
        configs['amf.sctp_heartbeat'].isCorrupt = true;
        logs.unshift(
          makeLog(
            'amf',
            'CRIT',
            'NGAP SCTP watchdog abort: amf.sctp_heartbeat=100ms below minimum (expected: 5000). Fix config & restart amf.',
            -4,
            { obfuscate: shouldObfuscate }
          )
        );
      } else {
        logs.unshift(
          makeLog(
            'amf',
            'CRIT',
            'systemd: amf-core.service terminated with SIGKILL (code=137). Manual restart amf required.',
            -3,
            { obfuscate: shouldObfuscate }
          )
        );
      }
      break;
    }

    case 'GNB_DOWN': {
      const target = incident.targetNode;
      nodes[target].health = 'DOWN';
      nodes[target].cpu = 0;
      nodes[target].latencyMs = 999;
      nodes[target].packetLoss = 100;
      if (incident.expectedConfigFixes?.some((f) => f.key === `${target}.f1_port`)) {
        configs[`${target}.f1_port`].value = '38470';
        configs[`${target}.f1_port`].isCorrupt = true;
        logs.unshift(
          makeLog(
            target,
            'CRIT',
            `F1-C handshake to cu_cp failed: ${target}.f1_port=38470 rejected (expected: 38472). Update config & restart ${target}.`,
            -4,
            { obfuscate: shouldObfuscate }
          )
        );
      } else {
        logs.unshift(
          makeLog(
            target,
            'CRIT',
            `Baseband scheduler deadlock on ${target}. Restart ${target} to recover cell carrier.`,
            -3,
            { obfuscate: shouldObfuscate }
          )
        );
      }
      break;
    }

    case 'UE_FLOOD': {
      const target = incident.targetNode;
      nodes[target].health = 'CRIT';
      nodes[target].cpu = 92;
      nodes[target].latencyMs = 148;
      nodes[target].packetLoss = 18;
      nodes.du_01.health = 'DEGRADED';
      nodes.du_01.cpu = 84;
      const rogueIds = incident.rogueUeIds ?? ['UE-9041', 'UE-9042'];
      rogueIds.forEach((id, idx) => {
        ues.unshift({
          id,
          imsi: `5101099${String(41 + idx).padStart(3, '0')}`,
          cellId: target === 'gnb_02' ? 'gnb_02' : 'gnb_01',
          sinrDb: 4,
          rachRate: 6900 + idx * 1120,
          throughputMbps: 0,
          slice: 'eMBB-1',
          state: 'FLOOD',
          isRogue: true,
        });
      });
      logs.unshift(
        makeLog(
          target,
          'CRIT',
          `RACH preamble storm detected from [${rogueIds.join(', ')}] (>7000 req/s)! Detach rogue UEs via 'ue detach <id>'.`,
          -2,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }

    case 'RF_INTERFERENCE': {
      nodes.ru_01.health = 'DEGRADED';
      nodes.ru_01.latencyMs = 48;
      nodes.ru_01.packetLoss = 26;
      nodes.du_01.health = 'DEGRADED';
      const fixPci = incident.expectedConfigFixes?.find((f) => f.key === 'ru_01.pci')?.validValues[0];
      if (fixPci) {
        configs['ru_01.pci'].value = '000';
        configs['ru_01.pci'].isCorrupt = true;
      }
      logs.unshift(
        makeLog(
          'ru_01',
          'ERR',
          `Severe co-channel RF interference (SINR=-2dB, BLER=34%). ${
            fixPci ? `Set ru_01.pci=${fixPci}, ` : ''
          }enable RIC interference_mitigation=on, and ensure xApp 'interference-guard' is running.`,
          -3,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }

    case 'SUBSCRIBER_MISCONFIG': {
      const fix = incident.expectedSubscriberFix ?? {
        imsi: '5101000042',
        slice: 'eMBB-1',
        dnn: 'internet',
      };
      const existing = subscribers.find((s) => s.imsi === fix.imsi);
      if (existing) {
        existing.slice = 'INVALID_SLICE';
        existing.status = 'MISCONFIGURED';
      } else {
        subscribers.unshift({
          imsi: fix.imsi,
          msisdn: '+62811009942',
          slice: 'INVALID_SLICE',
          dnn: 'broken_dnn',
          status: 'MISCONFIGURED',
        });
      }
      nodes.smf.health = 'DEGRADED';
      nodes.smf.cpu = 64;
      logs.unshift(
        makeLog(
          'smf',
          'ERR',
          `PDU Session Reject for IMSI ${fix.imsi}: invalid slice/DNN. Expected slice='${fix.slice}', dnn='${fix.dnn ?? 'internet'}'.`,
          -3,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }

    case 'E2_DISCONNECT': {
      nodes.e2_node.health = 'DOWN';
      nodes.e2_node.latencyMs = 999;
      nodes.near_rt_ric.health = 'DEGRADED';
      configs['e2_node.e2_port'].value = '36499';
      configs['e2_node.e2_port'].isCorrupt = true;
      logs.unshift(
        makeLog(
          'near_rt_ric',
          'CRIT',
          'E2AP subscription lost to e2_node! Check e2_node.e2_port (expected: 36421), set ric e2_reconnect=true, then restart e2_node.',
          -3,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }

    case 'XAPP_ERROR': {
      const faulty = incident.forbiddenXApp ?? 'legacy-scheduler';
      const replacement = incident.requiredXApp ?? 'qos-optimizer';
      nodes.near_rt_ric.health = 'CRIT';
      nodes.near_rt_ric.cpu = 94;
      if (!xapps.some((x) => x.name === faulty)) {
        xapps.push({
          name: faulty,
          version: '0.9-bad',
          state: 'CRASHED',
          cpuImpact: 62,
          description: 'Deprecated faulty xApp causing segfault loop',
        });
      }
      logs.unshift(
        makeLog(
          'near_rt_ric',
          'CRIT',
          `xApp '${faulty}' segfault loop (CPU 94%). Remove '${faulty}' and install '${replacement}'.`,
          -2,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }

    case 'UPF_OVERLOAD': {
      nodes.upf.health = 'CRIT';
      nodes.upf.cpu = 97;
      nodes.upf.packetLoss = 24;
      nodes.upf.latencyMs = 112;
      configs['upf.gtp_workers'].value = '2';
      configs['upf.gtp_workers'].isCorrupt = true;
      logs.unshift(
        makeLog(
          'upf',
          'CRIT',
          'N3 GTP-U ring buffer overflow (upf.gtp_workers=2, required: 8). Set workers=8, ric slice_throttle=75, then restart upf.',
          -2,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }

    case 'YAML_CORRUPT': {
      const fix = incident.expectedConfigFixes?.[0];
      const target = incident.targetNode;
      nodes[target].health = 'CRIT';
      nodes[target].packetLoss = 30;
      if (fix) {
        configs[fix.key].value = fix.key === 'amf.plmn_id' ? '000-XX' : 'INVALID_YAML_VAL';
        configs[fix.key].isCorrupt = true;
        logs.unshift(
          makeLog(
            target,
            'CRIT',
            `YAML schema validation error: ${fix.key}='${configs[fix.key].value}' invalid (expected: ${fix.validValues[0]}). Fix & restart ${target}.`,
            -3,
            { obfuscate: shouldObfuscate }
          )
        );
      }
      break;
    }

    case 'DDOS_ATTACK': {
      nodes.upf.health = 'CRIT';
      nodes.upf.cpu = 95;
      nodes.upf.packetLoss = 38;
      nodes.amf.health = 'DEGRADED';
      nodes.amf.cpu = 82;
      const botIds = incident.rogueUeIds ?? ['UE-9910', 'UE-9955'];
      botIds.forEach((id, idx) => {
        ues.unshift({
          id,
          imsi: `5101088${String(10 + idx).padStart(3, '0')}`,
          cellId: idx % 2 === 0 ? 'gnb_01' : 'gnb_02',
          sinrDb: 11,
          rachRate: 4100 + idx * 900,
          throughputMbps: 920,
          slice: 'eMBB-1',
          state: 'DDOS_BOT',
          isRogue: true,
        });
      });
      logs.unshift(
        makeLog(
          'upf',
          'CRIT',
          `Volumetric GTP-U DDoS from bot UEs [${botIds.join(', ')}]! Detach bot UEs and activate firewall_strict=on or install xApp 'ddos-shield'.`,
          -1,
          { obfuscate: shouldObfuscate }
        )
      );
      break;
    }
  }
}

function injectDecoyLogs(state: SimulationState, rng: SeededRNG) {
  if (state.scenario.level < 26 || state.scenario.isBreather) return;
  const healthyNodes = COMPONENT_IDS.filter((id) => state.nodes[id].health === 'UP');
  const pool = healthyNodes.length > 0 ? healthyNodes : COMPONENT_IDS;
  const targetA = rng.pick(pool);
  const targetB = rng.pick(pool);
  state.logs.unshift(
    makeLog(
      targetA,
      'CRIT',
      `[SPOOFED?] Kernel panic shadow alert on ${targetA}: GTP checksum mismatch (src=192.0.2.77)`,
      -1,
      { isDecoy: true, sourceIp: '192.0.2.77' }
    ),
    makeLog(
      targetB,
      'ERR',
      `Phantom BGP route hijack detected on ${targetB} (src=198.51.100.99) — verify via 'status' or 'forensics'`,
      -2,
      { isDecoy: true, sourceIp: '198.51.100.99' }
    )
  );
}

export function createSimulationState(scenario: LevelScenario): SimulationState {
  const rng = new SeededRNG(scenario.seed);
  const esc = getEscalationParams(scenario.level, scenario.difficultyFactor);
  const nodes = buildInitialNodes();
  const configs = buildInitialConfigs();
  const subscribers = buildInitialSubscribers();
  const ues = buildInitialUEs(scenario.level, rng);
  const xapps = buildInitialXApps();

  const ricParams: RicControlParams = {
    interference_mitigation: 'off',
    rach_backoff: 4,
    tx_power_offset: 0,
    e2_reconnect: 'false',
    slice_throttle: 100,
    firewall_strict: 'off',
  };

  const initialLogs: LogEntry[] = [
    makeLog('kernel', 'INFO', `O-RAN Cluster booted [${scenario.tier.name}] (seed=${scenario.seed})`, -25),
    makeLog('ric_mgr', 'INFO', 'Near-RT RIC E2SM-KPM telemetry stream initialized', -18),
    makeLog('amf', 'INFO', 'NGAP interface bound to 10.10.1.10:38412', -15),
    makeLog('smf', 'INFO', 'PFCP N4 association established with UPF', -12),
    makeLog('cu_cp', 'INFO', 'O-CU-CP F1-C listener active on port 38472', -10),
  ];

  const state: SimulationState = {
    scenario: {
      ...scenario,
      incidents: scenario.incidents.map((inc) => ({ ...inc, resolved: false })),
      chainedQueue: scenario.chainedQueue.map((inc) => ({ ...inc, resolved: false })),
    },
    nodes,
    ues,
    subscribers,
    xapps,
    configs,
    ricParams,
    logs: initialLogs,
    metrics: {
      latencyMs: 12,
      throughputMbps: 1420,
      packetLossPct: 0.2,
      prbUtilPct: 38,
      activeUeCount: ues.length,
      peakCpuPct: 37,
      slaHealth: 100,
      serverIntegrity: 100,
    },
    elapsedSec: 0,
    commandsExecuted: 0,
    invalidCommands: 0,
    hintsUsed: 0,
    survivalWavesCleared: 0,
    nextWaveAtSec: 38,
    nextChaosAtSec: esc.chaosIntervalSec,
    terminalLagMs: 0,
    scrambleUntilSec: 0,
    lockedQuickCommands: {},
    activeDisruptions: [],
    bossPhaseCurrent: 1,
    tacticCounts: {},
    adaptiveCounterActive: false,
    glitchTrigger: 1,
    isCompleted: false,
    isFailed: false,
  };

  for (const inc of state.scenario.incidents) {
    applyIncidentToState(state, inc);
  }

  injectDecoyLogs(state, rng);
  recomputeMetrics(state, 0);
  return state;
}

export function isIncidentResolved(state: SimulationState, inc: IncidentGoal): boolean {
  if (inc.expectedConfigFixes) {
    for (const fix of inc.expectedConfigFixes) {
      const current = state.configs[fix.key]?.value ?? '';
      if (!fix.validValues.includes(current)) {
        return false;
      }
    }
  }

  // Backdoor must be purged (or zero-trust-guard running)
  if (inc.requiresBackdoorPurge) {
    const hasZeroTrust = state.xapps.some((x) => x.name === 'zero-trust-guard' && x.state === 'RUNNING');
    if (state.nodes[inc.requiresBackdoorPurge]?.hasBackdoor && !hasZeroTrust) {
      return false;
    }
  }

  if (inc.requiresRestartOf) {
    for (const nodeId of inc.requiresRestartOf) {
      const node = state.nodes[nodeId];
      if (!node || node.health === 'DOWN' || node.health === 'RESTARTING' || node.dirtyConfig || node.restartedCount === 0) {
        return false;
      }
    }
  }

  if (inc.rogueUeIds) {
    for (const ueId of inc.rogueUeIds) {
      const ue = state.ues.find((u) => u.id === ueId);
      if (ue && ue.state !== 'DETACHED') {
        return false;
      }
    }
  }

  if (inc.expectedSubscriberFix) {
    const sub = state.subscribers.find((s) => s.imsi === inc.expectedSubscriberFix!.imsi);
    if (
      !sub ||
      sub.status !== 'ACTIVE' ||
      sub.slice !== inc.expectedSubscriberFix.slice ||
      (inc.expectedSubscriberFix.dnn && sub.dnn !== inc.expectedSubscriberFix.dnn)
    ) {
      return false;
    }
  }

  if (inc.forbiddenXApp) {
    if (state.xapps.some((x) => x.name === inc.forbiddenXApp)) {
      return false;
    }
  }

  if (inc.type === 'DDOS_ATTACK') {
    const hasShield = state.xapps.some((x) => x.name === 'ddos-shield' && x.state === 'RUNNING');
    const hasFirewall = state.ricParams.firewall_strict === 'on';
    if (!hasShield && !hasFirewall) {
      return false;
    }
  } else {
    if (inc.requiredXApp) {
      const xapp = state.xapps.find((x) => x.name === inc.requiredXApp && x.state === 'RUNNING');
      if (!xapp) return false;
    }
    if (inc.expectedRicControls) {
      for (const ctrl of inc.expectedRicControls) {
        const val = state.ricParams[ctrl.param];
        if (!ctrl.validValues.includes(val)) {
          return false;
        }
      }
    }
  }

  return true;
}

export function evaluateAndHealState(state: SimulationState): {
  resolvedTitles: string[];
  chainedTriggeredTitles: string[];
} {
  const resolvedTitles: string[] = [];
  const chainedTriggeredTitles: string[] = [];

  for (const inc of state.scenario.incidents) {
    const wasResolved = inc.resolved;
    const nowResolved = isIncidentResolved(state, inc);
    inc.resolved = nowResolved;

    if (!wasResolved && nowResolved) {
      resolvedTitles.push(inc.title);
      for (const id of COMPONENT_IDS) {
        const stillAffected = state.scenario.incidents.some(
          (other) => !other.resolved && other.targetNode === id
        );
        if (!stillAffected && (id === inc.targetNode || id === 'du_01' || id === 'near_rt_ric')) {
          state.nodes[id].health = 'UP';
          state.nodes[id].cpu = 26;
          state.nodes[id].latencyMs = 6;
          state.nodes[id].packetLoss = 0.05;
        }
      }
      state.logs.unshift(
        makeLog(inc.targetNode, 'INFO', `RESOLVED: ${inc.title} — telemetry nominal.`)
      );

      // Chained Attack / Boss Next Phase!
      if (state.scenario.chainedQueue.length > 0) {
        const nextChain = state.scenario.chainedQueue.shift()!;
        state.scenario.incidents.push(nextChain);
        applyIncidentToState(state, nextChain);
        state.bossPhaseCurrent = Math.min(
          state.scenario.bossPhasesTotal,
          state.bossPhaseCurrent + 1
        );
        state.glitchTrigger += 1;
        chainedTriggeredTitles.push(nextChain.title);
        state.logs.unshift(
          makeLog(
            'kernel',
            'CRIT',
            `SERANGAN BERANTAI AKTIF: ${nextChain.title} (${nextChain.targetNode}) baru saja dipicu!`
          )
        );
      }
    }
  }

  if (
    state.scenario.mode !== 'SURVIVAL' &&
    state.scenario.incidents.every((inc) => inc.resolved) &&
    state.scenario.chainedQueue.length === 0
  ) {
    state.isCompleted = true;
  }

  return { resolvedTitles, chainedTriggeredTitles };
}

export function recomputeMetrics(state: SimulationState, tickSeed = 0): void {
  const nodeValues = Object.values(state.nodes);
  const activeUEs = state.ues.filter((u) => u.state !== 'DETACHED');
  const rogueCount = activeUEs.filter((u) => u.isRogue).length;

  const downCount = nodeValues.filter((n) => n.health === 'DOWN').length;
  const critCount = nodeValues.filter((n) => n.health === 'CRIT').length;
  const degradedCount = nodeValues.filter((n) => n.health === 'DEGRADED').length;

  const jitter = Math.sin(tickSeed * 1.7) * 2.5;
  const baseLatency =
    9 +
    downCount * 42 +
    critCount * 28 +
    degradedCount * 14 +
    rogueCount * 18 +
    Math.max(0, jitter);

  const packetLoss = Math.min(
    99.9,
    Math.max(
      0.04,
      0.1 + downCount * 18 + critCount * 9.5 + degradedCount * 4.2 + rogueCount * 5
    )
  );

  const prbUtil = Math.min(
    99,
    Math.max(18, 30 + activeUEs.length * 1.1 + rogueCount * 22 + degradedCount * 8)
  );

  const throughput = Math.max(
    40,
    Math.round(1650 - downCount * 420 - critCount * 260 - degradedCount * 120 - rogueCount * 180 + jitter * 12)
  );

  const peakCpu = Math.min(
    100,
    Math.max(...nodeValues.map((n) => n.cpu), rogueCount > 0 ? 92 : 34)
  );

  state.metrics = {
    ...state.metrics,
    latencyMs: Number(baseLatency.toFixed(1)),
    throughputMbps: throughput,
    packetLossPct: Number(packetLoss.toFixed(1)),
    prbUtilPct: Math.round(prbUtil),
    activeUeCount: activeUEs.length,
    peakCpuPct: Math.round(peakCpu),
  };
}

export function tickSimulation(state: SimulationState, dtSec: number): SimulationState {
  if (state.isCompleted || state.isFailed) return state;

  const next: SimulationState = {
    ...state,
    nodes: { ...state.nodes },
    ues: [...state.ues],
    subscribers: [...state.subscribers],
    xapps: [...state.xapps],
    configs: { ...state.configs },
    logs: [...state.logs],
    lockedQuickCommands: { ...state.lockedQuickCommands },
    activeDisruptions: [...state.activeDisruptions],
    tacticCounts: { ...state.tacticCounts },
    scenario: {
      ...state.scenario,
      incidents: state.scenario.incidents.map((i) => ({ ...i })),
      chainedQueue: state.scenario.chainedQueue.map((i) => ({ ...i })),
    },
    elapsedSec: state.elapsedSec + dtSec,
  };

  // Decrement quick-button locks
  for (const cmd of Object.keys(next.lockedQuickCommands)) {
    const rem = next.lockedQuickCommands[cmd] - dtSec;
    if (rem <= 0) {
      delete next.lockedQuickCommands[cmd];
    } else {
      next.lockedQuickCommands[cmd] = rem;
    }
  }

  // Expire scramble/lag disruptions
  if (next.elapsedSec >= next.scrambleUntilSec) {
    next.terminalLagMs = 0;
  }

  const hasAptBlocker = next.xapps.some((x) => x.name === 'apt-blocker' && x.state === 'RUNNING');
  const hasZeroTrust = next.xapps.some((x) => x.name === 'zero-trust-guard' && x.state === 'RUNNING');
  const hasAiSentinel = next.xapps.some((x) => x.name === 'ai-sentinel' && x.state === 'RUNNING');

  const unresolved = next.scenario.incidents.filter((i) => !i.resolved);

  // Survival wave spawning
  if (next.scenario.mode === 'SURVIVAL' && next.elapsedSec >= next.nextWaveAtSec) {
    const resolvedBefore = next.scenario.incidents.filter((i) => i.resolved).length;
    next.survivalWavesCleared = resolvedBefore;
    if (unresolved.length < 4) {
      const types = [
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
      ] as const;
      const rng = new SeededRNG(`${next.scenario.seed}-W-${Math.floor(next.elapsedSec)}`);
      const pick = rng.pick(types);
      const newInc = createIncidentByType(pick, rng, `W${Math.floor(next.elapsedSec)}`, {
        hasBackdoorRespawn: next.elapsedSec > 180,
      });
      next.scenario.incidents.push(newInc);
      applyIncidentToState(next, newInc);
      next.glitchTrigger += 1;
    }
    next.nextWaveAtSec = next.elapsedSec + Math.max(22, 38 - Math.floor(next.elapsedSec / 60) * 3);
  }

  // Chaos & Interference Events (Tier 2+)
  if (
    !next.scenario.isBreather &&
    next.scenario.level >= 11 &&
    unresolved.length > 0 &&
    next.elapsedSec >= next.nextChaosAtSec
  ) {
    const esc = getEscalationParams(next.scenario.level, next.scenario.difficultyFactor);
    const rng = new SeededRNG(`${next.scenario.seed}-CHAOS-${Math.floor(next.elapsedSec)}`);
    const chaosRoll = rng.int(1, 5);

    if (chaosRoll === 1 && !hasAptBlocker) {
      // Terminal lag + mild scramble for 10s
      next.terminalLagMs = next.scenario.level >= 51 ? 520 : 280;
      next.scrambleUntilSec = next.elapsedSec + 10;
      next.glitchTrigger += 1;
      next.logs.unshift(
        makeLog('kernel', 'WARN', 'INTERFERENSI SHELL: Latency terminal meningkat & output teracak sementara (pasang apt-blocker untuk meredam).')
      );
    } else if (chaosRoll === 2 && !hasAptBlocker) {
      // Temporary quick-button lock (8s) on a non-essential quick key
      const lockCandidates = ['ue list', 'config', 'ric', 'xapp'];
      const locked = rng.pick(lockCandidates);
      next.lockedQuickCommands[locked] = 8;
      next.logs.unshift(
        makeLog('ric_mgr', 'WARN', `INTRUSI GUI: Quick-button '${locked}' terkunci 8 detik (ketik manual tetap berfungsi).`)
      );
    } else if (chaosRoll === 3 && esc.hasLogWiping) {
      // Wipe logs on one active target node
      const targetNode = rng.pick(unresolved).targetNode;
      if (!next.nodes[targetNode].logsWiped) {
        next.nodes[targetNode] = { ...next.nodes[targetNode], logsWiped: true };
        next.logs.unshift(
          makeLog('kernel', 'CRIT', `ANTI-FORENSICS: Musuh menghapus log '${targetNode}'! Pulihkan dengan 'logrestore ${targetNode}'.`)
        );
        next.glitchTrigger += 1;
      }
    } else if (chaosRoll === 4 && esc.hasDecoyLogs) {
      injectDecoyLogs(next, rng);
    } else {
      // Random strike on Server Integrity
      const dmg = hasZeroTrust || hasAiSentinel ? 3 : 7 + Math.min(8, Math.floor(next.scenario.level / 20));
      next.metrics.serverIntegrity = Math.max(0, Number((next.metrics.serverIntegrity - dmg).toFixed(1)));
      next.glitchTrigger += 1;
      next.logs.unshift(
        makeLog('kernel', 'ERR', `SERANGAN INTEGRITAS: Root exploit menurunkan Server Integrity -${dmg}%!`)
      );
    }

    next.nextChaosAtSec = next.elapsedSec + esc.chaosIntervalSec;
  }

  // Active disruptions summary
  const disruptions: string[] = [];
  if (next.terminalLagMs > 0) disruptions.push('SHELL LAG / SCRAMBLE');
  if (Object.keys(next.lockedQuickCommands).length > 0) disruptions.push('QUICK-KEY LOCKED');
  if (Object.values(next.nodes).some((n) => n.hasBackdoor)) disruptions.push('BACKDOOR PERSISTEN');
  if (Object.values(next.nodes).some((n) => n.logsWiped)) disruptions.push('LOG DIHAPUS');
  if (next.adaptiveCounterActive) disruptions.push('MUSUH ADAPTIF AKTIF');
  next.activeDisruptions = disruptions;

  // SLA & Integrity passive drain
  let sla = next.metrics.slaHealth;
  let integrity = next.metrics.serverIntegrity;

  if (unresolved.length > 0) {
    const defenseFactor = hasAiSentinel ? 0.55 : hasZeroTrust ? 0.72 : 1.0;
    const drain =
      next.scenario.slaDrainPerSec *
      (0.65 + unresolved.length * 0.4) *
      defenseFactor *
      dtSec;
    sla = Math.max(0, sla - drain);

    const intDrain =
      next.scenario.integrityDrainPerSec *
      (0.5 + unresolved.length * 0.35) *
      defenseFactor *
      dtSec;
    integrity = Math.max(0, integrity - intDrain);
  } else if (next.scenario.mode === 'SURVIVAL') {
    sla = Math.min(100, sla + 1.2 * dtSec);
    integrity = Math.min(100, integrity + 0.8 * dtSec);
  }

  for (const id of COMPONENT_IDS) {
    const node = next.nodes[id];
    if (node.health !== 'DOWN') {
      next.nodes[id] = { ...node, uptimeSec: node.uptimeSec + Math.round(dtSec) };
    }
  }

  next.metrics = {
    ...next.metrics,
    slaHealth: Number(sla.toFixed(1)),
    serverIntegrity: Number(integrity.toFixed(1)),
  };

  recomputeMetrics(next, next.elapsedSec);

  if (next.metrics.slaHealth <= 0) {
    next.isFailed = true;
    next.failReason = 'SLA_BREACH';
    next.logs.unshift(makeLog('kernel', 'CRIT', 'SLA BREACH: Jaringan 5G O-RAN DOWN. Outage total tercatat.'));
  } else if (next.metrics.serverIntegrity <= 0) {
    next.isFailed = true;
    next.failReason = 'INTEGRITY_ZERO';
    next.logs.unshift(makeLog('kernel', 'CRIT', 'INTEGRITY FAILURE: Server diambil alih penuh oleh penyerang.'));
  } else if (next.scenario.mode !== 'SURVIVAL' && next.elapsedSec >= next.scenario.timeLimitSec) {
    next.isFailed = true;
    next.failReason = 'TIMEOUT';
    next.logs.unshift(makeLog('kernel', 'CRIT', 'TIMEOUT: Batas waktu respons insiden habis.'));
  }

  if (next.logs.length > 160) {
    next.logs = next.logs.slice(0, 160);
  }

  return next;
}

export function appendLog(
  state: SimulationState,
  component: LogEntry['component'],
  severity: LogSeverity,
  message: string
): void {
  state.logs.unshift(makeLog(component, severity, message));
  if (state.logs.length > 160) {
    state.logs = state.logs.slice(0, 160);
  }
}

export function getHealthBadge(health: NodeHealth): string {
  switch (health) {
    case 'UP':
      return 'OK';
    case 'DEGRADED':
      return 'WARN';
    case 'CRIT':
    case 'DOWN':
      return health;
    case 'RESTARTING':
      return 'BOOT';
  }
}
