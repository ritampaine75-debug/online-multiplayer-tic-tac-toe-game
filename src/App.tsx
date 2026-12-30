import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { auth, db } from './lib/firebase';
import {
  formatFirebaseError,
  getRoundGameId,
  HEARTBEAT_INTERVAL_MS,
  parseInviteRoomFromSearch,
  PRESENCE_STALE_MS,
  rankLeaderboardEntries,
} from './lib/gameLogic';
import {
  acceptMatchRequest,
  cancelMatchmaking,
  cancelMatchRequest,
  createPrivateRoom,
  declineMatchRequest,
  findOrCreateRandomMatch,
  joinRoomByCode,
  leaveRoom,
  makeMove,
  recordLeaderboardResult,
  removeMatchRequest,
  requestRematch,
  sendMatchRequest,
  syncPresenceOnline,
  syncRoomPlayerPresence,
  updatePresenceHeartbeat,
  updateRoomPlayerHeartbeat,
} from './lib/roomService';
import { sound } from './lib/sound';
import { loadUsername, saveUsername } from './lib/storage';
import {
  ActiveSession,
  AppScreen,
  LeaderboardRecord,
  MatchRequest,
  OnlinePlayerEntry,
  PlayerSymbol,
  PresenceRecord,
  PresenceStatus,
  RoomData,
} from './types/game';
import { TopHeader } from './components/TopHeader';
import { UsernameGate } from './components/UsernameGate';
import { HomeView } from './components/HomeView';
import { WaitingView } from './components/WaitingView';
import { GameView } from './components/GameView';
import { IncomingRequestModal } from './components/MatchRequestBanner';

export default function App() {
  const [username, setUsername] = useState<string | null>(() => loadUsername());
  const [screen, setScreen] = useState<AppScreen>(() => (loadUsername() ? 'home' : 'username'));
  const [editingUsername, setEditingUsername] = useState(false);

  const [uid, setUid] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [hasEverConnected, setHasEverConnected] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const [soundEnabled, setSoundEnabled] = useState(() => sound.isEnabled());

  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [roomData, setRoomData] = useState<RoomData | null>(null);
  const [lastOpponentName, setLastOpponentName] = useState('');
  const [acceptedOpponentName, setAcceptedOpponentName] = useState<string | null>(null);

  // Share link ?room=CODE state
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseInviteRoomFromSearch(window.location.search);
  });
  const [joiningInviteCode, setJoiningInviteCode] = useState<string | null>(null);

  // Online players & leaderboard state
  const [rawPresenceMap, setRawPresenceMap] = useState<Record<string, PresenceRecord> | null>(null);
  const [rawLeaderboard, setRawLeaderboard] = useState<Record<string, LeaderboardRecord> | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);

  // Match request state
  const [outgoingRequest, setOutgoingRequest] = useState<MatchRequest | null>(null);
  const [sendingRequestToUid, setSendingRequestToUid] = useState<string | null>(null);
  const [cancellingRequest, setCancellingRequest] = useState(false);
  const [incomingRequestsMap, setIncomingRequestsMap] = useState<
    Record<string, Omit<MatchRequest, 'id'>> | null
  >(null);
  const [incomingBusyAction, setIncomingBusyAction] = useState<'accept' | 'decline' | null>(null);

  const [busyAction, setBusyAction] = useState<'random' | 'create' | 'join' | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [homeNotice, setHomeNotice] = useState<string | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  const [movePendingIndex, setMovePendingIndex] = useState<number | null>(null);
  const [rematchPending, setRematchPending] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const serverOffsetRef = useRef(0);
  const prevRoomRef = useRef<RoomData | null>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  const roomStatusRef = useRef<RoomData['status'] | null>(null);
  const intentionalLeaveRef = useRef(false);
  const inviteHandledRef = useRef(false);
  const recordedGameIdsRef = useRef<Set<string>>(new Set());
  const seenIncomingIdsRef = useRef<Set<string>>(new Set());
  const outgoingHandledRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  sessionRef.current = activeSession;
  roomStatusRef.current = roomData?.status ?? null;

  const getServerNow = useCallback(() => Date.now() + serverOffsetRef.current, []);

  const myPresenceStatus: PresenceStatus =
    screen === 'game'
      ? 'in-game'
      : screen === 'matchmaking' || screen === 'waiting_room'
      ? 'searching'
      : 'lobby';

  // Detect invalid ?room= query param on mount and clean it immediately
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('room')) {
      const validCode = parseInviteRoomFromSearch(window.location.search);
      if (!validCode) {
        setHomeError('Invalid invite link. Room codes must be 4 digits.');
        window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
      }
    }
  }, []);

  // Unlock WebAudio on first user gesture
  useEffect(() => {
    const unlockOnce = () => {
      sound.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Anonymous Firebase Authentication
  const initiateAuth = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInAnonymously(auth);
    } catch (err) {
      if (mountedRef.current) {
        setAuthError(formatFirebaseError(err));
        setAuthLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!mountedRef.current) return;
      if (user) {
        setUid(user.uid);
        setAuthError(null);
        setAuthLoading(false);
      } else {
        setUid(null);
        void initiateAuth();
      }
    });
    return () => unsub();
  }, [initiateAuth]);

  // Listen to Firebase serverTimeOffset & .info/connected
  useEffect(() => {
    const offsetUnsub = onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
      const val = snap.val();
      serverOffsetRef.current = typeof val === 'number' ? val : 0;
    });

    const connectedUnsub = onValue(ref(db, '.info/connected'), (snap) => {
      const connected = snap.val() === true;
      setIsConnected(connected);
      if (connected) {
        setHasEverConnected(true);
      }
    });

    return () => {
      offsetUnsub();
      connectedUnsub();
    };
  }, []);

  // Compute active incoming request for modal display
  const serverNow = clockTick + serverOffsetRef.current;

  const activeIncomingRequest: MatchRequest | null = useMemo(() => {
    if (!incomingRequestsMap || !uid) return null;
    const valid = Object.entries(incomingRequestsMap)
      .map(([id, data]) => ({ id, ...data }))
      .filter(
        (req) =>
          req &&
          req.status === 'pending' &&
          req.fromUid !== uid &&
          typeof req.expiresAt === 'number' &&
          req.expiresAt > serverNow
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return valid[0] ?? null;
  }, [incomingRequestsMap, uid, serverNow]);

  const shouldShowIncomingModal =
    Boolean(activeIncomingRequest) &&
    screen === 'home' &&
    !outgoingRequest &&
    !sendingRequestToUid &&
    !joiningInviteCode &&
    !editingUsername;

  // Periodic clock tick: 1s during active challenge countdown, 5s on home/game for presence freshness
  useEffect(() => {
    const hasCountdown = Boolean(outgoingRequest || shouldShowIncomingModal);
    if (!hasCountdown && screen !== 'game' && screen !== 'home') return;

    setClockTick(Date.now());
    const intervalMs = hasCountdown ? 1000 : 5000;
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [screen, outgoingRequest, shouldShowIncomingModal]);

  // Sync presence/{uid} (with uid & status) whenever connected, authenticated, username or status changes
  useEffect(() => {
    if (!isConnected || !uid || !username) return;
    void syncPresenceOnline(uid, username, myPresenceStatus).catch(() => {});

    // Re-register room presence on reconnect (only while room snapshot is known to exist)
    const session = sessionRef.current;
    if (session && roomStatusRef.current !== null) {
      const isWaitingHost = session.role === 'X' && roomStatusRef.current === 'waiting';
      void syncRoomPlayerPresence(session.roomCode, session.role, uid, username, {
        isWaitingHost,
        isRandomWaiting: isWaitingHost && session.mode === 'random',
      }).catch((e) => console.error('[App] reconnect room presence sync failed:', e));
    }
  }, [isConnected, uid, username, myPresenceStatus]);

  // Periodic heartbeat for presence & active room player lastSeen
  useEffect(() => {
    if (!isConnected || !uid || !username) return;
    const interval = window.setInterval(() => {
      void updatePresenceHeartbeat(uid, username, myPresenceStatus).catch(() => {});
      const session = sessionRef.current;
      if (session) {
        void updateRoomPlayerHeartbeat(session.roomCode, session.role).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [isConnected, uid, username, myPresenceStatus]);

  // Live subscription: Online players (presence)
  useEffect(() => {
    if (!uid) return;
    const unsub = onValue(
      ref(db, 'presence'),
      (snap) => {
        if (!mountedRef.current) return;
        setRawPresenceMap(snap.exists() ? (snap.val() as Record<string, PresenceRecord>) : null);
      },
      (err) => {
        console.error('[App] presence list listener error:', err);
      }
    );
    return () => unsub();
  }, [uid]);

  const onlinePlayers: OnlinePlayerEntry[] = useMemo(() => {
    if (!rawPresenceMap || !uid) return [];
    const list: OnlinePlayerEntry[] = [];
    for (const [playerUid, rec] of Object.entries(rawPresenceMap)) {
      if (!rec || playerUid === uid) continue;
      if (!rec.online) continue;
      if (typeof rec.lastSeen !== 'number' || serverNow - rec.lastSeen >= PRESENCE_STALE_MS) {
        continue;
      }
      if (!rec.name || typeof rec.name !== 'string') continue;
      const status: PresenceStatus =
        rec.status === 'in-game' || rec.status === 'searching' ? rec.status : 'lobby';
      list.push({
        uid: playerUid,
        name: rec.name,
        online: true,
        lastSeen: rec.lastSeen,
        status,
      });
    }
    const order: Record<PresenceStatus, number> = { lobby: 0, searching: 1, 'in-game': 2 };
    list.sort((a, b) => {
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [rawPresenceMap, uid, serverNow]);

  // Live subscription: Leaderboard
  useEffect(() => {
    if (!uid) return;
    setLeaderboardLoading(true);
    const unsub = onValue(
      ref(db, 'leaderboard'),
      (snap) => {
        if (!mountedRef.current) return;
        setRawLeaderboard(
          snap.exists() ? (snap.val() as Record<string, LeaderboardRecord>) : null
        );
        setLeaderboardLoading(false);
      },
      (err) => {
        console.error('[App] leaderboard listener error:', err);
        if (mountedRef.current) setLeaderboardLoading(false);
      }
    );
    return () => unsub();
  }, [uid]);

  const leaderboardEntries = useMemo(
    () => rankLeaderboardEntries(rawLeaderboard),
    [rawLeaderboard]
  );

  // Live subscription: Incoming match requests inbox (matchRequests/{myUid})
  useEffect(() => {
    if (!uid) return;
    const inboxRef = ref(db, `matchRequests/${uid}`);
    const unsub = onValue(
      inboxRef,
      (snap) => {
        if (!mountedRef.current) return;
        const val = snap.exists()
          ? (snap.val() as Record<string, Omit<MatchRequest, 'id'>>)
          : null;
        setIncomingRequestsMap(val);

        if (val) {
          const now = getServerNow();
          for (const [reqId, req] of Object.entries(val)) {
            if (!req) continue;
            // Clean up expired requests silently
            if (req.status === 'pending' && typeof req.expiresAt === 'number' && req.expiresAt <= now) {
              void removeMatchRequest(uid, reqId);
              continue;
            }
            if (
              req.status === 'pending' &&
              req.fromUid !== uid &&
              !seenIncomingIdsRef.current.has(reqId)
            ) {
              seenIncomingIdsRef.current.add(reqId);
              if (
                screen === 'home' &&
                !outgoingRequest &&
                !sendingRequestToUid &&
                !joiningInviteCode
              ) {
                sound.play('notify');
              }
            }
          }
        }
      },
      (err) => {
        console.error('[App] matchRequests inbox listener error:', err);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, getServerNow]);

  // Listen to active outgoing match request status (accepted / declined / cancelled / expired)
  useEffect(() => {
    if (!outgoingRequest || !uid || !username) return;
    const { id: reqId, toUid, toName, expiresAt } = outgoingRequest;
    outgoingHandledRef.current = null;

    const reqRef = ref(db, `matchRequests/${toUid}/${reqId}`);
    const unsub = onValue(
      reqRef,
      (snap) => {
        if (!mountedRef.current) return;
        if (outgoingHandledRef.current === reqId) return;

        if (!snap.exists()) {
          outgoingHandledRef.current = reqId;
          setOutgoingRequest(null);
          return;
        }

        const val = snap.val() as Omit<MatchRequest, 'id'>;
        if (val.status === 'declined') {
          outgoingHandledRef.current = reqId;
          setOutgoingRequest(null);
          setHomeNotice(`${toName} declined your challenge.`);
          sound.play('notify');
          void removeMatchRequest(toUid, reqId);
        } else if (val.status === 'cancelled') {
          outgoingHandledRef.current = reqId;
          setOutgoingRequest(null);
        } else if (val.status === 'accepted' && val.roomCode) {
          outgoingHandledRef.current = reqId;
          setOutgoingRequest(null);
          setHomeNotice(null);
          setHomeError(null);
          setLastOpponentName(toName);

          const acceptedCode = val.roomCode;
          void joinRoomByCode(uid, username, acceptedCode, getServerNow())
            .then((result) => {
              if (!mountedRef.current) return;
              setActiveSession({
                roomCode: result.roomCode,
                role: result.role,
                mode: result.mode,
              });
              sound.play('matchFound');
              setScreen('game');
            })
            .catch((err) => {
              console.error('[App] Failed auto-joining accepted match room:', err);
              if (!mountedRef.current) return;
              sound.play('error');
              setHomeError(formatFirebaseError(err));
              setScreen('home');
            })
            .finally(() => {
              void removeMatchRequest(toUid, reqId);
            });
        }
      },
      (err) => {
        console.error('[App] outgoing request listener error:', err);
      }
    );

    // Handle expiry on sender side too
    const msLeft = Math.max(0, expiresAt - getServerNow());
    const expiryTimer = window.setTimeout(() => {
      if (outgoingHandledRef.current === reqId) return;
      outgoingHandledRef.current = reqId;
      setOutgoingRequest(null);
      setHomeNotice(`Challenge to ${toName} expired.`);
      void cancelMatchRequest(toUid, reqId, uid);
    }, msLeft + 250);

    return () => {
      unsub();
      window.clearTimeout(expiryTimer);
    };
  }, [outgoingRequest, uid, username, getServerNow]);

  // Share link ?room=CODE auto-join once username + auth + connection are ready
  useEffect(() => {
    if (!pendingInviteCode || !username || !uid || !isConnected || activeSession) return;
    if (inviteHandledRef.current) return;
    inviteHandledRef.current = true;

    const code = pendingInviteCode;
    setPendingInviteCode(null);
    setJoiningInviteCode(code);
    setHomeError(null);
    setHomeNotice(null);

    // Clean ?room= param from URL right away so refresh doesn't rejoin unexpectedly
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    }

    void joinRoomByCode(uid, username, code, getServerNow(), { allowRejoinOwnSeat: true })
      .then((result) => {
        if (!mountedRef.current) return;
        setActiveSession({
          roomCode: result.roomCode,
          role: result.role,
          mode: result.mode,
        });
        if (result.roomStatus === 'waiting') {
          setScreen('waiting_room');
        } else {
          sound.play('matchFound');
          setScreen('game');
        }
      })
      .catch((err) => {
        console.error('[App] Auto-join via invite link failed:', err);
        if (!mountedRef.current) return;
        sound.play('error');
        setHomeError(formatFirebaseError(err));
        setScreen('home');
      })
      .finally(() => {
        if (mountedRef.current) {
          setJoiningInviteCode(null);
        }
      });
  }, [pendingInviteCode, username, uid, isConnected, activeSession, getServerNow]);

  // Subscribe to active room in real time
  useEffect(() => {
    if (!activeSession || !uid || !username) {
      setRoomData(null);
      prevRoomRef.current = null;
      return;
    }

    const roomRef = ref(db, `rooms/${activeSession.roomCode}`);
    const unsub = onValue(
      roomRef,
      (snap) => {
        if (!mountedRef.current) return;

        if (!snap.exists()) {
          const wasIntentional = intentionalLeaveRef.current;
          intentionalLeaveRef.current = false;
          setActiveSession(null);
          setRoomData(null);
          setAcceptedOpponentName(null);
          prevRoomRef.current = null;
          setScreen('home');
          if (!wasIntentional) {
            setHomeError('This room was closed or is no longer available.');
          }
          return;
        }

        const next = snap.val() as RoomData;
        const prev = prevRoomRef.current;
        const myRole = activeSession.role;
        const oppRole: PlayerSymbol = myRole === 'X' ? 'O' : 'X';

        const nextOpp = next.players?.[oppRole] ?? null;
        if (nextOpp?.name) {
          setLastOpponentName(nextOpp.name);
        }

        // Transition waiting -> playing (host detects guest arrival)
        if (next.status === 'playing' && (!prev || prev.status === 'waiting')) {
          setScreen('game');
          setAcceptedOpponentName(null);
          setGameError(null);
          void syncRoomPlayerPresence(activeSession.roomCode, myRole, uid, username, {
            isWaitingHost: false,
            isRandomWaiting: false,
          }).catch(() => {});
          if (prev && prev.status === 'waiting') {
            sound.play('matchFound');
          }
        }

        // Record leaderboard result once per finished round (transactional guard by lastGameId)
        if (
          next.status === 'finished' &&
          (next.winner === 'X' || next.winner === 'O' || next.winner === 'draw') &&
          next.players?.X &&
          next.players?.O &&
          next.players?.[myRole]?.uid === uid
        ) {
          const gameId = getRoundGameId(next);
          if (!recordedGameIdsRef.current.has(gameId)) {
            recordedGameIdsRef.current.add(gameId);
            const outcome =
              next.winner === 'draw' ? 'draw' : next.winner === myRole ? 'win' : 'loss';
            void recordLeaderboardResult(uid, username, outcome, gameId, getServerNow());
          }
        }

        // Sound effects on live updates
        if (prev) {
          if (prev.board !== next.board && next.board.length === 9 && prev.board.length === 9) {
            for (let i = 0; i < 9; i++) {
              if (prev.board[i] === '-' && next.board[i] !== '-') {
                sound.play(next.board[i] === 'X' ? 'moveX' : 'moveO');
                break;
              }
            }
          }

          if (prev.status === 'playing' && next.status === 'finished') {
            if (next.winner === myRole) sound.play('win');
            else if (next.winner === 'draw') sound.play('draw');
            else if (next.winner) sound.play('lose');
          }

          if (prev.status === 'finished' && next.status === 'playing') {
            sound.play('matchFound');
          }

          const prevOppRematch = Boolean(prev.rematch?.[oppRole]);
          const nextOppRematch = Boolean(next.rematch?.[oppRole]);
          if (!prevOppRematch && nextOppRematch && next.status === 'finished') {
            sound.play('notify');
          }

          const prevOpp = prev.players?.[oppRole] ?? null;
          if (prevOpp && !nextOpp) {
            sound.play('notify');
          }
        }

        prevRoomRef.current = next;
        setRoomData(next);
      },
      (err) => {
        if (!mountedRef.current) return;
        const msg = formatFirebaseError(err);
        if (screen === 'game') setGameError(msg);
        else setHomeError(msg);
      }
    );

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession, uid, username, getServerNow]);

  // Actions
  const handleToggleSound = useCallback(() => {
    const next = sound.toggle();
    setSoundEnabled(next);
  }, []);

  const handleSaveUsername = useCallback(
    (name: string) => {
      saveUsername(name);
      setUsername(name);
      setEditingUsername(false);
      sound.play('tap');
      if (screen === 'username') {
        setScreen('home');
      }
      if (uid && isConnected) {
        void updatePresenceHeartbeat(uid, name, myPresenceStatus).catch(() => {});
      }
    },
    [screen, uid, isConnected, myPresenceStatus]
  );

  const handleFindRandom = useCallback(async () => {
    if (!uid || !username) return;
    sound.play('tap');
    setBusyAction('random');
    setHomeError(null);
    setHomeNotice(null);
    setLastOpponentName('');

    try {
      const result = await findOrCreateRandomMatch(uid, username, getServerNow);
      setActiveSession({
        roomCode: result.roomCode,
        role: result.role,
        mode: 'random',
      });
      if (result.matchedImmediately) {
        sound.play('matchFound');
        setScreen('game');
      } else {
        setScreen('matchmaking');
      }
    } catch (err) {
      console.error('[App] handleFindRandom failed:', err);
      sound.play('error');
      setHomeError(formatFirebaseError(err));
    } finally {
      setBusyAction(null);
    }
  }, [uid, username, getServerNow]);

  const handleCreateRoom = useCallback(async () => {
    if (!uid || !username) return;
    sound.play('tap');
    setBusyAction('create');
    setHomeError(null);
    setHomeNotice(null);
    setLastOpponentName('');
    setAcceptedOpponentName(null);

    try {
      const result = await createPrivateRoom(uid, username, getServerNow());
      setActiveSession({
        roomCode: result.roomCode,
        role: result.role,
        mode: 'private',
      });
      setScreen('waiting_room');
    } catch (err) {
      console.error('[App] handleCreateRoom failed:', err);
      sound.play('error');
      setHomeError(formatFirebaseError(err));
    } finally {
      setBusyAction(null);
    }
  }, [uid, username, getServerNow]);

  const handleJoinRoom = useCallback(
    async (code: string) => {
      if (!uid || !username) return;
      sound.play('tap');
      setBusyAction('join');
      setHomeError(null);
      setHomeNotice(null);
      setLastOpponentName('');

      try {
        const result = await joinRoomByCode(uid, username, code, getServerNow());
        setActiveSession({
          roomCode: result.roomCode,
          role: result.role,
          mode: result.mode,
        });
        sound.play('matchFound');
        setScreen('game');
      } catch (err) {
        console.error('[App] handleJoinRoom failed:', err);
        sound.play('error');
        setHomeError(formatFirebaseError(err));
      } finally {
        setBusyAction(null);
      }
    },
    [uid, username, getServerNow]
  );

  const handleChallengePlayer = useCallback(
    async (target: OnlinePlayerEntry) => {
      if (!uid || !username) return;
      if (screen !== 'home' || outgoingRequest || sendingRequestToUid) return;
      sound.play('tap');
      setHomeError(null);
      setHomeNotice(null);
      setSendingRequestToUid(target.uid);
      try {
        const req = await sendMatchRequest(
          uid,
          username,
          target.uid,
          target.name,
          getServerNow()
        );
        if (mountedRef.current) {
          setOutgoingRequest(req);
        }
      } catch (err) {
        console.error('[App] handleChallengePlayer failed:', err);
        sound.play('error');
        setHomeError(formatFirebaseError(err));
      } finally {
        if (mountedRef.current) {
          setSendingRequestToUid(null);
        }
      }
    },
    [uid, username, screen, outgoingRequest, sendingRequestToUid, getServerNow]
  );

  const handleCancelOutgoingRequest = useCallback(async () => {
    if (!uid || !outgoingRequest) return;
    sound.play('tap');
    setCancellingRequest(true);
    const { toUid, id: reqId } = outgoingRequest;
    outgoingHandledRef.current = reqId;
    try {
      await cancelMatchRequest(toUid, reqId, uid);
    } finally {
      if (mountedRef.current) {
        setOutgoingRequest(null);
        setCancellingRequest(false);
      }
    }
  }, [uid, outgoingRequest]);

  const handleAcceptIncomingRequest = useCallback(
    async (req: MatchRequest) => {
      if (!uid || !username) return;
      sound.play('tap');
      setIncomingBusyAction('accept');
      setHomeError(null);
      setHomeNotice(null);
      try {
        const res = await acceptMatchRequest(uid, username, req.id, getServerNow());
        if (!mountedRef.current) return;
        setAcceptedOpponentName(req.fromName);
        setLastOpponentName(req.fromName);
        setActiveSession({
          roomCode: res.roomCode,
          role: res.role,
          mode: res.mode,
        });
        setScreen('waiting_room');
      } catch (err) {
        console.error('[App] handleAcceptIncomingRequest failed:', err);
        sound.play('error');
        setHomeError(formatFirebaseError(err));
      } finally {
        if (mountedRef.current) {
          setIncomingBusyAction(null);
        }
      }
    },
    [uid, username, getServerNow]
  );

  const handleDeclineIncomingRequest = useCallback(
    async (req: MatchRequest) => {
      if (!uid) return;
      sound.play('tap');
      setIncomingBusyAction('decline');
      try {
        await declineMatchRequest(uid, req.id);
      } finally {
        if (mountedRef.current) {
          setIncomingBusyAction(null);
        }
      }
    },
    [uid]
  );

  const handleCancelWaiting = useCallback(async () => {
    if (!uid || !activeSession) {
      setScreen('home');
      return;
    }
    sound.play('tap');
    setLeaving(true);
    intentionalLeaveRef.current = true;
    try {
      if (activeSession.mode === 'random') {
        await cancelMatchmaking(uid, activeSession.roomCode);
      } else {
        await leaveRoom(activeSession.roomCode, uid, activeSession.role, 'private');
      }
    } finally {
      intentionalLeaveRef.current = false;
      setLeaving(false);
      setActiveSession(null);
      setRoomData(null);
      setAcceptedOpponentName(null);
      prevRoomRef.current = null;
      setScreen('home');
    }
  }, [uid, activeSession]);

  const handleMakeMove = useCallback(
    (index: number) => {
      const session = sessionRef.current;
      if (!uid || !session) return;
      setMovePendingIndex(index);
      setGameError(null);
      void makeMove(session.roomCode, uid, session.role, index, getServerNow())
        .catch((err) => {
          console.error('[App] handleMakeMove failed:', err);
          sound.play('error');
          setGameError(formatFirebaseError(err));
        })
        .finally(() => {
          setMovePendingIndex(null);
        });
    },
    [uid, getServerNow]
  );

  const handleRematch = useCallback(() => {
    const session = sessionRef.current;
    if (!uid || !session) return;
    sound.play('tap');
    setRematchPending(true);
    setGameError(null);
    void requestRematch(session.roomCode, uid, session.role, getServerNow())
      .catch((err) => {
        console.error('[App] handleRematch failed:', err);
        sound.play('error');
        setGameError(formatFirebaseError(err));
      })
      .finally(() => {
        setRematchPending(false);
      });
  }, [uid, getServerNow]);

  const handleLeaveGame = useCallback(() => {
    const session = sessionRef.current;
    if (!uid || !session) {
      setScreen('home');
      return;
    }
    sound.play('tap');
    setLeaving(true);
    intentionalLeaveRef.current = true;
    void leaveRoom(session.roomCode, uid, session.role, session.mode).finally(() => {
      intentionalLeaveRef.current = false;
      setLeaving(false);
      setActiveSession(null);
      setRoomData(null);
      setAcceptedOpponentName(null);
      prevRoomRef.current = null;
      setGameError(null);
      setLastOpponentName('');
      setScreen('home');
    });
  }, [uid]);

  const handleClearGameError = useCallback(() => setGameError(null), []);
  const handleClearHomeError = useCallback(() => setHomeError(null), []);
  const handleClearHomeNotice = useCallback(() => setHomeNotice(null), []);
  const handleCopySuccess = useCallback(() => sound.play('copy'), []);
  const handleOpenEditUsername = useCallback(() => {
    sound.play('tap');
    setEditingUsername(true);
  }, []);

  const handleHeaderHome = useCallback(() => {
    if (screen === 'home' || screen === 'username') return;
    if (screen === 'matchmaking' || screen === 'waiting_room') {
      void handleCancelWaiting();
    } else if (screen === 'game') {
      handleLeaveGame();
    }
  }, [screen, handleCancelWaiting, handleLeaveGame]);

  const outgoingSecondsLeft = outgoingRequest
    ? Math.max(0, Math.ceil((outgoingRequest.expiresAt - serverNow) / 1000))
    : 0;
  const incomingSecondsLeft = activeIncomingRequest
    ? Math.max(0, Math.ceil((activeIncomingRequest.expiresAt - serverNow) / 1000))
    : 0;

  return (
    <div className="relative min-h-[100dvh] flex flex-col overflow-x-hidden">
      {/* Ambient glowing orbs */}
      <div className="orb orb-cyan" aria-hidden="true" />
      <div className="orb orb-rose" aria-hidden="true" />
      <div className="orb orb-indigo" aria-hidden="true" />

      <TopHeader
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        canGoHome={
          screen === 'matchmaking' ||
          screen === 'waiting_room' ||
          (screen === 'game' && roomData?.status !== 'playing')
        }
        onGoHome={handleHeaderHome}
      />

      {/* Network offline banner driven by .info/connected */}
      {hasEverConnected && !isConnected && (
        <div
          role="status"
          aria-live="assertive"
          className="relative z-20 mx-auto w-[calc(100%-2rem)] max-w-2xl mt-1 px-4 py-2.5 rounded-2xl bg-amber-500/16 border border-amber-300/35 text-sm text-amber-100 flex items-center justify-center gap-2 backdrop-blur-md"
        >
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          <span>You appear offline. Trying to reconnect…</span>
        </div>
      )}

      {/* Main content */}
      <div className="relative z-10 flex-1 flex flex-col">
        {screen === 'username' || !username ? (
          <UsernameGate
            mode="first-time"
            initialValue=""
            onSave={handleSaveUsername}
          />
        ) : authLoading ? (
          <div className="flex-1 flex items-center justify-center px-4">
            <div className="glass-panel rounded-3xl px-8 py-7 flex flex-col items-center gap-3 text-center">
              <Loader2 className="w-7 h-7 text-cyan-300 animate-spin" aria-hidden="true" />
              <p className="text-sm text-slate-200">Connecting to game server…</p>
            </div>
          </div>
        ) : authError ? (
          <div className="flex-1 flex items-center justify-center px-4">
            <div className="glass-panel rounded-3xl p-6 sm:p-8 max-w-md w-full text-center space-y-4">
              <h2 className="font-[var(--font-display)] text-2xl font-bold text-white">
                Connection issue
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">{authError}</p>
              <button
                type="button"
                onClick={() => void initiateAuth()}
                className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 hover:from-cyan-300 hover:to-sky-300 transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Retry connection</span>
              </button>
            </div>
          </div>
        ) : joiningInviteCode ? (
          <div className="flex-1 flex items-center justify-center px-4">
            <div className="glass-panel rounded-3xl px-8 py-7 flex flex-col items-center gap-3 text-center animate-panel-enter">
              <Loader2 className="w-7 h-7 text-cyan-300 animate-spin" aria-hidden="true" />
              <p className="font-[var(--font-display)] text-lg font-semibold text-white">
                Joining room <span className="font-mono tabular-nums">{joiningInviteCode}</span>…
              </p>
              <p className="text-xs text-slate-400">Connecting to live match</p>
            </div>
          </div>
        ) : screen === 'home' ? (
          <HomeView
            username={username}
            myUid={uid}
            isConnected={isConnected}
            busyAction={busyAction}
            error={homeError}
            notice={homeNotice}
            onlinePlayers={onlinePlayers}
            leaderboardEntries={leaderboardEntries}
            leaderboardLoading={leaderboardLoading}
            outgoingRequest={outgoingRequest}
            outgoingSecondsLeft={outgoingSecondsLeft}
            sendingRequestToUid={sendingRequestToUid}
            cancellingRequest={cancellingRequest}
            hasIncomingPending={shouldShowIncomingModal}
            onClearError={handleClearHomeError}
            onClearNotice={handleClearHomeNotice}
            onEditUsername={handleOpenEditUsername}
            onFindRandom={() => void handleFindRandom()}
            onCreateRoom={() => void handleCreateRoom()}
            onJoinRoom={(code) => void handleJoinRoom(code)}
            onChallengePlayer={(player) => void handleChallengePlayer(player)}
            onCancelOutgoingRequest={() => void handleCancelOutgoingRequest()}
          />
        ) : (screen === 'matchmaking' || screen === 'waiting_room') && activeSession ? (
          <WaitingView
            mode={screen === 'matchmaking' ? 'matchmaking' : 'private'}
            roomCode={activeSession.roomCode}
            acceptedOpponentName={acceptedOpponentName}
            onCancel={() => void handleCancelWaiting()}
            onCopySuccess={handleCopySuccess}
            cancelling={leaving}
          />
        ) : screen === 'game' && activeSession && uid ? (
          roomData ? (
            <GameView
              room={roomData}
              myRole={activeSession.role}
              myUid={uid}
              serverNow={serverNow}
              lastOpponentName={lastOpponentName}
              movePendingIndex={movePendingIndex}
              rematchPending={rematchPending}
              leaving={leaving}
              actionError={gameError}
              onClearError={handleClearGameError}
              onMakeMove={handleMakeMove}
              onRematch={handleRematch}
              onLeave={handleLeaveGame}
              onCopySuccess={handleCopySuccess}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center px-4">
              <div className="glass-panel rounded-3xl px-8 py-7 flex flex-col items-center gap-3 text-center">
                <Loader2 className="w-7 h-7 text-cyan-300 animate-spin" aria-hidden="true" />
                <p className="text-sm text-slate-200">Loading match…</p>
              </div>
            </div>
          )
        ) : null}
      </div>

      {/* Incoming match request modal (only while player is idle in lobby) */}
      {shouldShowIncomingModal && activeIncomingRequest && (
        <IncomingRequestModal
          request={activeIncomingRequest}
          secondsLeft={incomingSecondsLeft}
          busyAction={incomingBusyAction}
          onAccept={(req) => void handleAcceptIncomingRequest(req)}
          onDecline={(req) => void handleDeclineIncomingRequest(req)}
        />
      )}

      {/* Edit username modal */}
      {editingUsername && username && (
        <UsernameGate
          mode="edit"
          initialValue={username}
          onSave={handleSaveUsername}
          onCancel={() => setEditingUsername(false)}
        />
      )}
    </div>
  );
}
