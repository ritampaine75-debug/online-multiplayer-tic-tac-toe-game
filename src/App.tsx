import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { auth, db } from './lib/firebase';
import {
  formatFirebaseError,
  HEARTBEAT_INTERVAL_MS,
} from './lib/gameLogic';
import {
  cancelMatchmaking,
  createPrivateRoom,
  findOrCreateRandomMatch,
  joinRoomByCode,
  leaveRoom,
  makeMove,
  requestRematch,
  syncPresenceOnline,
  syncRoomPlayerPresence,
  updatePresenceHeartbeat,
  updateRoomPlayerHeartbeat,
} from './lib/roomService';
import { sound } from './lib/sound';
import { loadUsername, saveUsername } from './lib/storage';
import { ActiveSession, AppScreen, PlayerSymbol, RoomData } from './types/game';
import { TopHeader } from './components/TopHeader';
import { UsernameGate } from './components/UsernameGate';
import { HomeView } from './components/HomeView';
import { WaitingView } from './components/WaitingView';
import { GameView } from './components/GameView';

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

  const [busyAction, setBusyAction] = useState<'random' | 'create' | 'join' | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  const [movePendingIndex, setMovePendingIndex] = useState<number | null>(null);
  const [rematchPending, setRematchPending] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const serverOffsetRef = useRef(0);
  const prevRoomRef = useRef<RoomData | null>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  const roomStatusRef = useRef<RoomData['status'] | null>(null);
  const intentionalLeaveRef = useRef(false);
  const mountedRef = useRef(true);

  sessionRef.current = activeSession;
  roomStatusRef.current = roomData?.status ?? null;

  const getServerNow = useCallback(() => Date.now() + serverOffsetRef.current, []);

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

  // Auto-check presence continuously while in an active match (every 5s re-evaluate staleness)
  useEffect(() => {
    if (screen !== 'game') return;
    setClockTick(Date.now());
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
    }, 5000);
    return () => window.clearInterval(timer);
  }, [screen]);

  // Sync presence/{uid} whenever connected, authenticated, and username is known
  useEffect(() => {
    if (!isConnected || !uid || !username) return;
    void syncPresenceOnline(uid, username).catch(() => {});

    // Re-register room presence on reconnect (only while room snapshot is known to exist)
    const session = sessionRef.current;
    if (session && roomStatusRef.current !== null) {
      const isWaitingHost = session.role === 'X' && roomStatusRef.current === 'waiting';
      void syncRoomPlayerPresence(session.roomCode, session.role, uid, username, {
        isWaitingHost,
        isRandomWaiting: isWaitingHost && session.mode === 'random',
      }).catch((e) => console.error('[App] reconnect room presence sync failed:', e));
    }
  }, [isConnected, uid, username]);

  // Periodic heartbeat for presence & active room player lastSeen
  useEffect(() => {
    if (!isConnected || !uid || !username) return;
    const interval = window.setInterval(() => {
      void updatePresenceHeartbeat(uid, username).catch(() => {});
      const session = sessionRef.current;
      if (session) {
        void updateRoomPlayerHeartbeat(session.roomCode, session.role).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [isConnected, uid, username]);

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
          // Room was deleted (either cancelled intentionally or removed externally)
          const wasIntentional = intentionalLeaveRef.current;
          intentionalLeaveRef.current = false;
          setActiveSession(null);
          setRoomData(null);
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
          setGameError(null);
          void syncRoomPlayerPresence(activeSession.roomCode, myRole, uid, username, {
            isWaitingHost: false,
            isRandomWaiting: false,
          }).catch(() => {});
          if (prev && prev.status === 'waiting') {
            sound.play('matchFound');
          }
        }

        // Sound effects on live updates
        if (prev) {
          if (prev.board !== next.board && next.board.length === 9 && prev.board.length === 9) {
            // Find newly placed mark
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
    // Intentionally omit `screen` so changing screens doesn't tear down active room subscription
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession, uid, username]);

  // Actions
  const handleToggleSound = () => {
    const next = sound.toggle();
    setSoundEnabled(next);
  };

  const handleSaveUsername = (name: string) => {
    saveUsername(name);
    setUsername(name);
    setEditingUsername(false);
    sound.play('tap');
    if (screen === 'username') {
      setScreen('home');
    }
    if (uid && isConnected) {
      void updatePresenceHeartbeat(uid, name).catch(() => {});
    }
  };

  const handleFindRandom = async () => {
    if (!uid || !username) return;
    sound.play('tap');
    setBusyAction('random');
    setHomeError(null);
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
  };

  const handleCreateRoom = async () => {
    if (!uid || !username) return;
    sound.play('tap');
    setBusyAction('create');
    setHomeError(null);
    setLastOpponentName('');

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
  };

  const handleJoinRoom = async (code: string) => {
    if (!uid || !username) return;
    sound.play('tap');
    setBusyAction('join');
    setHomeError(null);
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
  };

  const handleCancelWaiting = async () => {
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
      prevRoomRef.current = null;
      setScreen('home');
    }
  };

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
      prevRoomRef.current = null;
      setGameError(null);
      setLastOpponentName('');
      setScreen('home');
    });
  }, [uid]);

  const handleClearGameError = useCallback(() => setGameError(null), []);
  const handleCopySuccess = useCallback(() => sound.play('copy'), []);

  const handleHeaderHome = () => {
    if (screen === 'home' || screen === 'username') return;
    if (screen === 'matchmaking' || screen === 'waiting_room') {
      void handleCancelWaiting();
    } else if (screen === 'game') {
      void handleLeaveGame();
    }
  };

  const serverNow = clockTick + serverOffsetRef.current;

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
        ) : screen === 'home' ? (
          <HomeView
            username={username}
            isConnected={isConnected}
            busyAction={busyAction}
            error={homeError}
            onClearError={() => setHomeError(null)}
            onEditUsername={() => {
              sound.play('tap');
              setEditingUsername(true);
            }}
            onFindRandom={() => void handleFindRandom()}
            onCreateRoom={() => void handleCreateRoom()}
            onJoinRoom={(code) => void handleJoinRoom(code)}
          />
        ) : (screen === 'matchmaking' || screen === 'waiting_room') && activeSession ? (
          <WaitingView
            mode={screen === 'matchmaking' ? 'matchmaking' : 'private'}
            roomCode={activeSession.roomCode}
            onCancel={() => void handleCancelWaiting()}
            onCopySuccess={() => sound.play('copy')}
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
