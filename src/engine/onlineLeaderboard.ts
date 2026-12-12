import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  ensureSignedIn,
  getFirebaseAuth,
  getFirebaseDb,
  handleFirestoreError,
  OperationType,
} from './firebaseClient';
import { getTodaySeedString } from './prng';
import { reconstructReplayTimeline } from './replay';
import {
  OnlineLeaderboardEntry,
  PlayerProgress,
  RankTitle,
  ReplayRecord,
} from '../types/oran';

export function sanitizeNickname(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\- ]/g, '').trim();
  return cleaned.slice(0, 24);
}

export function isValidNickname(name: string): boolean {
  return /^[a-zA-Z0-9_\- ]{2,24}$/.test(name.trim());
}

/**
 * Deterministic replay verification (basic anti-cheat):
 * Reconstructs the level from seed + adaptiveSkill + commands and checks:
 * 1) Victory/outcome claim matches deterministic timeline or survival state
 * 2) Score sits within sane theoretical bounds for the level & mode
 */
export function verifyReplayEntry(entry: OnlineLeaderboardEntry): boolean {
  if (!entry.seed || !Array.isArray(entry.events) || entry.level < 1) {
    return false;
  }
  if (entry.score < 0 || entry.score > 5_000_000) {
    return false;
  }
  try {
    const fakeRecord: ReplayRecord = {
      id: entry.id,
      version: 1,
      createdAtIso: new Date(entry.createdAtMs || Date.now()).toISOString(),
      mode: entry.mode,
      level: entry.level,
      seed: entry.seed,
      adaptiveSkill: Math.max(0.5, Math.min(2.0, entry.adaptiveSkill || 1.0)),
      tierName: entry.tierName,
      isBoss: entry.isBoss,
      victory: entry.victory,
      durationSec: Math.max(1, entry.durationSec),
      timeLimitSec: 600,
      score: entry.score,
      stars: entry.stars,
      events: entry.events,
      postMortem: entry.postMortem,
    };
    const frames = reconstructReplayTimeline(fakeRecord);
    const last = frames[frames.length - 1];
    if (!last) return false;
    if (entry.victory && entry.mode !== 'SURVIVAL' && !last.state.isCompleted) {
      return false;
    }
    const maxTheoreticalScore =
      1000 + entry.level * 300 + (entry.isBoss ? 1200 : 0) + 600 * 4 + 350 + 600 + (entry.mode === 'SURVIVAL' ? 50000 : 0);
    if (entry.score > maxTheoreticalScore) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncPlayerProfileToCloud(progress: PlayerProgress): Promise<void> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  if (!db || !auth) return;

  const nick = sanitizeNickname(progress.nickname);
  if (!isValidNickname(nick)) return;

  const user = (await ensureSignedIn()) ?? auth.currentUser;
  if (!user) return;

  const path = `players/${user.uid}`;
  const ref = doc(db, 'players', user.uid);
  const rank: RankTitle =
    progress.xp >= 4500
      ? 'Root God'
      : progress.xp >= 2000
      ? 'Network Architect'
      : progress.xp >= 650
      ? 'Sysadmin'
      : 'Junior Admin';

  const cleanFriends = progress.friendNicknames
    .map(sanitizeNickname)
    .filter((f) => isValidNickname(f))
    .slice(0, 30);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        nickname: nick,
        highestLevel: Math.max(1, Math.min(999, Math.round(progress.highestCampaignLevel))),
        xp: Math.max(0, Math.min(10_000_000, Math.round(progress.xp))),
        rank,
        friendNicknames: cleanFriends,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          nickname: nick,
          highestLevel: Math.max(1, Math.min(999, Math.round(progress.highestCampaignLevel))),
          xp: Math.max(0, Math.min(10_000_000, Math.round(progress.xp))),
          rank,
          friendNicknames: cleanFriends,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitOnlineLeaderboardEntry(
  replay: ReplayRecord,
  progress: PlayerProgress,
  rank: RankTitle
): Promise<boolean> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  if (!db || !auth) return false;

  const nick = sanitizeNickname(progress.nickname);
  if (!isValidNickname(nick)) return false;

  const user = (await ensureSignedIn()) ?? auth.currentUser;
  if (!user) return false;

  const safeId = `lb_${user.uid.slice(0, 12)}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `leaderboard/${safeId}`;

  // Compact replay events to stay strictly within schema bounds (<= 250)
  const compactEvents = replay.events.slice(0, 240).map((ev) => ({
    id: ev.id.slice(0, 48),
    tSec: Number(ev.tSec.toFixed(2)),
    type: ev.type,
    markerColor: ev.markerColor,
    label: ev.label.slice(0, 120),
    ...(ev.command ? { command: ev.command.slice(0, 120) } : {}),
    ...(typeof ev.commandOk === 'boolean' ? { commandOk: ev.commandOk } : {}),
    ...(typeof ev.integrityAfter === 'number'
      ? { integrityAfter: Math.round(ev.integrityAfter) }
      : {}),
    ...(typeof ev.slaAfter === 'number' ? { slaAfter: Math.round(ev.slaAfter) } : {}),
    ...(ev.outcome ? { outcome: ev.outcome } : {}),
  }));

  const payload = {
    uid: user.uid,
    nickname: nick,
    mode: replay.mode,
    level: Math.max(1, Math.min(999, Math.round(replay.level))),
    xp: Math.max(0, Math.min(10_000_000, Math.round(progress.xp))),
    rank,
    score: Math.max(0, Math.min(5_000_000, Math.round(replay.score))),
    stars: Math.max(0, Math.min(3, Math.round(replay.stars))),
    avgResponseSec: Number(Math.max(0, Math.min(3600, replay.postMortem.avgResponseSec)).toFixed(1)),
    durationSec: Number(Math.max(1, Math.min(7200, replay.durationSec)).toFixed(1)),
    adaptiveSkill: Number(Math.max(0.5, Math.min(2.0, replay.adaptiveSkill)).toFixed(2)),
    tierName: (replay.tierName || 'Script Kiddie').slice(0, 40),
    isBoss: Boolean(replay.isBoss),
    victory: Boolean(replay.victory),
    seed: replay.seed.slice(0, 64),
    dailyDate: replay.mode === 'DAILY' ? getTodaySeedString() : '',
    events: compactEvents,
    postMortem: {
      avgResponseSec: replay.postMortem.avgResponseSec,
      totalCommands: replay.postMortem.totalCommands,
      validCommands: replay.postMortem.validCommands,
      invalidCommands: replay.postMortem.invalidCommands,
      accuracyPct: replay.postMortem.accuracyPct,
      efficiencyScore: replay.postMortem.efficiencyScore,
      missedAttacks: replay.postMortem.missedAttacks.slice(0, 15),
      turningPointSec: replay.postMortem.turningPointSec,
      turningPointReason: replay.postMortem.turningPointReason.slice(0, 200),
      fatalMistake: replay.postMortem.fatalMistake,
      score: replay.postMortem.score,
      stars: replay.postMortem.stars,
    },
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'leaderboard', safeId), payload);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export type LeaderboardFilter = 'GLOBAL' | 'FRIENDS' | 'WEEKLY' | 'DAILY';

export async function fetchOnlineLeaderboard(
  filter: LeaderboardFilter,
  friendNicknames: string[],
  myNickname: string
): Promise<OnlineLeaderboardEntry[]> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  if (!db || !auth) return [];

  const user = (await ensureSignedIn()) ?? auth.currentUser;
  if (!user) return [];

  const path = 'leaderboard';
  try {
    let q;
    if (filter === 'DAILY') {
      q = query(
        collection(db, path),
        where('dailyDate', '==', getTodaySeedString()),
        limit(60)
      );
    } else if (filter === 'WEEKLY') {
      const weekAgo = Timestamp.fromDate(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
      q = query(
        collection(db, path),
        where('createdAt', '>=', weekAgo),
        orderBy('createdAt', 'desc'),
        limit(80)
      );
    } else {
      q = query(collection(db, path), orderBy('score', 'desc'), limit(60));
    }

    const snap = await getDocs(q);
    let rows: OnlineLeaderboardEntry[] = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt as Timestamp | undefined;
      const entry: OnlineLeaderboardEntry = {
        id: d.id,
        uid: String(data.uid ?? ''),
        nickname: String(data.nickname ?? 'Unknown'),
        mode: data.mode,
        level: Number(data.level ?? 1),
        xp: Number(data.xp ?? 0),
        rank: data.rank,
        score: Number(data.score ?? 0),
        stars: Number(data.stars ?? 0),
        avgResponseSec: Number(data.avgResponseSec ?? 0),
        durationSec: Number(data.durationSec ?? 1),
        adaptiveSkill: Number(data.adaptiveSkill ?? 1.0),
        tierName: String(data.tierName ?? 'Script Kiddie'),
        isBoss: Boolean(data.isBoss),
        victory: Boolean(data.victory),
        seed: String(data.seed ?? ''),
        dailyDate: String(data.dailyDate ?? ''),
        events: Array.isArray(data.events) ? data.events : [],
        postMortem: data.postMortem,
        createdAtMs: ts ? ts.toMillis() : Date.now(),
      };
      entry.verifiedReplay = verifyReplayEntry(entry);
      return entry;
    });

    if (filter === 'FRIENDS') {
      const allowedSet = new Set(
        [...friendNicknames, myNickname]
          .map((n) => n.trim().toLowerCase())
          .filter(Boolean)
      );
      rows = rows.filter((r) => allowedSet.has(r.nickname.trim().toLowerCase()));
    }

    rows.sort((a, b) => b.score - a.score);
    return rows.slice(0, 35);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function onlineEntryToReplayRecord(entry: OnlineLeaderboardEntry): ReplayRecord {
  return {
    id: entry.id,
    version: 1,
    createdAtIso: new Date(entry.createdAtMs || Date.now()).toISOString(),
    mode: entry.mode,
    level: entry.level,
    seed: entry.seed,
    adaptiveSkill: entry.adaptiveSkill,
    tierName: entry.tierName,
    isBoss: entry.isBoss,
    victory: entry.victory,
    durationSec: entry.durationSec,
    timeLimitSec: 600,
    score: entry.score,
    stars: entry.stars,
    events: entry.events,
    postMortem: entry.postMortem,
  };
}
