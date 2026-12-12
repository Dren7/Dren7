import { COMPONENT_IDS } from '../engine/simulator';
import { XAPP_CATALOG } from '../engine/progression';
import { SimulationState } from '../types/oran';

export interface ParsedCommand {
  raw: string;
  cmd: string;
  args: string[];
  pipeGrep?: string;
}

export function tokenizeCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let mainPart = trimmed;
  let pipeGrep: string | undefined;
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx !== -1) {
    mainPart = trimmed.slice(0, pipeIdx).trim();
    const rhs = trimmed.slice(pipeIdx + 1).trim();
    const rhsTokens = splitQuotes(rhs);
    if (rhsTokens[0]?.toLowerCase() === 'grep' && rhsTokens[1]) {
      pipeGrep = rhsTokens.slice(1).join(' ');
    }
  }

  const tokens = splitQuotes(mainPart);
  if (tokens.length === 0) return null;

  return {
    raw: trimmed,
    cmd: tokens[0].toLowerCase(),
    args: tokens.slice(1),
    pipeGrep,
  };
}

function splitQuotes(str: string): string[] {
  const result: string[] = [];
  let current = '';
  let quoteChar: '"' | "'" | null = null;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quoteChar) {
      if (ch === quoteChar) {
        quoteChar = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quoteChar = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        result.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) result.push(current);
  return result;
}

export interface AutocompleteResult {
  completed: string;
  candidates: string[];
}

export function getAutocomplete(
  input: string,
  state: SimulationState,
  unlockedCommands: string[],
  unlockedXApps: string[]
): AutocompleteResult {
  const hasTrailingSpace = /\s$/.test(input);
  const tokens = splitQuotes(input.trimStart());

  const allRootCmds = [
    ...unlockedCommands,
    'clear',
    'whoami',
    'uname',
    'history',
  ];

  if (tokens.length === 0 || (tokens.length === 1 && !hasTrailingSpace)) {
    const prefix = (tokens[0] ?? '').toLowerCase();
    const matches = allRootCmds.filter((c) => c.startsWith(prefix));
    return buildResult('', prefix, matches);
  }

  const cmd = tokens[0].toLowerCase();
  const argIdx = hasTrailingSpace ? tokens.length - 1 : tokens.length - 2;
  const currentArg = hasTrailingSpace ? '' : tokens[tokens.length - 1] ?? '';

  if (['logs', 'restart', 'ping', 'trace', 'forensics', 'logrestore'].includes(cmd) && argIdx === 0) {
    const pool = ['logs', 'forensics', 'logrestore'].includes(cmd)
      ? [...COMPONENT_IDS, 'all']
      : [...COMPONENT_IDS];
    return buildResult(`${cmd} `, currentArg, pool.filter((p) => p.startsWith(currentArg)));
  }

  if (cmd === 'integrity' && argIdx === 0) {
    return buildResult('integrity ', currentArg, ['check', 'repair'].filter((s) => s.startsWith(currentArg)));
  }

  if (cmd === 'backdoor') {
    if (argIdx === 0) {
      return buildResult('backdoor ', currentArg, ['scan', 'purge'].filter((s) => s.startsWith(currentArg)));
    }
    if (argIdx === 1 && tokens[1].toLowerCase() === 'purge') {
      return buildResult('backdoor purge ', currentArg, [...COMPONENT_IDS].filter((p) => p.startsWith(currentArg)));
    }
  }

  if (cmd === 'config') {
    if (argIdx === 0) {
      return buildResult('config ', currentArg, ['show', 'set', 'edit'].filter((s) => s.startsWith(currentArg)));
    }
    if (argIdx === 1) {
      const sub = tokens[1].toLowerCase();
      if (sub === 'show') {
        const pool = [...COMPONENT_IDS, 'all'];
        return buildResult(`config ${sub} `, currentArg, pool.filter((p) => p.startsWith(currentArg)));
      }
      if (sub === 'set' || sub === 'edit') {
        const keys = Object.keys(state.configs);
        return buildResult(`config ${sub} `, currentArg, keys.filter((k) => k.startsWith(currentArg)));
      }
    }
  }

  if (cmd === 'ue') {
    if (argIdx === 0) {
      return buildResult('ue ', currentArg, ['list', 'detach'].filter((s) => s.startsWith(currentArg)));
    }
    if (argIdx === 1 && tokens[1].toLowerCase() === 'detach') {
      const activeIds = state.ues.filter((u) => u.state !== 'DETACHED').map((u) => u.id);
      return buildResult('ue detach ', currentArg, activeIds.filter((id) => id.startsWith(currentArg)));
    }
  }

  if (cmd === 'subscriber') {
    if (argIdx === 0) {
      return buildResult('subscriber ', currentArg, ['list', 'add', 'remove'].filter((s) => s.startsWith(currentArg)));
    }
    if (argIdx === 1 && (tokens[1].toLowerCase() === 'remove' || tokens[1].toLowerCase() === 'add')) {
      const imsis = state.subscribers.map((s) => s.imsi);
      return buildResult(`subscriber ${tokens[1]} `, currentArg, imsis.filter((i) => i.startsWith(currentArg)));
    }
  }

  if (cmd === 'xapp') {
    if (argIdx === 0) {
      return buildResult('xapp ', currentArg, ['list', 'install', 'remove'].filter((s) => s.startsWith(currentArg)));
    }
    if (argIdx === 1) {
      const sub = tokens[1].toLowerCase();
      if (sub === 'install') {
        const allNames = Array.from(new Set([...unlockedXApps, ...XAPP_CATALOG.map((x) => x.name)]));
        return buildResult('xapp install ', currentArg, allNames.filter((n) => n.startsWith(currentArg)));
      }
      if (sub === 'remove') {
        const installed = state.xapps.map((x) => x.name);
        return buildResult('xapp remove ', currentArg, installed.filter((n) => n.startsWith(currentArg)));
      }
    }
  }

  if (cmd === 'ric') {
    if (argIdx === 0) {
      return buildResult('ric ', currentArg, ['control', 'status'].filter((s) => s.startsWith(currentArg)));
    }
    if (argIdx === 1 && tokens[1].toLowerCase() === 'control') {
      const params = [
        'list',
        'interference_mitigation',
        'rach_backoff',
        'tx_power_offset',
        'e2_reconnect',
        'slice_throttle',
        'firewall_strict',
      ];
      return buildResult('ric control ', currentArg, params.filter((p) => p.startsWith(currentArg)));
    }
  }

  if (cmd === 'scenario' && argIdx === 0) {
    return buildResult('scenario ', currentArg, ['info'].filter((s) => s.startsWith(currentArg)));
  }

  return { completed: input, candidates: [] };
}

function buildResult(prefix: string, currentArg: string, matches: string[]): AutocompleteResult {
  if (matches.length === 0) {
    return { completed: `${prefix}${currentArg}`, candidates: [] };
  }
  if (matches.length === 1) {
    return { completed: `${prefix}${matches[0]} `, candidates: [] };
  }
  let lcp = matches[0];
  for (let i = 1; i < matches.length; i++) {
    while (!matches[i].startsWith(lcp) && lcp.length > 0) {
      lcp = lcp.slice(0, -1);
    }
  }
  return {
    completed: `${prefix}${lcp || currentArg}`,
    candidates: matches,
  };
}
