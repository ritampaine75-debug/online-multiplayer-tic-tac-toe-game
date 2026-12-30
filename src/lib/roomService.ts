import {
  DatabaseReference,
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  TransactionResult,
  update,
} from 'firebase/database';
import { db } from './firebase';
import {
  checkWinner,
  EMPTY_BOARD,
  formatFirebaseError,
  generateRoomCode,
  getNextStarter,
  isPlayerActuallyOnline,
  isValidRoomCode,
  MATCHMAKING_STALE_MS,
  MATCH_REQUEST_TTL_MS,
  PRESENCE_STALE_MS,
  setBoardCell,
} from './gameLogic';
import {
  LeaderboardRecord,
  MatchmakingWaiting,
  MatchRequest,
  PlayerSymbol,
  PresenceRecord,
  PresenceStatus,
  RoomData,
  RoomMode,
} from '../types/game';

export class RoomActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomActionError';
  }
}

/**
 * Runs a Firebase RTDB transaction reliably by attaching a temporary onValue listener
 * and fetching the latest server snapshot first.
 *
 * Without an active listener on the path, RTDB invokes the update callback with `null`
 * on the first local pass — causing guards like `if (!current) return undefined;` to
 * abort locally with `committed: false` before ever contacting the server.
 */
async function runPrimedTransaction<T>(
  dbRef: DatabaseReference,
  updateFn: (current: T | null) => T | null | undefined
): Promise<TransactionResult> {
  const unsubscribe = onValue(
    dbRef,
    () => {},
    () => {}
  );
  try {
    await get(dbRef);
    return await runTransaction(dbRef, updateFn, { applyLocally: false });
  } finally {
    unsubscribe();
  }
}

function buildInitialRoom(
  code: string,
  mode: RoomMode,
  uid: string,
  name: string,
  nowMs: number
): RoomData {
  return {
    code,
    mode,
    status: 'waiting',
    players: {
      X: {
        uid,
        name,
        online: true,
        lastSeen: nowMs,
      },
    },
    board: EMPTY_BOARD,
    turn: 'X',
    winner: null,
    winningLine: null,
    scores: {
      X: 0,
      O: 0,
      draws: 0,
    },
    rematch: {
      X: false,
      O: false,
    },
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

/**
 * Sets presence/{uid} online (including uid & status) and registers onDisconnect to mark offline.
 */
export async function syncPresenceOnline(
  uid: string,
  name: string,
  status: PresenceStatus = 'lobby'
): Promise<void> {
  const presenceRef = ref(db, `presence/${uid}`);
  await onDisconnect(presenceRef).set({
    uid,
    name,
    online: false,
    lastSeen: serverTimestamp(),
    status: 'lobby',
  });
  await set(presenceRef, {
    uid,
    name,
    online: true,
    lastSeen: serverTimestamp(),
    status,
  });
}

export async function updatePresenceHeartbeat(
  uid: string,
  name: string,
  status: PresenceStatus = 'lobby'
): Promise<void> {
  const presenceRef = ref(db, `presence/${uid}`);
  await update(presenceRef, {
    uid,
    name,
    online: true,
    lastSeen: serverTimestamp(),
    status,
  });
}

/**
 * Registers room player presence & onDisconnect handlers.
 *
 * - Random matchmaking host while waiting: remove both matchmaking/waiting and rooms/{code}
 *   on disconnect so no ghost matchmaking rooms remain.
 * - Private room host while waiting OR either player during play/finished: mark player
 *   online=false and update lastSeen on disconnect, keeping the room intact so brief mobile
 *   tab switches (e.g., copying/sharing a room code) never wipe out a live room.
 */
export async function syncRoomPlayerPresence(
  roomCode: string,
  role: PlayerSymbol,
  uid: string,
  name: string,
  options: { isWaitingHost: boolean; isRandomWaiting: boolean }
): Promise<void> {
  const roomRef = ref(db, `rooms/${roomCode}`);
  const playerRef = ref(db, `rooms/${roomCode}/players/${role}`);
  const waitingRef = ref(db, 'matchmaking/waiting');

  if (options.isWaitingHost && options.isRandomWaiting) {
    await onDisconnect(playerRef).cancel().catch(() => {});
    await onDisconnect(roomRef).remove();
    await onDisconnect(waitingRef).remove();
  } else {
    await onDisconnect(roomRef).cancel().catch(() => {});
    await onDisconnect(waitingRef).cancel().catch(() => {});
    await onDisconnect(playerRef).update({
      online: false,
      lastSeen: serverTimestamp(),
    });
  }

  await update(playerRef, {
    uid,
    name,
    online: true,
    lastSeen: serverTimestamp(),
  });
}

export async function cancelRoomOnDisconnect(roomCode: string, role: PlayerSymbol): Promise<void> {
  const roomRef = ref(db, `rooms/${roomCode}`);
  const playerRef = ref(db, `rooms/${roomCode}/players/${role}`);
  const waitingRef = ref(db, 'matchmaking/waiting');
  await Promise.allSettled([
    onDisconnect(roomRef).cancel(),
    onDisconnect(playerRef).cancel(),
    onDisconnect(waitingRef).cancel(),
  ]);
}

export async function updateRoomPlayerHeartbeat(
  roomCode: string,
  role: PlayerSymbol
): Promise<void> {
  const playerRef = ref(db, `rooms/${roomCode}/players/${role}`);
  await update(playerRef, {
    online: true,
    lastSeen: serverTimestamp(),
  });
}

/**
 * Generates a unique 4-digit room code and creates the room in RTDB atomically.
 *
 * - Reads rooms/{code} first; only retries with a new code on a genuine collision
 *   (room already exists).
 * - Awaits the transaction and verifies both `tx.committed` AND that the persisted
 *   snapshot exists with `players.X.uid === uid`.
 * - Any write error (such as PERMISSION_DENIED) is logged via console.error and thrown.
 */
async function createUniqueRoom(
  uid: string,
  name: string,
  mode: RoomMode,
  serverNow: number
): Promise<string> {
  const maxAttempts = 12;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const code = generateRoomCode();
    const roomRef = ref(db, `rooms/${code}`);

    // First verify whether this 4-digit code already exists (genuine collision check)
    const preCheck = await get(roomRef);
    if (preCheck.exists()) {
      continue;
    }

    const initialRoom = buildInitialRoom(code, mode, uid, name, serverNow);
    const tx = await runPrimedTransaction<RoomData>(roomRef, (current) => {
      if (current !== null) {
        return undefined; // Genuine race collision — abort and retry with new code
      }
      return initialRoom;
    });

    if (tx.committed) {
      const saved = tx.snapshot.val() as RoomData | null;
      if (
        tx.snapshot.exists() &&
        saved?.code === code &&
        saved?.players?.X?.uid === uid &&
        saved?.board === EMPTY_BOARD &&
        saved?.status === 'waiting' &&
        saved?.turn === 'X'
      ) {
        // Double-check the node is actually readable on the server
        const verifySnap = await get(roomRef);
        if (verifySnap.exists() && (verifySnap.val() as RoomData)?.players?.X?.uid === uid) {
          return code;
        }
      }
      const err = new RoomActionError(
        `Room ${code} write committed but could not be verified on the server.`
      );
      console.error('[createUniqueRoom] Verification failed:', err, saved);
      throw err;
    }

    // Transaction did not commit: check whether it was a genuine collision or a failure
    const postCheck = await get(roomRef);
    if (postCheck.exists()) {
      continue; // Another player claimed this exact code concurrently — retry
    }

    const err = new RoomActionError(
      `Failed to create room ${code}: transaction did not commit.`
    );
    console.error('[createUniqueRoom] Transaction aborted without collision:', {
      code,
      mode,
      uid,
      committed: tx.committed,
    });
    throw err;
  }
  throw new RoomActionError('Could not allocate a unique room code. Please try again.');
}

export async function createPrivateRoom(
  uid: string,
  name: string,
  serverNow: number
): Promise<{ roomCode: string; role: PlayerSymbol; mode: RoomMode }> {
  try {
    const roomCode = await createUniqueRoom(uid, name, 'private', serverNow);
    await syncRoomPlayerPresence(roomCode, 'X', uid, name, {
      isWaitingHost: true,
      isRandomWaiting: false,
    });
    return { roomCode, role: 'X', mode: 'private' };
  } catch (err) {
    console.error('[createPrivateRoom] Error:', err);
    if (err instanceof RoomActionError) throw err;
    throw new RoomActionError(formatFirebaseError(err));
  }
}

export async function joinRoomByCode(
  uid: string,
  name: string,
  rawCode: string,
  serverNow: number,
  options?: { allowRejoinOwnSeat?: boolean }
): Promise<{ roomCode: string; role: PlayerSymbol; mode: RoomMode; roomStatus: RoomData['status'] }> {
  const code = rawCode.trim();
  if (!isValidRoomCode(code)) {
    throw new RoomActionError('Enter a valid 4-digit room code.');
  }

  try {
    const roomRef = ref(db, `rooms/${code}`);
    const snap = await get(roomRef);

    if (!snap.exists()) {
      throw new RoomActionError('Room not found. Double-check the 4-digit code.');
    }

    const existing = snap.val() as RoomData;
    const playerX = existing.players?.X;
    const playerO = existing.players?.O;
    const mode: RoomMode = existing.mode === 'random' ? 'random' : 'private';

    if (options?.allowRejoinOwnSeat) {
      if (playerX?.uid === uid) {
        await syncRoomPlayerPresence(code, 'X', uid, name, {
          isWaitingHost: existing.status === 'waiting',
          isRandomWaiting: existing.status === 'waiting' && mode === 'random',
        });
        return { roomCode: code, role: 'X', mode, roomStatus: existing.status };
      }
      if (playerO?.uid === uid) {
        await syncRoomPlayerPresence(code, 'O', uid, name, {
          isWaitingHost: false,
          isRandomWaiting: false,
        });
        return { roomCode: code, role: 'O', mode, roomStatus: existing.status };
      }
    }

    if (playerX?.uid === uid) {
      throw new RoomActionError('You cannot join your own room.');
    }
    if (playerO?.uid === uid) {
      throw new RoomActionError('You are already in this room.');
    }
    if (playerO || existing.status !== 'waiting') {
      throw new RoomActionError('This room is already full or in progress.');
    }
    if (!isPlayerActuallyOnline(playerX, serverNow)) {
      throw new RoomActionError('The host of this room appears to be offline.');
    }

    let abortReason: string | null = null;
    const tx = await runPrimedTransaction<RoomData>(roomRef, (current) => {
      abortReason = null;
      if (!current) {
        abortReason = 'Room is no longer available.';
        return undefined;
      }
      if (current.players?.X?.uid === uid) {
        abortReason = 'You cannot join your own room.';
        return undefined;
      }
      if (current.players?.O || current.status !== 'waiting') {
        abortReason = 'This room is already full.';
        return undefined;
      }
      return {
        ...current,
        status: 'playing' as const,
        players: {
          X: current.players?.X ?? null,
          O: {
            uid,
            name,
            online: true,
            lastSeen: serverNow,
          },
        },
        turn: 'X' as const,
        winner: null,
        winningLine: null,
        rematch: { X: false, O: false },
        updatedAt: serverNow,
      };
    });

    if (!tx.committed) {
      const err = new RoomActionError(abortReason || 'Could not join room. Please try again.');
      console.error('[joinRoomByCode] Transaction aborted:', { code, abortReason });
      throw err;
    }

    // If this happened to be a random waiting room, clear matchmaking slot if pointing here
    await clearWaitingSlotIfMatches(code).catch((e) =>
      console.error('[joinRoomByCode] Failed clearing matchmaking slot:', e)
    );

    await syncRoomPlayerPresence(code, 'O', uid, name, {
      isWaitingHost: false,
      isRandomWaiting: false,
    });

    return { roomCode: code, role: 'O', mode, roomStatus: 'playing' };
  } catch (err) {
    console.error('[joinRoomByCode] Error:', err);
    if (err instanceof RoomActionError) throw err;
    throw new RoomActionError(formatFirebaseError(err));
  }
}

async function clearWaitingSlotIfMatches(roomCode: string): Promise<void> {
  const waitingRef = ref(db, 'matchmaking/waiting');
  await runPrimedTransaction<MatchmakingWaiting>(waitingRef, (current) => {
    if (!current) return undefined;
    if (current.roomCode !== roomCode) return undefined;
    return null;
  });
}

async function clearWaitingSlotIfOwnedOrDead(
  uid: string,
  expectedRoomCode: string
): Promise<void> {
  const waitingRef = ref(db, 'matchmaking/waiting');
  await runPrimedTransaction<MatchmakingWaiting>(waitingRef, (current) => {
    if (!current) return undefined;
    if (current.uid !== uid && current.roomCode !== expectedRoomCode) {
      return undefined;
    }
    return null;
  });
}

/**
 * Random matchmaking flow:
 * 1. Inspect matchmaking/waiting. If another real online player is waiting with a valid open room,
 *    atomically join their room as O and clear the waiting slot.
 * 2. Otherwise create a random waiting room (verifying it actually exists in RTDB!) and
 *    atomically claim matchmaking/waiting via runPrimedTransaction.
 * 3. Only return/show waiting screen after BOTH room creation and waiting-slot commit succeed.
 * 4. On race where another player claimed the slot first, delete our unused room and retry.
 */
export async function findOrCreateRandomMatch(
  uid: string,
  name: string,
  getServerNow: () => number
): Promise<{ roomCode: string; role: PlayerSymbol; mode: RoomMode; matchedImmediately: boolean }> {
  const waitingRef = ref(db, 'matchmaking/waiting');

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const now = getServerNow();
      const waitingSnap = await get(waitingRef);
      const waiting = waitingSnap.exists() ? (waitingSnap.val() as MatchmakingWaiting) : null;

      if (waiting && waiting.roomCode && isValidRoomCode(waiting.roomCode)) {
        const isStale =
          typeof waiting.createdAt !== 'number' || now - waiting.createdAt > MATCHMAKING_STALE_MS;
        const isMine = waiting.uid === uid;

        if (!isStale && !isMine) {
          // Verify room & host online status before committing to join
          const [roomSnap, presenceSnap] = await Promise.all([
            get(ref(db, `rooms/${waiting.roomCode}`)),
            get(ref(db, `presence/${waiting.uid}`)),
          ]);

          const roomData = roomSnap.exists() ? (roomSnap.val() as RoomData) : null;
          const hostPresence = presenceSnap.exists() ? (presenceSnap.val() as PresenceRecord) : null;

          const hostAlive =
            roomData !== null &&
            roomData.status === 'waiting' &&
            !roomData.players?.O &&
            roomData.players?.X?.uid === waiting.uid &&
            isPlayerActuallyOnline(roomData.players?.X, now) &&
            (hostPresence === null || hostPresence.online !== false);

          if (hostAlive) {
            const roomRef = ref(db, `rooms/${waiting.roomCode}`);
            const joinTx = await runPrimedTransaction<RoomData>(roomRef, (current) => {
              if (
                !current ||
                current.status !== 'waiting' ||
                current.players?.O ||
                current.players?.X?.uid === uid
              ) {
                return undefined;
              }
              return {
                ...current,
                status: 'playing' as const,
                players: {
                  X: current.players?.X ?? null,
                  O: {
                    uid,
                    name,
                    online: true,
                    lastSeen: now,
                  },
                },
                turn: 'X' as const,
                winner: null,
                winningLine: null,
                rematch: { X: false, O: false },
                updatedAt: now,
              };
            });

            if (joinTx.committed) {
              await clearWaitingSlotIfMatches(waiting.roomCode).catch((e) =>
                console.error('[findOrCreateRandomMatch] Failed clearing waiting slot:', e)
              );
              await syncRoomPlayerPresence(waiting.roomCode, 'O', uid, name, {
                isWaitingHost: false,
                isRandomWaiting: false,
              });
              return {
                roomCode: waiting.roomCode,
                role: 'O',
                mode: 'random',
                matchedImmediately: true,
              };
            }
          } else {
            // Waiting entry points to a missing/full/offline room — clear it so next player isn't blocked
            await clearWaitingSlotIfOwnedOrDead(uid, waiting.roomCode).catch((e) =>
              console.error('[findOrCreateRandomMatch] Failed clearing dead waiting slot:', e)
            );
          }
        } else if (isMine && !isStale) {
          // Clean up own leftover slot & room before creating a fresh one
          await clearWaitingSlotIfOwnedOrDead(uid, waiting.roomCode).catch((e) =>
            console.error('[findOrCreateRandomMatch] Failed clearing own waiting slot:', e)
          );
          const oldRoomRef = ref(db, `rooms/${waiting.roomCode}`);
          const oldRoomSnap = await get(oldRoomRef);
          if (oldRoomSnap.exists()) {
            const oldRoom = oldRoomSnap.val() as RoomData;
            if (oldRoom.status === 'waiting' && oldRoom.players?.X?.uid === uid && !oldRoom.players?.O) {
              await remove(oldRoomRef).catch((e) =>
                console.error('[findOrCreateRandomMatch] Failed deleting old waiting room:', e)
              );
            }
          }
        }
      }

      // Create & verify random waiting room in RTDB FIRST
      const newRoomCode = await createUniqueRoom(uid, name, 'random', getServerNow());
      const claimNow = getServerNow();

      const claimTx = await runPrimedTransaction<MatchmakingWaiting>(waitingRef, (current) => {
        if (current !== null) {
          const currentStale =
            typeof current.createdAt !== 'number' ||
            claimNow - current.createdAt > MATCHMAKING_STALE_MS;
          const currentIsMine = current.uid === uid;
          if (!currentStale && !currentIsMine) {
            return undefined; // Another fresh player claimed the slot while we created our room
          }
        }
        return {
          uid,
          name,
          roomCode: newRoomCode,
          createdAt: claimNow,
        };
      });

      if (claimTx.committed) {
        await syncRoomPlayerPresence(newRoomCode, 'X', uid, name, {
          isWaitingHost: true,
          isRandomWaiting: true,
        });
        return {
          roomCode: newRoomCode,
          role: 'X',
          mode: 'random',
          matchedImmediately: false,
        };
      }

      // Someone else claimed the waiting slot first; clean up our unused room and retry matching them
      await remove(ref(db, `rooms/${newRoomCode}`)).catch((e) =>
        console.error('[findOrCreateRandomMatch] Failed cleaning unused room:', e)
      );
    }

    throw new RoomActionError('Matchmaking is busy right now. Please try again.');
  } catch (err) {
    console.error('[findOrCreateRandomMatch] Error:', err);
    if (err instanceof RoomActionError) throw err;
    throw new RoomActionError(formatFirebaseError(err));
  }
}

export async function cancelMatchmaking(uid: string, roomCode: string): Promise<void> {
  await cancelRoomOnDisconnect(roomCode, 'X').catch(() => {});

  const waitingRef = ref(db, 'matchmaking/waiting');
  await runPrimedTransaction<MatchmakingWaiting>(waitingRef, (current) => {
    if (!current) return undefined;
    if (current.uid !== uid && current.roomCode !== roomCode) return undefined;
    return null;
  }).catch((e) => console.error('[cancelMatchmaking] waiting cleanup error:', e));

  const roomRef = ref(db, `rooms/${roomCode}`);
  await runPrimedTransaction<RoomData>(roomRef, (current) => {
    if (!current) return undefined;
    if (current.players?.X?.uid !== uid) return undefined;
    if (current.status === 'waiting' && !current.players?.O) {
      return null;
    }
    return undefined;
  }).catch((e) => console.error('[cancelMatchmaking] room cleanup error:', e));
}

export async function makeMove(
  roomCode: string,
  uid: string,
  role: PlayerSymbol,
  cellIndex: number,
  serverNow: number
): Promise<boolean> {
  if (cellIndex < 0 || cellIndex > 8) return false;
  const roomRef = ref(db, `rooms/${roomCode}`);

  try {
    const tx = await runPrimedTransaction<RoomData>(roomRef, (current) => {
      if (!current) return undefined;
      if (current.status !== 'playing') return undefined;
      if (current.turn !== role) return undefined;
      if (current.players?.[role]?.uid !== uid) return undefined;
      if (typeof current.board !== 'string' || current.board.length !== 9) return undefined;
      if (current.board[cellIndex] !== '-') return undefined;

      const nextBoard = setBoardCell(current.board, cellIndex, role);
      const result = checkWinner(nextBoard);
      const prevScores = current.scores || { X: 0, O: 0, draws: 0 };

      if (result.winner) {
        const nextScores = {
          X: prevScores.X + (result.winner === 'X' ? 1 : 0),
          O: prevScores.O + (result.winner === 'O' ? 1 : 0),
          draws: prevScores.draws + (result.winner === 'draw' ? 1 : 0),
        };
        return {
          ...current,
          board: nextBoard,
          status: 'finished' as const,
          winner: result.winner,
          winningLine: result.winningLine,
          scores: nextScores,
          rematch: { X: false, O: false },
          updatedAt: serverNow,
        };
      }

      return {
        ...current,
        board: nextBoard,
        turn: role === 'X' ? ('O' as const) : ('X' as const),
        winner: null,
        winningLine: null,
        updatedAt: serverNow,
      };
    });

    return tx.committed;
  } catch (err) {
    console.error('[makeMove] Error:', err);
    throw new RoomActionError(formatFirebaseError(err));
  }
}

export async function requestRematch(
  roomCode: string,
  uid: string,
  role: PlayerSymbol,
  serverNow: number
): Promise<'waiting' | 'started' | 'aborted'> {
  const roomRef = ref(db, `rooms/${roomCode}`);
  let outcome: 'waiting' | 'started' | 'aborted' = 'aborted';

  try {
    const tx = await runPrimedTransaction<RoomData>(roomRef, (current) => {
      outcome = 'aborted';
      if (!current || current.status !== 'finished') return undefined;
      if (current.players?.[role]?.uid !== uid) return undefined;
      const oppRole: PlayerSymbol = role === 'X' ? 'O' : 'X';
      if (!current.players?.[oppRole]) return undefined;

      const nextRematch = {
        X: Boolean(current.rematch?.X),
        O: Boolean(current.rematch?.O),
        [role]: true,
      };

      if (nextRematch.X && nextRematch.O) {
        const scores = current.scores || { X: 0, O: 0, draws: 0 };
        outcome = 'started';
        return {
          ...current,
          board: EMPTY_BOARD,
          status: 'playing' as const,
          turn: getNextStarter(scores),
          winner: null,
          winningLine: null,
          rematch: { X: false, O: false },
          updatedAt: serverNow,
        };
      }

      outcome = 'waiting';
      return {
        ...current,
        rematch: nextRematch,
        updatedAt: serverNow,
      };
    });

    return tx.committed ? outcome : 'aborted';
  } catch (err) {
    console.error('[requestRematch] Error:', err);
    throw new RoomActionError(formatFirebaseError(err));
  }
}

export async function leaveRoom(
  roomCode: string,
  uid: string,
  role: PlayerSymbol,
  mode: RoomMode
): Promise<void> {
  await cancelRoomOnDisconnect(roomCode, role).catch(() => {});

  if (mode === 'random') {
    await runPrimedTransaction<MatchmakingWaiting>(
      ref(db, 'matchmaking/waiting'),
      (current) => {
        if (!current) return undefined;
        if (current.uid === uid || current.roomCode === roomCode) return null;
        return undefined;
      }
    ).catch((e) => console.error('[leaveRoom] waiting cleanup error:', e));
  }

  const roomRef = ref(db, `rooms/${roomCode}`);
  await runPrimedTransaction<RoomData>(roomRef, (current) => {
    if (!current) return undefined;
    const myPlayer = current.players?.[role];
    if (!myPlayer || myPlayer.uid !== uid) return undefined;

    const oppRole: PlayerSymbol = role === 'X' ? 'O' : 'X';
    const oppPlayer = current.players?.[oppRole];

    // Delete the whole room if still waiting alone or opponent already left
    if (!oppPlayer || current.status === 'waiting') {
      return null;
    }

    const nextPlayers = {
      ...current.players,
      [role]: null,
    };
    return {
      ...current,
      players: nextPlayers,
      rematch: { X: false, O: false },
      updatedAt: Date.now(),
    };
  }).catch((e) => console.error('[leaveRoom] room cleanup error:', e));
}

/**
 * Transactionally updates ONLY the current player's own leaderboard/{uid} entry,
 * guarded by lastGameId so a finished round is never double-counted.
 */
export async function recordLeaderboardResult(
  uid: string,
  name: string,
  outcome: 'win' | 'loss' | 'draw',
  gameId: string,
  serverNow: number
): Promise<boolean> {
  const lbRef = ref(db, `leaderboard/${uid}`);
  try {
    const tx = await runPrimedTransaction<LeaderboardRecord>(lbRef, (current) => {
      if (current && current.lastGameId === gameId) {
        return undefined; // Already recorded this finished round
      }
      const prevWins = current?.wins ?? 0;
      const prevLosses = current?.losses ?? 0;
      const prevDraws = current?.draws ?? 0;
      return {
        name,
        wins: prevWins + (outcome === 'win' ? 1 : 0),
        losses: prevLosses + (outcome === 'loss' ? 1 : 0),
        draws: prevDraws + (outcome === 'draw' ? 1 : 0),
        updatedAt: serverNow,
        lastGameId: gameId,
      };
    });
    return tx.committed;
  } catch (err) {
    console.error('[recordLeaderboardResult] Error:', err);
    return false;
  }
}

/**
 * Sends a real-time match request to another online player.
 * Registers onDisconnect cleanup while pending so closed tabs never leave stale requests.
 */
export async function sendMatchRequest(
  fromUid: string,
  fromName: string,
  toUid: string,
  toName: string,
  serverNow: number
): Promise<MatchRequest> {
  if (fromUid === toUid) {
    throw new RoomActionError('You cannot challenge yourself.');
  }
  try {
    const targetSnap = await get(ref(db, `presence/${toUid}`));
    if (!targetSnap.exists()) {
      throw new RoomActionError(`${toName} is no longer online.`);
    }
    const targetPresence = targetSnap.val() as PresenceRecord;
    const isFreshOnline =
      targetPresence.online === true &&
      typeof targetPresence.lastSeen === 'number' &&
      serverNow - targetPresence.lastSeen < PRESENCE_STALE_MS;
    if (!isFreshOnline) {
      throw new RoomActionError(`${toName} appears to be offline.`);
    }
    if (targetPresence.status && targetPresence.status !== 'lobby') {
      throw new RoomActionError(`${toName} is currently busy in another game or queue.`);
    }

    const inboxRef = ref(db, `matchRequests/${toUid}`);
    const newReqRef = push(inboxRef);
    const reqId = newReqRef.key;
    if (!reqId) {
      throw new RoomActionError('Could not create challenge request.');
    }

    const payload = {
      fromUid,
      fromName,
      toUid,
      toName,
      status: 'pending' as const,
      createdAt: serverNow,
      expiresAt: serverNow + MATCH_REQUEST_TTL_MS,
    };

    await set(newReqRef, payload);
    await onDisconnect(newReqRef).remove().catch(() => {});

    return {
      id: reqId,
      ...payload,
      roomCode: null,
    };
  } catch (err) {
    console.error('[sendMatchRequest] Error:', err);
    if (err instanceof RoomActionError) throw err;
    throw new RoomActionError(formatFirebaseError(err));
  }
}

export async function cancelMatchRequest(
  toUid: string,
  reqId: string,
  fromUid: string
): Promise<void> {
  const reqRef = ref(db, `matchRequests/${toUid}/${reqId}`);
  await onDisconnect(reqRef).cancel().catch(() => {});
  await runPrimedTransaction<Omit<MatchRequest, 'id'>>(reqRef, (current) => {
    if (!current || current.fromUid !== fromUid) return undefined;
    if (current.status !== 'pending') return undefined;
    return {
      ...current,
      status: 'cancelled' as const,
    };
  }).catch((e) => console.error('[cancelMatchRequest] update error:', e));
  await remove(reqRef).catch(() => {});
}

export async function declineMatchRequest(toUid: string, reqId: string): Promise<void> {
  const reqRef = ref(db, `matchRequests/${toUid}/${reqId}`);
  await runPrimedTransaction<Omit<MatchRequest, 'id'>>(reqRef, (current) => {
    if (!current || current.status !== 'pending') return undefined;
    return {
      ...current,
      status: 'declined' as const,
    };
  }).catch((e) => console.error('[declineMatchRequest] error:', e));
  // Keep briefly so sender receives "declined" state, then clean up
  window.setTimeout(() => {
    void remove(reqRef).catch(() => {});
  }, 4000);
}

/**
 * Recipient accepts an incoming match request:
 * 1. Atomically verify request is still pending & not expired.
 * 2. Create a private room as X (host).
 * 3. Write status: "accepted" + roomCode to the request node so sender auto-joins as O.
 */
export async function acceptMatchRequest(
  toUid: string,
  toName: string,
  reqId: string,
  serverNow: number
): Promise<{ roomCode: string; role: PlayerSymbol; mode: RoomMode }> {
  const reqRef = ref(db, `matchRequests/${toUid}/${reqId}`);
  try {
    const snap = await get(reqRef);
    if (!snap.exists()) {
      throw new RoomActionError('Challenge request is no longer available.');
    }
    const existing = snap.val() as Omit<MatchRequest, 'id'>;
    if (existing.status !== 'pending') {
      throw new RoomActionError('This challenge was already handled or cancelled.');
    }
    if (existing.expiresAt <= serverNow) {
      await remove(reqRef).catch(() => {});
      throw new RoomActionError('This challenge has expired.');
    }

    // Create the room first as host X
    const roomCode = await createUniqueRoom(toUid, toName, 'private', serverNow);

    // Atomically mark request accepted with the new roomCode (prevents double-accept / accepting cancelled)
    let abortMsg: string | null = null;
    const tx = await runPrimedTransaction<Omit<MatchRequest, 'id'>>(reqRef, (current) => {
      abortMsg = null;
      if (!current) {
        abortMsg = 'Challenge was cancelled by the opponent.';
        return undefined;
      }
      if (current.status !== 'pending') {
        abortMsg = 'This challenge was already handled or cancelled.';
        return undefined;
      }
      if (current.expiresAt <= serverNow) {
        abortMsg = 'This challenge has expired.';
        return undefined;
      }
      return {
        ...current,
        status: 'accepted' as const,
        roomCode,
      };
    });

    if (!tx.committed) {
      await remove(ref(db, `rooms/${roomCode}`)).catch(() => {});
      throw new RoomActionError(abortMsg || 'Could not accept challenge.');
    }

    await syncRoomPlayerPresence(roomCode, 'X', toUid, toName, {
      isWaitingHost: true,
      isRandomWaiting: false,
    });

    // Schedule request cleanup after sender has had plenty of time to read & join
    window.setTimeout(() => {
      void remove(reqRef).catch(() => {});
    }, 15_000);

    return { roomCode, role: 'X', mode: 'private' };
  } catch (err) {
    console.error('[acceptMatchRequest] Error:', err);
    if (err instanceof RoomActionError) throw err;
    throw new RoomActionError(formatFirebaseError(err));
  }
}

export async function removeMatchRequest(toUid: string, reqId: string): Promise<void> {
  const reqRef = ref(db, `matchRequests/${toUid}/${reqId}`);
  await onDisconnect(reqRef).cancel().catch(() => {});
  await remove(reqRef).catch(() => {});
}

