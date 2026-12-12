# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Zero PII Storage**: Neither `players`, `leaderboard`, nor `rooms` ever stores email, phone, address, or OAuth tokens—only `uid` and public `nickname`.
2. **Owner-Only Profile & Score Attribution**: A user may only create/update `players/{uid}` where `uid == request.auth.uid`, and may only submit `leaderboard/{entryId}` where `uid == request.auth.uid`. Leaderboard entries are immutable once written (`allow update: if false`).
3. **Room Master Gate**: Subcollections `/rooms/{roomCode}/players`, `/events`, and `/chat` verify parent room existence via `exists()`/`get()` and validate membership for events/chat.
4. **Terminal State Locking**: Once `rooms/{roomCode}.status == 'FINISHED'`, state transitions back to `LOBBY` or `PLAYING` are forbidden (unless rematch creates a new room/event stream). Wait—for seamless rematch? Better to keep `FINISHED` terminal and create a fresh room or use strict state transitions `LOBBY -> PLAYING -> FINISHED`.
5. **Server Timestamps**: All `createdAt` and `updatedAt` fields must equal `request.time`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Player Create**: `{ uid: "victim_uid", nickname: "Hacker" }` while signed in as `"attacker_uid"`.
2. **Shadow Field Injection on Player Update**: `{ nickname: "Valid", isAdmin: true }` — blocked by `hasOnly(...)`.
3. **Immutable `createdAt` Tamper on Player Update**: Modifying `createdAt` during `updateDoc` — blocked by `incoming().createdAt == existing().createdAt`.
4. **Leaderboard Score Inflation / Forged Owner**: Creating `/leaderboard/abc` with `uid: "other_uid"` or `score: 999999999` — blocked by UID match & range check `score <= 5000000`.
5. **Leaderboard Post-Submit Edit**: Updating `score` on an existing `/leaderboard/{id}` document — blocked by `allow update: if false`.
6. **ID Poisoning**: Creating `/players/../../evil` or 1.5KB document ID — blocked by `isValidId()`.
7. **Unbounded Array Bomb**: Setting `friendNicknames` to 100 entries or `events` to 5000 items — blocked by `.size()` bounds.
8. **Room Terminal State Reopen**: Updating `/rooms/{code}` when `existing().status == 'FINISHED'` to alter `winnerUid` — blocked by terminal lock.
9. **Non-Host Room Hijack**: Non-host user attempting to change `mode`, `level`, `seed`, or `status` of `/rooms/{code}` — blocked by `existing().hostUid == request.auth.uid`.
10. **Non-Member Event Injection**: User who is not a member of `/rooms/{code}/players/{uid}` writing to `/rooms/{code}/events/{id}` — blocked by `exists(/databases/.../players/$(request.auth.uid))`.
11. **Timestamp Forgery**: Sending `createdAt: Timestamp(2099-01-01)` instead of `serverTimestamp()` — blocked by `incoming().createdAt == request.time`.
12. **Blanket Query Scraping of Players**: Running `getDocs(collection(db, 'players'))` without `where('uid', '==', auth.uid)` — blocked by `allow list: if isSignedIn() && resource.data.uid == request.auth.uid`.
