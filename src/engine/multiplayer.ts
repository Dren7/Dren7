import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ensureSignedIn,
  getFirebaseAuth,
  getFirebaseDb,
  handleFirestoreError,
  OperationType,
} from './firebaseClient';
import { createIncidentByType } from './generator';
import { SeededRNG } from './prng';
import {
  appendLog,
  applyIncidentToState,
  recomputeMetrics,
} from './simulator';
import {
  ComponentId,
  IncidentType,
  MultiplayerMode,
  MultiplayerRoom,
  RoomChatMessage,
  RoomEvent,
  RoomPlayer,
  RoomRole,
  SimulationState,
} from '../types/oran';

const LAST_ROOM_STORAGE_KEY = 'oran_active_multiplayer_room_v1';

export interface HackerAttackSpec {
  id: string;
  label: string;
  cost: number;
  incidentType?: IncidentType;
  disruptionType?: 'SHELL_LAG' | 'LOG_WIPE' | 'BACKDOOR';
  defaultTarget: ComponentId;
  description: string;
}

export const HACKER_ATTACK_CATALOG: HackerAttackSpec[] = [
  {
    id: 'AMF_CRASH',
    label: 'Crash AMF Core',
    cost: 28,
    incidentType: 'AMF_CRASH',
    defaultTarget: 'amf',
    description: 'Matikan AMF & korup SCTP heartbeat timer.',
  },
  {
    id: 'UE_FLOOD',
    label: 'RACH UE Flood',
    cost: 22,
    incidentType: 'UE_FLOOD',
    defaultTarget: 'gnb_01',
    description: 'Banjiri sel gNB_01 dengan perangkat rogue.',
  },
  {
    id: 'YAML_CORRUPT',
    label: 'Corrupt YAML Config',
    cost: 24,
    incidentType: 'YAML_CORRUPT',
    defaultTarget: 'amf',
    description: 'Rusak PLMN / F1 config node target.',
  },
  {
    id: 'DDOS_ATTACK',
    label: 'DDoS Botnet N3',
    cost: 34,
    incidentType: 'DDOS_ATTACK',
    defaultTarget: 'upf',
    description: 'Serangan DDoS massal di gateway UPF.',
  },
  {
    id: 'SHELL_LAG',
    label: 'Terminal Lag & Scramble',
    cost: 16,
    disruptionType: 'SHELL_LAG',
    defaultTarget: 'near_rt_ric',
    description: 'Perlambat terminal Admin & acak output 12s.',
  },
  {
    id: 'LOG_WIPE',
    label: 'Wipe Syslog Node',
    cost: 18,
    disruptionType: 'LOG_WIPE',
    defaultTarget: 'amf',
    description: 'Hapus jejak log pada node aktif.',
  },
  {
    id: 'BACKDOOR',
    label: 'Tanam Backdoor',
    cost: 30,
    disruptionType: 'BACKDOOR',
    defaultTarget: 'amf',
    description: 'Pasang rootkit persisten yang aktif lagi saat restart.',
  },
];

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function saveActiveRoomCode(code: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!code) window.localStorage.removeItem(LAST_ROOM_STORAGE_KEY);
    else window.localStorage.setItem(LAST_ROOM_STORAGE_KEY, code);
  } catch {
    // ignore
  }
}

export function loadActiveRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_ROOM_STORAGE_KEY);
  } catch {
    return null;
  }
}

function defaultRoleForJoin(mode: MultiplayerMode, existingPlayers: RoomPlayer[]): RoomRole {
  if (mode === 'RACE') return 'RACER';
  if (mode === 'RED_VS_BLUE') {
    const hasHacker = existingPlayers.some((p) => p.role === 'HACKER');
    return hasHacker ? 'ADMIN' : 'HACKER';
  }
  const coopRoles: RoomRole[] = ['CORE', 'RAN', 'RIC', 'UE'];
  const used = new Set(existingPlayers.map((p) => p.role));
  return coopRoles.find((r) => !used.has(r)) ?? coopRoles[existingPlayers.length % coopRoles.length];
}

export async function createMultiplayerRoom(params: {
  nickname: string;
  mode: MultiplayerMode;
  level: number;
  isPublic: boolean;
}): Promise<MultiplayerRoom> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  if (!db || !auth) throw new Error('Firebase belum terhubung.');
  const user = (await ensureSignedIn()) ?? auth.currentUser;
  if (!user) throw new Error('Autentikasi diperlukan untuk membuat room.');

  const roomCode = generateRoomCode();
  const seed = `MP-${roomCode}-${Date.now().toString(36).toUpperCase()}`;
  const maxPlayers = params.mode === 'RED_VS_BLUE' ? 2 : 4;
  const hostRole: RoomRole =
    params.mode === 'COOP' ? 'CORE' : params.mode === 'RACE' ? 'RACER' : 'ADMIN';

  const roomData = {
    roomCode,
    hostUid: user.uid,
    hostNickname: params.nickname,
    mode: params.mode,
    status: 'LOBBY' as const,
    level: Math.max(1, Math.min(999, params.level)),
    seed,
    isPublic: params.isPublic,
    maxPlayers,
    playerCount: 1,
    winnerUid: '',
    winnerNickname: '',
    startedAtMs: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const playerData = {
    uid: user.uid,
    nickname: params.nickname,
    role: hostRole,
    online: true,
    botControlled: false,
    progressPct: 0,
    finishedSec: 0,
    score: 0,
    lastSeenMs: Date.now(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'rooms', roomCode), roomData);
    await setDoc(doc(db, 'rooms', roomCode, 'players', user.uid), playerData);
    saveActiveRoomCode(roomCode);
    return {
      roomCode,
      hostUid: user.uid,
      hostNickname: params.nickname,
      mode: params.mode,
      status: 'LOBBY',
      level: roomData.level,
      seed,
      isPublic: params.isPublic,
      maxPlayers,
      playerCount: 1,
      winnerUid: '',
      winnerNickname: '',
      startedAtMs: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomCode}`);
  }
}

export async function joinMultiplayerRoom(
  rawCode: string,
  nickname: string
): Promise<MultiplayerRoom> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  if (!db || !auth) throw new Error('Firebase belum terhubung.');
  const user = (await ensureSignedIn()) ?? auth.currentUser;
  if (!user) throw new Error('Autentikasi diperlukan untuk masuk room.');

  const roomCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{4,6}$/.test(roomCode)) {
    throw new Error('Kode room harus 4–6 huruf/angka (misal OR4N7).');
  }

  const roomRef = doc(db, 'rooms', roomCode);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `rooms/${roomCode}`);
  }

  if (!roomSnap.exists()) {
    throw new Error(`Room '${roomCode}' tidak ditemukan.`);
  }
  const rData = roomSnap.data();
  if (rData.status === 'FINISHED') {
    throw new Error(`Room '${roomCode}' sudah selesai.`);
  }

  const playersSnap = await getDocs(collection(db, 'rooms', roomCode, 'players'));
  const players: RoomPlayer[] = playersSnap.docs.map((d) => d.data() as RoomPlayer);
  const existingMe = players.find((p) => p.uid === user.uid);

  if (!existingMe && players.length >= Number(rData.maxPlayers ?? 4)) {
    throw new Error(`Room '${roomCode}' sudah penuh.`);
  }

  const assignedRole = existingMe
    ? existingMe.role
    : defaultRoleForJoin(rData.mode as MultiplayerMode, players);

  const playerRef = doc(db, 'rooms', roomCode, 'players', user.uid);
  try {
    if (existingMe) {
      await updateDoc(playerRef, {
        nickname,
        online: true,
        botControlled: false,
        lastSeenMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(playerRef, {
        uid: user.uid,
        nickname,
        role: assignedRole,
        online: true,
        botControlled: false,
        progressPct: 0,
        finishedSec: 0,
        score: 0,
        lastSeenMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      if (rData.status === 'LOBBY') {
        await updateDoc(roomRef, {
          playerCount: Math.min(4, players.length + 1),
          updatedAt: serverTimestamp(),
        });
      }
    }
    saveActiveRoomCode(roomCode);
    return {
      roomCode,
      hostUid: String(rData.hostUid),
      hostNickname: String(rData.hostNickname),
      mode: rData.mode as MultiplayerMode,
      status: rData.status as MultiplayerRoom['status'],
      level: Number(rData.level ?? 1),
      seed: String(rData.seed),
      isPublic: Boolean(rData.isPublic),
      maxPlayers: Number(rData.maxPlayers ?? 4),
      playerCount: Number(rData.playerCount ?? players.length),
      winnerUid: String(rData.winnerUid ?? ''),
      winnerNickname: String(rData.winnerNickname ?? ''),
      startedAtMs: Number(rData.startedAtMs ?? 0),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomCode}/players/${user.uid}`);
  }
}

export async function fetchPublicRooms(): Promise<MultiplayerRoom[]> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  if (!db || !auth) return [];
  const user = (await ensureSignedIn()) ?? auth.currentUser;
  if (!user) return [];

  try {
    const q = query(collection(db, 'rooms'), where('isPublic', '==', true), limit(25));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MultiplayerRoom)
      .filter((r) => r.status !== 'FINISHED');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'rooms');
  }
}

export async function startMultiplayerMatch(roomCode: string, mode: MultiplayerMode, level: number): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      mode,
      level,
      status: 'PLAYING',
      startedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function claimMultiplayerOutcome(
  roomCode: string,
  winnerUid: string,
  winnerNickname: string
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      status: 'FINISHED',
      winnerUid,
      winnerNickname,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Another client may have finished simultaneously
  }
}

export async function sendRoomPlayerHeartbeat(
  roomCode: string,
  uid: string,
  patch: { progressPct?: number; score?: number; finishedSec?: number; role?: RoomRole }
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  try {
    await updateDoc(doc(db, 'rooms', roomCode, 'players', uid), {
      ...patch,
      online: true,
      botControlled: false,
      lastSeenMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient heartbeat failures
  }
}

export async function setPlayerBotTakeover(
  roomCode: string,
  targetUid: string,
  botControlled: boolean
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  try {
    await updateDoc(doc(db, 'rooms', roomCode, 'players', targetUid), {
      online: !botControlled,
      botControlled,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if host permission raced
  }
}

export async function pushRoomEvent(
  roomCode: string,
  ev: Omit<RoomEvent, 'id'> & { id?: string }
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const evId =
    ev.id ||
    `ev_${Math.round(ev.tSec * 10)}_${ev.uid.slice(0, 8)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'rooms', roomCode, 'events', evId), {
      uid: ev.uid,
      nickname: ev.nickname,
      tSec: Number(ev.tSec.toFixed(2)),
      eventType: ev.eventType,
      command: ev.command.slice(0, 160),
      attackType: ev.attackType.slice(0, 40),
      targetNode: ev.targetNode.slice(0, 32),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomCode}/events/${evId}`);
  }
}

export async function sendRoomChatMessage(
  roomCode: string,
  uid: string,
  nickname: string,
  text: string
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const clean = text.trim().slice(0, 160);
  if (!clean) return;
  const msgId = `msg_${Date.now()}_${uid.slice(0, 8)}`;
  try {
    await setDoc(doc(db, 'rooms', roomCode, 'chat', msgId), {
      uid,
      nickname,
      text: clean,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomCode}/chat/${msgId}`);
  }
}

export async function leaveMultiplayerRoom(roomCode: string, uid: string): Promise<void> {
  saveActiveRoomCode(null);
  const db = getFirebaseDb();
  if (!db) return;
  try {
    await deleteDoc(doc(db, 'rooms', roomCode, 'players', uid));
  } catch {
    // Ignore cleanup errors
  }
}

export function subscribeRoom(
  roomCode: string,
  onData: (room: MultiplayerRoom | null) => void,
  onErr?: (msg: string) => void
): () => void {
  const db = getFirebaseDb();
  if (!db) return () => {};
  return onSnapshot(
    doc(db, 'rooms', roomCode),
    (snap) => {
      onData(snap.exists() ? (snap.data() as MultiplayerRoom) : null);
    },
    (err) => {
      onErr?.(err.message);
    }
  );
}

export function subscribeRoomPlayers(
  roomCode: string,
  onData: (players: RoomPlayer[]) => void,
  onErr?: (msg: string) => void
): () => void {
  const db = getFirebaseDb();
  if (!db) return () => {};
  return onSnapshot(
    query(collection(db, 'rooms', roomCode, 'players'), limit(10)),
    (snap) => {
      onData(snap.docs.map((d) => d.data() as RoomPlayer));
    },
    (err) => {
      onErr?.(err.message);
    }
  );
}

export function subscribeRoomEvents(
  roomCode: string,
  onData: (events: RoomEvent[]) => void,
  onErr?: (msg: string) => void
): () => void {
  const db = getFirebaseDb();
  if (!db) return () => {};
  return onSnapshot(
    query(collection(db, 'rooms', roomCode, 'events'), orderBy('createdAt', 'asc'), limit(200)),
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid ?? ''),
            nickname: String(data.nickname ?? 'Agent'),
            tSec: Number(data.tSec ?? 0),
            eventType: data.eventType,
            command: String(data.command ?? ''),
            attackType: String(data.attackType ?? ''),
            targetNode: String(data.targetNode ?? ''),
          } as RoomEvent;
        })
      );
    },
    (err) => {
      onErr?.(err.message);
    }
  );
}

export function subscribeRoomChat(
  roomCode: string,
  onData: (msgs: RoomChatMessage[]) => void,
  onErr?: (msg: string) => void
): () => void {
  const db = getFirebaseDb();
  if (!db) return () => {};
  return onSnapshot(
    query(collection(db, 'rooms', roomCode, 'chat'), orderBy('createdAt', 'asc'), limit(40)),
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt as Timestamp | undefined;
          return {
            id: d.id,
            uid: String(data.uid ?? ''),
            nickname: String(data.nickname ?? 'Agent'),
            text: String(data.text ?? ''),
            createdAtMs: ts ? ts.toMillis() : Date.now(),
          };
        })
      );
    },
    (err) => {
      onErr?.(err.message);
    }
  );
}

/**
 * Deterministic application of a Red-vs-Blue Hacker attack event onto SimulationState.
 */
export function applyHackerAttackToSimState(
  prev: SimulationState,
  attackType: string,
  targetNode: string,
  evId: string
): SimulationState {
  const next: SimulationState = {
    ...prev,
    nodes: { ...prev.nodes },
    ues: [...prev.ues],
    subscribers: [...prev.subscribers],
    xapps: [...prev.xapps],
    configs: { ...prev.configs },
    ricParams: { ...prev.ricParams },
    logs: [...prev.logs],
    metrics: { ...prev.metrics },
    activeDisruptions: [...prev.activeDisruptions],
    scenario: {
      ...prev.scenario,
      incidents: [...prev.scenario.incidents],
    },
  };

  const target = (targetNode && targetNode in next.nodes ? targetNode : 'amf') as ComponentId;
  const spec = HACKER_ATTACK_CATALOG.find((a) => a.id === attackType);

  if (spec?.incidentType) {
    const rng = new SeededRNG(`${prev.scenario.seed}-${evId}`);
    const inc = createIncidentByType(spec.incidentType, rng, `RVB-${evId.slice(-4)}`, {
      hasBackdoorRespawn: false,
    });
    next.scenario.incidents.push(inc);
    applyIncidentToState(next, inc);
    next.isCompleted = false;
    appendLog(
      next,
      target,
      'CRIT',
      `[RED TEAM] Serangan hacker '${spec.label}' diluncurkan ke ${target}!`
    );
  } else if (attackType === 'SHELL_LAG') {
    next.terminalLagMs = 650;
    next.scrambleUntilSec = next.elapsedSec + 10;
    next.activeDisruptions = Array.from(
      new Set([...next.activeDisruptions, 'RED TEAM: Terminal Lag & Scramble (10s)'])
    );
    appendLog(next, 'kernel', 'WARN', `[RED TEAM] Input hijacking: terminal lag & scramble aktif!`);
  } else if (attackType === 'LOG_WIPE') {
    next.nodes[target] = { ...next.nodes[target], logsWiped: true };
    appendLog(next, target, 'CRIT', `[RED TEAM] Syslog ${target} dihapus! Gunakan 'logrestore ${target}'.`);
  } else if (attackType === 'BACKDOOR') {
    next.nodes[target] = { ...next.nodes[target], hasBackdoor: true, health: 'DEGRADED' };
    next.metrics.serverIntegrity = Math.max(5, next.metrics.serverIntegrity - 12);
    appendLog(next, target, 'CRIT', `[RED TEAM] Backdoor ditanam di ${target}! Jalankan 'backdoor purge ${target}'.`);
  }

  next.glitchTrigger = prev.glitchTrigger + 1;
  recomputeMetrics(next);
  return next;
}

/**
 * AI Bot takeover logic when a Co-op Admin or Red-vs-Blue player disconnects.
 */
export function computeBotTakeoverCommand(state: SimulationState, role: RoomRole): string | null {
  const unresolved = state.scenario.incidents.filter((i) => !i.resolved);
  if (unresolved.length === 0) return null;

  const layerMatch = unresolved.find((inc) => {
    const nodeLayer = state.nodes[inc.targetNode]?.layer;
    if (role === 'CORE' && nodeLayer === 'CORE') return true;
    if ((role === 'RAN' || role === 'UE') && nodeLayer === 'RAN') return true;
    if (role === 'RIC' && nodeLayer === 'RIC') return true;
    return false;
  });

  const target = layerMatch ?? unresolved[0];
  const node = state.nodes[target.targetNode];

  if (node?.logsWiped) {
    return `logrestore ${target.targetNode}`;
  }
  if (target.requiresBackdoorPurge && state.nodes[target.requiresBackdoorPurge]?.hasBackdoor) {
    return `backdoor purge ${target.requiresBackdoorPurge}`;
  }
  if (target.rogueUeIds && target.rogueUeIds.length > 0) {
    const rogue = state.ues.find((u) => target.rogueUeIds!.includes(u.id) && u.state !== 'DETACHED');
    if (rogue) return `ue detach ${rogue.id}`;
  }
  if (target.expectedConfigFixes && target.expectedConfigFixes.length > 0) {
    for (const fix of target.expectedConfigFixes) {
      const curr = state.configs[fix.key]?.value;
      if (curr && !fix.validValues.includes(curr)) {
        return `config set ${fix.key} ${fix.validValues[0]}`;
      }
    }
  }
  if (target.expectedSubscriberFix) {
    const s = target.expectedSubscriberFix;
    const sub = state.subscribers.find((x) => x.imsi === s.imsi);
    if (!sub || sub.slice !== s.slice || sub.status !== 'ACTIVE') {
      return `subscriber add ${s.imsi} ${s.slice} ${s.dnn ?? 'internet'}`;
    }
  }
  if (target.requiredXApp) {
    const installed = state.xapps.find((x) => x.name === target.requiredXApp && x.state === 'RUNNING');
    if (!installed) return `xapp install ${target.requiredXApp}`;
  }
  if (target.expectedRicControls && target.expectedRicControls.length > 0) {
    for (const ctrl of target.expectedRicControls) {
      if (!ctrl.validValues.includes(state.ricParams[ctrl.param])) {
        return `ric control ${ctrl.param} ${ctrl.validValues[0]}`;
      }
    }
  }
  if (target.requiresRestartOf && target.requiresRestartOf.length > 0) {
    return `restart ${target.requiresRestartOf[0]}`;
  }

  return `logs ${target.targetNode}`;
}
