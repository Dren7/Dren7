import {
  COMMAND_UNLOCKS,
  XAPP_CATALOG,
} from '../engine/progression';
import {
  appendLog,
  COMPONENT_IDS,
  evaluateAndHealState,
  getHealthBadge,
  recomputeMetrics,
} from '../engine/simulator';
import {
  ComponentId,
  RicControlParams,
  SimulationState,
} from '../types/oran';
import { tokenizeCommand } from './parser';

export type TerminalLineTone = 'normal' | 'green' | 'cyan' | 'amber' | 'red' | 'dim';

export interface TerminalOutputLine {
  text: string;
  tone: TerminalLineTone;
}

export interface CommandExecResult {
  nextState: SimulationState;
  lines: TerminalOutputLine[];
  ok: boolean;
  clearTerminal?: boolean;
  openMentorWithQuestion?: string;
  resolvedIncidents: string[];
  chainedTriggered: string[];
}

function line(text: string, tone: TerminalLineTone = 'normal'): TerminalOutputLine {
  return { text, tone };
}

function cloneState(state: SimulationState): SimulationState {
  return {
    ...state,
    nodes: Object.fromEntries(
      Object.entries(state.nodes).map(([k, v]) => [k, { ...v }])
    ) as SimulationState['nodes'],
    ues: state.ues.map((u) => ({ ...u })),
    subscribers: state.subscribers.map((s) => ({ ...s })),
    xapps: state.xapps.map((x) => ({ ...x })),
    configs: Object.fromEntries(
      Object.entries(state.configs).map(([k, v]) => [k, { ...v }])
    ),
    ricParams: { ...state.ricParams },
    logs: [...state.logs],
    lockedQuickCommands: { ...state.lockedQuickCommands },
    activeDisruptions: [...state.activeDisruptions],
    tacticCounts: { ...state.tacticCounts },
    scenario: {
      ...state.scenario,
      incidents: state.scenario.incidents.map((i) => ({ ...i })),
      chainedQueue: state.scenario.chainedQueue.map((i) => ({ ...i })),
    },
  };
}

function maybeScrambleText(text: string): string {
  // Subtle interference distortion while preserving readability
  return text.replace(/[aeo]/g, (ch, idx) => (idx % 7 === 0 ? (ch === 'a' ? '@' : ch === 'e' ? '3' : '0') : ch));
}

export function executeTerminalCommand(
  rawInput: string,
  state: SimulationState,
  unlockedCommands: string[],
  unlockedXApps: string[],
  commandHistory: string[]
): CommandExecResult {
  const parsed = tokenizeCommand(rawInput);
  if (!parsed) {
    return {
      nextState: state,
      lines: [],
      ok: true,
      resolvedIncidents: [],
      chainedTriggered: [],
    };
  }

  const next = cloneState(state);
  const { cmd, args, pipeGrep } = parsed;

  const builtInShellCmds = ['clear', 'whoami', 'uname', 'history'];
  const isKnownCmd =
    builtInShellCmds.includes(cmd) ||
    COMMAND_UNLOCKS.some((c) => c.command === cmd);

  if (!isKnownCmd) {
    next.invalidCommands += 1;
    return {
      nextState: next,
      ok: false,
      resolvedIncidents: [],
      chainedTriggered: [],
      lines: [
        line(`bash: ${cmd}: command not found. Ketik 'help' untuk melihat perintah.`, 'red'),
      ],
    };
  }

  if (!builtInShellCmds.includes(cmd) && !unlockedCommands.includes(cmd)) {
    const req = COMMAND_UNLOCKS.find((c) => c.command === cmd);
    next.invalidCommands += 1;
    return {
      nextState: next,
      ok: false,
      resolvedIncidents: [],
      chainedTriggered: [],
      lines: [
        line(
          `Permission denied: '${cmd}' baru terbuka di Campaign Level ${req?.unlockLevel ?? '?'}.`,
          'amber'
        ),
      ],
    };
  }

  const hasHoneypotTrap = next.xapps.some((x) => x.name === 'honeypot-trap' && x.state === 'RUNNING');
  const hasZeroTrust = next.xapps.some((x) => x.name === 'zero-trust-guard' && x.state === 'RUNNING');
  const hasAiSentinel = next.xapps.some((x) => x.name === 'ai-sentinel' && x.state === 'RUNNING');

  // Track repetitive tactics in Apocalypse tier (Lv 101+)
  if (next.scenario.level >= 101 && !next.scenario.isBreather && !hasAiSentinel) {
    if (['restart', 'config', 'ue', 'ric', 'xapp'].includes(cmd)) {
      next.tacticCounts[cmd] = (next.tacticCounts[cmd] ?? 0) + 1;
      if (next.tacticCounts[cmd] >= 4 && !next.adaptiveCounterActive) {
        next.adaptiveCounterActive = true;
        next.adaptiveCounterTargetCmd = cmd;
        next.terminalLagMs = 450;
        next.scrambleUntilSec = next.elapsedSec + 12;
        appendLog(
          next,
          'kernel',
          'CRIT',
          `MUSUH ADAPTIF: Penyerang mempelajari pola '${cmd}'! Jalankan 'counterstrike' atau pasang 'ai-sentinel'.`
        );
      }
    }
  }

  let output: TerminalOutputLine[] = [];
  let ok = true;
  let clearTerminal = false;
  let openMentorWithQuestion: string | undefined;

  switch (cmd) {
    case 'clear': {
      clearTerminal = true;
      break;
    }

    case 'whoami': {
      output = [line('operator@oran-noc-bastion (uid=1000, groups=oran-adm,ric-ops)', 'cyan')];
      break;
    }

    case 'uname': {
      output = [line('Linux oran-core-01 6.8.0-rt-oran #5G-SMP PREEMPT_RT x86_64 GNU/Linux', 'dim')];
      break;
    }

    case 'history': {
      output = commandHistory.slice(-15).map((h, idx) => line(`  ${idx + 1}  ${h}`, 'dim'));
      if (output.length === 0) output = [line('(riwayat perintah kosong)', 'dim')];
      break;
    }

    case 'help': {
      output = [
        line('=== O-RAN VIRTUAL SHELL COMMANDS ===', 'cyan'),
        ...COMMAND_UNLOCKS.map((c) => {
          const unlocked = unlockedCommands.includes(c.command);
          return line(
            `  ${c.command.padEnd(14)} ${unlocked ? '[ACTIVE]' : `[LV.${c.unlockLevel}] `}  ${c.desc}`,
            unlocked ? 'green' : 'dim'
          );
        }),
        line('  clear / history / whoami    Utilitas shell standar', 'dim'),
        line('Tip: Gunakan [TAB] untuk autocomplete, panah ATAS untuk riwayat, dan `| grep <kata>`.', 'cyan'),
      ];
      break;
    }

    case 'status': {
      output = [
        line(
          `SLA: ${next.metrics.slaHealth.toFixed(1)}% | INTEGRITY: ${next.metrics.serverIntegrity.toFixed(1)}% | LAT: ${next.metrics.latencyMs}ms | TIER: ${next.scenario.tier.name.toUpperCase()}`,
          next.metrics.slaHealth < 40 || next.metrics.serverIntegrity < 40 ? 'red' : 'cyan'
        ),
        line('NODE         LAYER  STATE  CPU%   LAT(ms)  LOSS%   FLAGS', 'dim'),
        line('-------------------------------------------------------------------', 'dim'),
        ...COMPONENT_IDS.map((id) => {
          const n = next.nodes[id];
          const badge = getHealthBadge(n.health);
          const flags = [
            n.hasBackdoor ? 'BACKDOOR' : '',
            n.logsWiped ? 'LOG_WIPED' : '',
          ]
            .filter(Boolean)
            .join(',');
          const tone: TerminalLineTone =
            n.health === 'UP' && !flags
              ? 'green'
              : n.health === 'DEGRADED' || flags
              ? 'amber'
              : 'red';
          return line(
            `${n.id.padEnd(12)} ${n.layer.padEnd(6)} ${badge.padEnd(6)} ${String(n.cpu).padStart(3)}%   ${String(n.latencyMs).padStart(5)}ms  ${n.packetLoss.toFixed(1).padStart(5)}%  ${flags || 'CLEAN'}`,
            tone
          );
        }),
      ];
      break;
    }

    case 'logs': {
      const target = (args[0] ?? 'all').toLowerCase();
      if (target !== 'all' && !COMPONENT_IDS.includes(target as ComponentId) && target !== 'kernel' && target !== 'ric_mgr') {
        ok = false;
        next.invalidCommands += 1;
        output = [line(`logs: komponen '${target}' tidak ditemukan. Node valid: ${COMPONENT_IDS.join(', ')}`, 'red')];
        break;
      }

      if (target !== 'all' && COMPONENT_IDS.includes(target as ComponentId) && next.nodes[target as ComponentId].logsWiped) {
        ok = false;
        output = [
          line(`[ERROR] /var/log/oran/${target}.log telah dihapus oleh musuh (ANTI-FORENSICS)!`, 'red'),
          line(`Jalankan 'logrestore ${target}' untuk memulihkan snapshot syslog.`, 'amber'),
        ];
        break;
      }

      const filtered =
        target === 'all'
          ? next.logs.slice(0, 18)
          : next.logs.filter((l) => l.component === target).slice(0, 18);

      if (filtered.length === 0) {
        output = [line(`(tidak ada entri log terbaru untuk ${target})`, 'dim')];
      } else {
        output = [
          line(`--- SYSLOG [${target.toUpperCase()}] ---`, 'cyan'),
          ...filtered.map((l) => {
            const rawMsg =
              l.obfuscatedMessage && !hasHoneypotTrap ? l.obfuscatedMessage : l.message;
            const decoyTag = l.isDecoy && hasHoneypotTrap ? '[HONEYPOT-DECOY] ' : '';
            const tone: TerminalLineTone =
              l.isDecoy && hasHoneypotTrap
                ? 'dim'
                : l.severity === 'CRIT' || l.severity === 'ERR'
                ? 'red'
                : l.severity === 'WARN'
                ? 'amber'
                : 'normal';
            return line(`[${l.timestamp}] [${l.component}] [${l.severity}] ${decoyTag}${rawMsg}`, tone);
          }),
        ];
        if (filtered.some((l) => l.obfuscatedMessage && !hasHoneypotTrap)) {
          output.push(
            line(
              `Tip Tier 2+: Sebagian parameter log disamarkan. Jalankan 'forensics ${target}' atau pasang 'honeypot-trap'.`,
              'cyan'
            )
          );
        }
      }
      break;
    }

    case 'forensics': {
      const target = (args[0] ?? 'all').toLowerCase();
      if (target !== 'all' && !COMPONENT_IDS.includes(target as ComponentId)) {
        ok = false;
        next.invalidCommands += 1;
        output = [line(`forensics: komponen '${target}' tidak dikenal.`, 'red')];
        break;
      }
      const logsToInspect =
        target === 'all'
          ? next.logs.slice(0, 18)
          : next.logs.filter((l) => l.component === target).slice(0, 18);

      const backdoorNodes = COMPONENT_IDS.filter((id) => next.nodes[id].hasBackdoor);
      output = [
        line(`=== FORENSICS DECRYPT & HONEYPOT AUDIT [${target.toUpperCase()}] ===`, 'cyan'),
        ...logsToInspect.map((l) => {
          if (l.isDecoy) {
            return line(
              `[DECOY/PALSU src=${l.sourceIp ?? '192.0.2.x'}] [${l.component}] ${l.message}`,
              'dim'
            );
          }
          return line(
            `[VERIFIED] [${l.component}] [${l.severity}] ${l.message}`,
            l.severity === 'CRIT' || l.severity === 'ERR' ? 'red' : 'green'
          );
        }),
      ];
      if (backdoorNodes.length > 0) {
        output.push(
          line(
            `[BACKDOOR DETECTED] Node terinfeksi rootkit: ${backdoorNodes.join(', ')} (jalankan 'backdoor purge <node>').`,
            'amber'
          )
        );
      }
      break;
    }

    case 'integrity': {
      const sub = (args[0] ?? 'check').toLowerCase();
      if (sub === 'check') {
        const infected = COMPONENT_IDS.filter((id) => next.nodes[id].hasBackdoor);
        const wiped = COMPONENT_IDS.filter((id) => next.nodes[id].logsWiped);
        output = [
          line(`=== SERVER INTEGRITY AUDIT ===`, 'cyan'),
          line(`Integrity Score  : ${next.metrics.serverIntegrity.toFixed(1)}%`, next.metrics.serverIntegrity < 45 ? 'red' : 'green'),
          line(`Backdoor Nodes   : ${infected.length > 0 ? infected.join(', ') : 'TIDAK ADA'}`, infected.length > 0 ? 'red' : 'green'),
          line(`Log Terhapus     : ${wiped.length > 0 ? wiped.join(', ') : 'TIDAK ADA'}`, wiped.length > 0 ? 'amber' : 'green'),
          line(`Terminal Lag     : ${next.terminalLagMs} ms`, next.terminalLagMs > 0 ? 'amber' : 'green'),
          line(`Tip: Gunakan 'integrity repair' untuk menambal integritas & meredam gangguan terminal.`, 'dim'),
        ];
      } else if (sub === 'repair') {
        const before = next.metrics.serverIntegrity;
        next.metrics.serverIntegrity = Math.min(100, Number((before + 24).toFixed(1)));
        next.terminalLagMs = 0;
        next.scrambleUntilSec = 0;
        appendLog(next, 'kernel', 'INFO', `Kernel integrity check & hotpatch selesai (${before.toFixed(1)}% -> ${next.metrics.serverIntegrity.toFixed(1)}%).`);
        output = [
          line(`Memverifikasi checksum biner O-RAN ... [OK]`, 'dim'),
          line(`Server Integrity dipulihkan: ${before.toFixed(1)}% -> ${next.metrics.serverIntegrity.toFixed(1)}%`, 'green'),
          line(`Gangguan lag & scramble terminal dibersihkan.`, 'cyan'),
        ];
      } else {
        ok = false;
        output = [line('Usage: integrity check | integrity repair', 'amber')];
      }
      break;
    }

    case 'backdoor': {
      const sub = (args[0] ?? 'scan').toLowerCase();
      if (sub === 'scan') {
        const infected = COMPONENT_IDS.filter((id) => next.nodes[id].hasBackdoor);
        output = [
          line('=== PERSISTENT BACKDOOR SCANNER ===', 'cyan'),
          ...COMPONENT_IDS.map((id) => {
            const inf = next.nodes[id].hasBackdoor;
            return line(
              `  ${id.padEnd(12)} ${inf ? '[INFECTED — ROOTKIT PERSISTEN]' : '[CLEAN]'}`,
              inf ? 'red' : 'green'
            );
          }),
          ...(infected.length > 0
            ? [line(`Jalankan 'backdoor purge <node>' sebelum me-restart node terinfeksi.`, 'amber')]
            : []),
        ];
      } else if (sub === 'purge') {
        const target = args[1]?.toLowerCase() as ComponentId | undefined;
        if (!target || !COMPONENT_IDS.includes(target)) {
          ok = false;
          next.invalidCommands += 1;
          output = [line(`Usage: backdoor purge <node> (${COMPONENT_IDS.join(' | ')})`, 'amber')];
          break;
        }
        if (!next.nodes[target].hasBackdoor) {
          output = [line(`Node '${target}' sudah bersih dari backdoor.`, 'cyan')];
          break;
        }
        next.nodes[target].hasBackdoor = false;
        next.metrics.serverIntegrity = Math.min(100, Number((next.metrics.serverIntegrity + 6).toFixed(1)));
        appendLog(next, target, 'INFO', `Backdoor/rootkit di ${target} berhasil dibersihkan.`);
        output = [
          line(`Killing rogue persistence daemon on ${target} ... [OK]`, 'dim'),
          line(`Backdoor pada '${target}' telah di-PURGE! Sekarang aman untuk restart.`, 'green'),
        ];
      } else {
        ok = false;
        output = [line('Usage: backdoor scan | backdoor purge <node>', 'amber')];
      }
      break;
    }

    case 'logrestore': {
      const target = (args[0] ?? 'all').toLowerCase();
      if (target !== 'all' && !COMPONENT_IDS.includes(target as ComponentId)) {
        ok = false;
        next.invalidCommands += 1;
        output = [line(`Usage: logrestore [<komponen> | all]`, 'amber')];
        break;
      }
      const restored: string[] = [];
      COMPONENT_IDS.forEach((id) => {
        if ((target === 'all' || target === id) && next.nodes[id].logsWiped) {
          next.nodes[id].logsWiped = false;
          restored.push(id);
        }
      });
      if (restored.length === 0) {
        output = [line(`Tidak ada syslog terhapus pada target '${target}'.`, 'cyan')];
      } else {
        appendLog(next, 'kernel', 'INFO', `Snapshot syslog dipulihkan untuk: ${restored.join(', ')}.`);
        output = [
          line(`Memulihkan syslog dari WORM backup ... [OK]`, 'dim'),
          line(`Log berhasil dipulihkan untuk: ${restored.join(', ')}.`, 'green'),
        ];
      }
      break;
    }

    case 'counterstrike': {
      next.adaptiveCounterActive = false;
      next.adaptiveCounterTargetCmd = undefined;
      next.tacticCounts = {};
      next.terminalLagMs = 0;
      next.scrambleUntilSec = 0;
      next.lockedQuickCommands = {};
      next.metrics.serverIntegrity = Math.min(100, Number((next.metrics.serverIntegrity + 10).toFixed(1)));
      appendLog(next, 'ric_mgr', 'INFO', 'COUNTERSTRIKE: Pola pertahanan diacak; algoritma musuh adaptif dinetralkan!');
      output = [
        line('Mengacak tanda tangan pertahanan & mereset kunci kontrol ... [OK]', 'cyan'),
        line('Musuh adaptif kehilangan jejak taktikmu! Server Integrity +10% & gangguan dibersihkan.', 'green'),
      ];
      break;
    }

    case 'grep': {
      const keyword = args[0];
      const targetComp = args[1]?.toLowerCase();
      if (!keyword) {
        ok = false;
        next.invalidCommands += 1;
        output = [line('Usage: grep <kata_kunci> [<komponen>]', 'amber')];
        break;
      }
      const lowerKey = keyword.toLowerCase();
      const matches = next.logs.filter(
        (l) =>
          (!targetComp || l.component === targetComp) &&
          !(COMPONENT_IDS.includes(l.component as ComponentId) && next.nodes[l.component as ComponentId].logsWiped) &&
          (l.message.toLowerCase().includes(lowerKey) ||
            l.severity.toLowerCase().includes(lowerKey) ||
            l.component.toLowerCase().includes(lowerKey))
      );
      if (matches.length === 0) {
        output = [line(`grep: tidak ada kecocokan untuk '${keyword}'.`, 'dim')];
      } else {
        output = [
          line(`grep '${keyword}' -> ${matches.length} baris ditemukan:`, 'cyan'),
          ...matches.slice(0, 20).map((l) => {
            const msg = l.obfuscatedMessage && !hasHoneypotTrap ? l.obfuscatedMessage : l.message;
            return line(`[${l.timestamp}] [${l.component}] [${l.severity}] ${msg}`, l.severity === 'CRIT' || l.severity === 'ERR' ? 'red' : 'amber');
          }),
        ];
      }
      break;
    }

    case 'restart': {
      const target = args[0]?.toLowerCase() as ComponentId | undefined;
      if (!target || !COMPONENT_IDS.includes(target)) {
        ok = false;
        next.invalidCommands += 1;
        output = [line(`Usage: restart <komponen> (${COMPONENT_IDS.join(' | ')})`, 'amber')];
        break;
      }

      // Tier 4+ Persistent Backdoor check!
      if (next.nodes[target].hasBackdoor && !hasZeroTrust) {
        ok = false;
        next.nodes[target].restartedCount += 1;
        next.metrics.serverIntegrity = Math.max(0, Number((next.metrics.serverIntegrity - 6).toFixed(1)));
        appendLog(next, target, 'CRIT', `BACKDOOR RE-TRIGGERED: Restart ${target} mengaktifkan ulang rootkit! Jalankan 'backdoor purge ${target}' dulu.`);
        output = [
          line(`Restarting ${target}.service ...`, 'dim'),
          line(`[BACKDOOR ALERT] Persistent rootkit di ${target} aktif kembali saat boot!`, 'red'),
          line(`Integrity -6%. Bersihkan dengan 'backdoor purge ${target}' atau pasang 'zero-trust-guard'.`, 'amber'),
        ];
        break;
      }

      const corruptKeys = Object.values(next.configs).filter(
        (c) => c.component === target && c.isCorrupt
      );

      const pendingFixes = next.scenario.incidents
        .filter((inc) => !inc.resolved && inc.targetNode === target && inc.expectedConfigFixes)
        .flatMap((inc) => inc.expectedConfigFixes ?? [])
        .filter((fix) => !fix.validValues.includes(next.configs[fix.key]?.value ?? ''));

      if (corruptKeys.length > 0 || pendingFixes.length > 0) {
        const badKey = pendingFixes[0]?.key ?? corruptKeys[0]?.key;
        ok = false;
        next.nodes[target].restartedCount += 1;
        appendLog(next, target, 'ERR', `systemd: ${target}.service failed pre-start check (${badKey} invalid).`);
        output = [
          line(`Restarting ${target}.service ...`, 'dim'),
          line(`[FAILED] ${target}.service exited with status=1/FAILURE.`, 'red'),
          line(`Hint: Validasi konfigurasi '${badKey}' gagal. Periksa 'logs ${target}' & 'config show ${target}'.`, 'amber'),
        ];
        break;
      }

      next.nodes[target].restartedCount += 1;
      next.nodes[target].dirtyConfig = false;
      next.nodes[target].health = 'UP';
      next.nodes[target].cpu = 25;
      next.nodes[target].latencyMs = 5;
      next.nodes[target].packetLoss = 0.05;
      next.nodes[target].uptimeSec = 1;
      appendLog(next, target, 'INFO', `Service ${target}.service restarted cleanly (PID ${1200 + next.nodes[target].restartedCount}).`);
      output = [
        line(`Stopping ${target}.service ... [OK]`, 'dim'),
        line(`Starting ${target}.service ... [OK]`, 'green'),
        line(`Node '${target}' kembali ONLINE.`, 'green'),
      ];
      break;
    }

    case 'config': {
      const sub = args[0]?.toLowerCase();
      if (!sub || !['show', 'set', 'edit'].includes(sub)) {
        ok = false;
        next.invalidCommands += 1;
        output = [line('Usage: config show [<komponen>] | config set <kunci> <nilai>', 'amber')];
        break;
      }

      if (sub === 'show') {
        const comp = (args[1] ?? 'all').toLowerCase();
        const items = Object.values(next.configs).filter(
          (c) => comp === 'all' || c.component === comp
        );
        if (items.length === 0) {
          ok = false;
          output = [line(`config show: tidak ada kunci untuk '${comp}'.`, 'red')];
          break;
        }
        output = [
          line(`# YAML Configuration [${comp.toUpperCase()}]`, 'cyan'),
          ...items.map((c) =>
            line(
              `  ${c.key.padEnd(24)}: ${c.value}${c.isCorrupt ? '   # [INVALID]' : ''}`,
              c.isCorrupt ? 'red' : 'normal'
            )
          ),
        ];
      } else {
        const key = args[1];
        const value = args[2];
        if (!key || value === undefined) {
          ok = false;
          next.invalidCommands += 1;
          output = [line(`Usage: config ${sub} <kunci> <nilai>`, 'amber')];
          break;
        }
        const entry = next.configs[key];
        if (!entry) {
          ok = false;
          next.invalidCommands += 1;
          output = [line(`config: kunci '${key}' tidak ditemukan. Jalankan 'config show' untuk daftar kunci.`, 'red')];
          break;
        }
        entry.value = value;
        const matchingFix = next.scenario.incidents
          .flatMap((inc) => inc.expectedConfigFixes ?? [])
          .find((f) => f.key === key);

        if (matchingFix) {
          entry.isCorrupt = !matchingFix.validValues.includes(value);
        } else {
          entry.isCorrupt = false;
        }
        next.nodes[entry.component].dirtyConfig = true;
        appendLog(next, entry.component, 'INFO', `Config updated: ${key}=${value} (restart ${entry.component} to apply).`);
        output = [
          line(`Updated ${key} = "${value}"`, entry.isCorrupt ? 'amber' : 'green'),
          line(`Catatan: Jalankan 'restart ${entry.component}' untuk menerapkan konfigurasi.`, 'cyan'),
        ];
      }
      break;
    }

    case 'ue': {
      const sub = args[0]?.toLowerCase();
      if (sub === 'list') {
        const active = next.ues.filter((u) => u.state !== 'DETACHED');
        output = [
          line(`CONNECTED UEs (${active.length} total):`, 'cyan'),
          line('UE-ID     IMSI           CELL     SINR   RACH/s  SLICE    STATE', 'dim'),
          line('--------------------------------------------------------------------', 'dim'),
          ...active.slice(0, 26).map((u) => {
            const tone: TerminalLineTone = u.state === 'CONNECTED' ? 'normal' : 'red';
            return line(
              `${u.id.padEnd(9)} ${u.imsi.padEnd(14)} ${u.cellId.padEnd(8)} ${String(u.sinrDb).padStart(3)}dB  ${String(u.rachRate).padStart(6)}  ${u.slice.padEnd(8)} ${u.state}`,
              tone
            );
          }),
        ];
      } else if (sub === 'detach') {
        const ueId = args[1]?.toUpperCase();
        if (!ueId) {
          ok = false;
          next.invalidCommands += 1;
          output = [line('Usage: ue detach <UE-ID>', 'amber')];
          break;
        }
        const targetUe = next.ues.find((u) => u.id.toUpperCase() === ueId);
        if (!targetUe || targetUe.state === 'DETACHED') {
          ok = false;
          next.invalidCommands += 1;
          output = [line(`ue detach: UE '${ueId}' tidak ditemukan atau sudah terputus.`, 'red')];
          break;
        }
        targetUe.state = 'DETACHED';
        targetUe.rachRate = 0;
        appendLog(next, targetUe.cellId, 'INFO', `UE ${targetUe.id} (${targetUe.imsi}) detached by operator.`);
        output = [
          line(`NGAP UEContextReleaseComplete: ${targetUe.id} detached from ${targetUe.cellId}.`, targetUe.isRogue ? 'green' : 'amber'),
        ];
      } else {
        ok = false;
        next.invalidCommands += 1;
        output = [line('Usage: ue list | ue detach <UE-ID>', 'amber')];
      }
      break;
    }

    case 'subscriber': {
      const sub = args[0]?.toLowerCase();
      if (sub === 'list') {
        output = [
          line('IMSI           MSISDN         SLICE           DNN        STATUS', 'dim'),
          line('--------------------------------------------------------------------', 'dim'),
          ...next.subscribers.map((s) =>
            line(
              `${s.imsi.padEnd(14)} ${s.msisdn.padEnd(14)} ${s.slice.padEnd(15)} ${s.dnn.padEnd(10)} ${s.status}`,
              s.status === 'ACTIVE' ? 'green' : 'red'
            )
          ),
        ];
      } else if (sub === 'add') {
        const [imsi, slice, dnn = 'internet'] = args.slice(1);
        if (!imsi || !slice) {
          ok = false;
          next.invalidCommands += 1;
          output = [line('Usage: subscriber add <imsi> <slice> [<dnn>]', 'amber')];
          break;
        }
        const existing = next.subscribers.find((s) => s.imsi === imsi);
        if (existing) {
          existing.slice = slice;
          existing.dnn = dnn;
          existing.status = 'ACTIVE';
          output = [line(`Subscriber ${imsi} updated -> slice=${slice}, dnn=${dnn}, status=ACTIVE`, 'green')];
        } else {
          next.subscribers.unshift({
            imsi,
            msisdn: `+62811${imsi.slice(-6)}`,
            slice,
            dnn,
            status: 'ACTIVE',
          });
          output = [line(`Subscriber ${imsi} added -> slice=${slice}, dnn=${dnn}, status=ACTIVE`, 'green')];
        }
        appendLog(next, 'smf', 'INFO', `UDM/SMF subscriber profile synced for IMSI ${imsi} (${slice}/${dnn}).`);
      } else if (sub === 'remove') {
        const imsi = args[1];
        if (!imsi) {
          ok = false;
          next.invalidCommands += 1;
          output = [line('Usage: subscriber remove <imsi>', 'amber')];
          break;
        }
        const before = next.subscribers.length;
        next.subscribers = next.subscribers.filter((s) => s.imsi !== imsi);
        if (next.subscribers.length === before) {
          ok = false;
          output = [line(`Subscriber IMSI ${imsi} tidak ditemukan.`, 'red')];
        } else {
          output = [line(`Subscriber IMSI ${imsi} dihapus dari UDM.`, 'amber')];
        }
      } else {
        ok = false;
        next.invalidCommands += 1;
        output = [line('Usage: subscriber list | subscriber add <imsi> <slice> [<dnn>] | subscriber remove <imsi>', 'amber')];
      }
      break;
    }

    case 'xapp': {
      const sub = args[0]?.toLowerCase();
      if (sub === 'list') {
        output = [
          line('INSTALLED xApps (Near-RT RIC):', 'cyan'),
          ...next.xapps.map((x) =>
            line(`  ${x.name.padEnd(20)} v${x.version.padEnd(8)} [${x.state}]  ${x.description}`, x.state === 'RUNNING' ? 'green' : 'red')
          ),
          line('', 'normal'),
          line('AVAILABLE CATALOG:', 'cyan'),
          ...XAPP_CATALOG.map((cat) => {
            const unlocked = unlockedXApps.includes(cat.name);
            return line(
              `  ${cat.name.padEnd(20)} ${unlocked ? '[UNLOCKED]' : `[LV.${cat.unlockLevel}] `}  ${cat.description}`,
              unlocked ? 'normal' : 'dim'
            );
          }),
        ];
      } else if (sub === 'install') {
        const name = args[1]?.toLowerCase();
        if (!name) {
          ok = false;
          next.invalidCommands += 1;
          output = [line('Usage: xapp install <nama_xapp>', 'amber')];
          break;
        }
        const catalogItem = XAPP_CATALOG.find((c) => c.name === name);
        if (!catalogItem) {
          ok = false;
          next.invalidCommands += 1;
          output = [line(`xapp: paket '${name}' tidak ada di repositori O-RAN RIC.`, 'red')];
          break;
        }
        if (next.xapps.some((x) => x.name === name && x.state === 'RUNNING')) {
          output = [line(`xApp '${name}' sudah terpasang dan berjalan.`, 'amber')];
          break;
        }
        next.xapps = next.xapps.filter((x) => x.name !== name);
        next.xapps.push({
          name,
          version: '2.4.1',
          state: 'RUNNING',
          cpuImpact: catalogItem.cpuImpact,
          description: catalogItem.description,
        });
        if (name === 'apt-blocker') {
          next.terminalLagMs = 0;
          next.scrambleUntilSec = 0;
          next.lockedQuickCommands = {};
        }
        if (name === 'ai-sentinel') {
          next.adaptiveCounterActive = false;
        }
        appendLog(next, 'near_rt_ric', 'INFO', `xApp '${name}' deployed and subscribed via E2SM.`);
        output = [
          line(`Pulling helm chart oran-ric/${name}:2.4.1 ... [OK]`, 'dim'),
          line(`xApp '${name}' status: RUNNING.`, 'green'),
        ];
      } else if (sub === 'remove') {
        const name = args[1]?.toLowerCase();
        if (!name) {
          ok = false;
          next.invalidCommands += 1;
          output = [line('Usage: xapp remove <nama_xapp>', 'amber')];
          break;
        }
        const before = next.xapps.length;
        next.xapps = next.xapps.filter((x) => x.name !== name);
        if (next.xapps.length === before) {
          ok = false;
          output = [line(`xapp: '${name}' tidak terpasang.`, 'red')];
        } else {
          appendLog(next, 'near_rt_ric', 'INFO', `xApp '${name}' uninstalled cleanly.`);
          output = [line(`xApp '${name}' dihapus dari Near-RT RIC.`, 'green')];
        }
      } else {
        ok = false;
        next.invalidCommands += 1;
        output = [line('Usage: xapp list | xapp install <nama> | xapp remove <nama>', 'amber')];
      }
      break;
    }

    case 'ric': {
      const sub = args[0]?.toLowerCase();
      if (sub === 'status' || (sub === 'control' && args[1]?.toLowerCase() === 'list')) {
        output = [
          line('=== Near-RT RIC E2SM Control Parameters ===', 'cyan'),
          ...Object.entries(next.ricParams).map(([k, v]) =>
            line(`  ${k.padEnd(26)} = ${String(v)}`, 'normal')
          ),
        ];
        break;
      }
      if (sub === 'control') {
        const param = args[1] as keyof RicControlParams | undefined;
        const valRaw = args[2];
        if (!param || valRaw === undefined || !(param in next.ricParams)) {
          ok = false;
          next.invalidCommands += 1;
          output = [
            line(
              `Usage: ric control <param> <nilai> (param: ${Object.keys(next.ricParams).join(', ')})`,
              'amber'
            ),
          ];
          break;
        }
        if (param === 'rach_backoff' || param === 'tx_power_offset' || param === 'slice_throttle') {
          const num = Number(valRaw);
          if (Number.isNaN(num)) {
            ok = false;
            output = [line(`Parameter '${param}' membutuhkan nilai angka.`, 'red')];
            break;
          }
          next.ricParams[param] = num;
        } else if (param === 'interference_mitigation' || param === 'firewall_strict') {
          if (valRaw !== 'on' && valRaw !== 'off') {
            ok = false;
            output = [line(`Parameter '${param}' hanya menerima 'on' atau 'off'.`, 'red')];
            break;
          }
          next.ricParams[param] = valRaw;
        } else if (param === 'e2_reconnect') {
          if (valRaw !== 'true' && valRaw !== 'false') {
            ok = false;
            output = [line(`Parameter 'e2_reconnect' hanya menerima 'true' atau 'false'.`, 'red')];
            break;
          }
          next.ricParams[param] = valRaw;
        }

        appendLog(next, 'near_rt_ric', 'INFO', `RIC E2SM policy applied: ${param}=${valRaw}`);
        output = [line(`Near-RT RIC Policy Applied: ${param} = ${valRaw}`, 'green')];
      } else {
        ok = false;
        next.invalidCommands += 1;
        output = [line('Usage: ric status | ric control list | ric control <param> <nilai>', 'amber')];
      }
      break;
    }

    case 'ping': {
      const target = args[0]?.toLowerCase() as ComponentId | undefined;
      if (!target || !COMPONENT_IDS.includes(target)) {
        ok = false;
        next.invalidCommands += 1;
        output = [line(`ping: host '${args[0] ?? ''}' tidak dikenal.`, 'red')];
        break;
      }
      const n = next.nodes[target];
      if (n.health === 'DOWN') {
        output = [
          line(`PING ${n.id} (${n.ip}) 56(84) bytes of data.`, 'dim'),
          line(`From bastion: Destination Host Unreachable (100% packet loss)`, 'red'),
        ];
      } else {
        output = [
          line(`PING ${n.id} (${n.ip}) 56(84) bytes of data.`, 'dim'),
          line(`64 bytes from ${n.ip}: icmp_seq=1 ttl=64 time=${n.latencyMs.toFixed(1)} ms`, 'green'),
          line(`64 bytes from ${n.ip}: icmp_seq=2 ttl=64 time=${(n.latencyMs + 0.6).toFixed(1)} ms`, 'green'),
          line(`--- ${n.id} ping statistics: 2 transmitted, ${n.packetLoss > 50 ? 1 : 2} received, ${n.packetLoss.toFixed(1)}% loss ---`, n.health === 'UP' ? 'cyan' : 'amber'),
        ];
      }
      break;
    }

    case 'trace': {
      const target = args[0]?.toLowerCase() as ComponentId | undefined;
      if (!target || !COMPONENT_IDS.includes(target)) {
        ok = false;
        next.invalidCommands += 1;
        output = [line(`trace: node '${args[0] ?? ''}' tidak ditemukan.`, 'red')];
        break;
      }
      const n = next.nodes[target];
      const hops: Array<[string, string]> = [
        ['bastion-gw', '10.0.0.1'],
        ['oran-midhaul-sw', '10.10.0.254'],
        ...(n.layer === 'RAN' ? [['cu_cp', next.nodes.cu_cp.ip] as [string, string]] : []),
        ...(n.layer === 'RIC' ? [['near_rt_ric', next.nodes.near_rt_ric.ip] as [string, string]] : []),
      ];
      output = [
        line(`traceroute to ${n.id} (${n.ip}), 30 hops max:`, 'cyan'),
        ...hops.map(([name, ip], idx) =>
          line(` ${idx + 1}  ${name.padEnd(16)} (${ip})  ${(1.2 + idx * 1.4).toFixed(1)} ms`, 'normal')
        ),
        n.health === 'DOWN'
          ? line(` ${hops.length + 1}  * * *  Request timed out (${n.id} DOWN)`, 'red')
          : line(` ${hops.length + 1}  ${n.id.padEnd(16)} (${n.ip})  ${n.latencyMs.toFixed(1)} ms [${getHealthBadge(n.health)}]`, n.health === 'UP' ? 'green' : 'amber'),
      ];
      break;
    }

    case 'scenario': {
      const unresolved = next.scenario.incidents.filter((i) => !i.resolved);
      output = [
        line(`=== SCENARIO BRIEFING [${next.scenario.seed}] ===`, 'cyan'),
        line(`Judul     : ${next.scenario.title}`, 'normal'),
        line(`Tier      : ${next.scenario.tier.name} | Level ${next.scenario.level} | Speed ${next.scenario.attackSpeedMultiplier}x`, 'dim'),
        line(`Briefing  : ${next.scenario.briefing}`, 'normal'),
        ...(next.scenario.chainedQueue.length > 0
          ? [line(`Gelombang Berantai Tersisa: ${next.scenario.chainedQueue.length} fase`, 'amber')]
          : []),
        line(`Insiden Aktif (${unresolved.length}/${next.scenario.incidents.length}):`, 'amber'),
        ...next.scenario.incidents.map((inc) =>
          line(
            `  [${inc.resolved ? 'SOLVED' : 'ACTIVE'}] ${inc.targetNode.toUpperCase()} — ${inc.title}: ${inc.description}`,
            inc.resolved ? 'green' : 'red'
          )
        ),
      ];
      break;
    }

    case 'hint': {
      const targetInc = next.scenario.incidents.find((i) => !i.resolved);
      if (!targetInc) {
        output = [line('Semua insiden sudah selesai!', 'green')];
        break;
      }
      const hintIdx = Math.min(targetInc.hints.length - 1, next.hintsUsed % targetInc.hints.length);
      next.hintsUsed += 1;
      output = [
        line(`[HINT #${next.hintsUsed} | -120 skor] Fokus ke '${targetInc.title}':`, 'amber'),
        line(`  -> ${targetInc.hints[hintIdx]}`, 'cyan'),
      ];
      break;
    }

    case 'mentor': {
      const question = args.join(' ').trim() || 'Analisa log dan kondisi jaringan saat ini, apa langkah investigasi terbaik?';
      openMentorWithQuestion = question;
      output = [line(`Menghubungkan ke Mentor AI (Gemini) dengan pertanyaan: "${question}" ...`, 'cyan')];
      break;
    }
  }

  if (pipeGrep && output.length > 0) {
    const k = pipeGrep.toLowerCase();
    output = output.filter((l) => l.text.toLowerCase().includes(k));
    if (output.length === 0) {
      output = [line(`(pipe grep '${pipeGrep}' tidak menghasilkan kecocokan)`, 'dim')];
    }
  }

  // Apply mild scramble distortion if terminal disruption is active
  if (next.elapsedSec < next.scrambleUntilSec && output.length > 0 && cmd !== 'forensics') {
    output = output.map((item) => ({
      ...item,
      text: maybeScrambleText(item.text),
    }));
  }

  next.commandsExecuted += 1;
  const { resolvedTitles, chainedTriggeredTitles } = evaluateAndHealState(next);
  recomputeMetrics(next, next.elapsedSec);

  if (resolvedTitles.length > 0) {
    output.push(
      ...resolvedTitles.map((title) =>
        line(`[SYSTEM VERIFIED] Insiden teratasi: ${title}`, 'green')
      )
    );
  }

  if (chainedTriggeredTitles.length > 0) {
    output.push(
      ...chainedTriggeredTitles.map((title) =>
        line(`[CHAINED ATTACK!] Fase berikutnya muncul: ${title}`, 'red')
      )
    );
  }

  return {
    nextState: next,
    lines: output,
    ok,
    clearTerminal,
    openMentorWithQuestion,
    resolvedIncidents: resolvedTitles,
    chainedTriggered: chainedTriggeredTitles,
  };
}
